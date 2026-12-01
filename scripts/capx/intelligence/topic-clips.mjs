import { importPrivateVideo, excerptPrivateVideo, privateVideoResponse, verifyPrivateVideo } from '../platform/private-video.mjs'
import { ApiError } from '../platform/errors.mjs'
import { redactKnownPatterns } from './redaction.mjs'
import { audit, expectedVersion, fail, hash, json, operationsScope, shortText } from './support.mjs'

const basis = 'Original timed chapter notes'
const stopWords = new Set(['the', 'and', 'for', 'use', 'how', 'when', 'from', 'with', 'before', 'after', 'same', 'this', 'that', 'into'])
const words = (text) => new Set((text.toLowerCase().match(/[a-z][a-z0-9]+/g) ?? [])
  .filter(word => word.length > 2 && !stopWords.has(word)))
export const tutorialAvailable = `a.revoked_at IS NULL AND (a.rights_expires_at IS NULL OR a.rights_expires_at > now())
  AND a.rights @> '{"allowProcessing":true,"allowExcerptPlayback":true,"allowDerivative":true}'::jsonb
  AND NOT EXISTS (SELECT 1 FROM capx_intel.source_opt_outs o WHERE o.url=a.origin_url)`
const sizes = ({ sha256, size_bytes, duration_ms }) => ({ digest: sha256, size: size_bytes, durationMs: duration_ms })
const assetMissing = () => fail(410, 'TUTORIAL_UNAVAILABLE', 'The tutorial or its playback rights are unavailable.')
const loc = (input) => ({
  courseId: shortText(input.courseId, 'Course', 120),
  courseVersion: expectedVersion(Number(input.courseVersion)),
  unitId: shortText(input.unitId, 'Unit', 160),
})

function originOf(input) {
  if (!input) return null
  const url = new URL(shortText(input, 'Original source link', 600))
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw new Error('Supply a public HTTPS attribution link.')
  return url.href
}

export function validateTutorialChapters(chapters, durationMs) {
  if (!Array.isArray(chapters) || !chapters.length || chapters.length > 80) throw new Error('Provide 1–80 timed chapters.')
  let previous = 0
  return chapters.map((chapter, index) => {
    const { startMs, endMs } = chapter ?? {}
    if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < previous ||
        endMs > durationMs || endMs - startMs < 1000 || endMs - startMs > 240_000) {
      throw new Error('Chapter windows must be ordered, non-overlapping and within the measured video duration.')
    }
    previous = endMs
    const title = shortText(chapter.title, 'Chapter title', 120)
    const text = shortText(chapter.text, 'Chapter notes', 1200)
    let cueEnd = startMs
    const rawCaptions = chapter.captions ?? []
    if (!Array.isArray(rawCaptions) || rawCaptions.length > 40) throw new Error('Each chapter supports up to 40 caption cues.')
    const captions = rawCaptions.map(cue => {
      if (!Number.isSafeInteger(cue?.startMs) || !Number.isSafeInteger(cue?.endMs) ||
          cue.startMs < cueEnd || cue.endMs <= cue.startMs || cue.endMs > endMs) throw new Error('Caption timings must fit the chapter.')
      cueEnd = cue.endMs
      return { startMs: cue.startMs, endMs: cue.endMs, text: shortText(cue.text, 'Caption', 240).replace(/[\r\n\t]+/g, ' ') }
    })
    return { id: 'chapter-' + (index + 1), startMs, endMs, title, text, captions }
  })
}

export async function importTutorial({ db, storage, file, metadata }) {
  const title = shortText(metadata.title, 'Tutorial title', 180)
  const creator = shortText(metadata.creator, 'Creator', 120)
  const language = shortText(metadata.language, 'Language', 15).toLowerCase()
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/.test(language)) throw new Error('Supply the tutorial language tag.')
  const rights = metadata.rights
  if (!rights || rights.allowProcessing !== true || rights.allowExcerptPlayback !== true || rights.allowDerivative !== true) {
    throw new Error('Record explicit processing, excerpt playback and derivative permission.')
  }
  const rightsRecord = { allowProcessing: true, allowExcerptPlayback: true, allowDerivative: true,
    basis: shortText(rights.basis, 'Rights basis', 300), reference: shortText(rights.reference, 'Private authorization reference', 600) }
  const expiry = rights.expiresAt ? new Date(rights.expiresAt) : null
  if (expiry && (!Number.isFinite(+expiry) || +expiry <= Date.now())) throw new Error('Supply a future rights expiration.')
  const origin = originOf(metadata.originUrl)
  const asset = await importPrivateVideo(storage, file)
  const chapters = validateTutorialChapters(metadata.chapters, asset.durationMs)
  const id = 'tutorial-' + asset.digest.slice(0, 32)
  const cueHash = hash(chapters)
  return db.transaction(async tx => {
    await tx.query(`INSERT INTO capx_intel.tutorial_assets
      (id,sha256,size_bytes,duration_ms,title,creator,language,origin_url,rights,rights_expires_at,cues,cue_hash)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11::jsonb,$12) ON CONFLICT (id) DO NOTHING`,
    [id, asset.digest, asset.size, asset.durationMs, title, creator, language, origin, json(rightsRecord), expiry, json(chapters), cueHash])
    const row = (await tx.query('SELECT * FROM capx_intel.tutorial_assets WHERE id=$1 FOR UPDATE', [id])).rows[0]
    if (row.revoked_at || row.sha256 !== asset.digest || row.cue_hash !== cueHash ||
        hash([row.title, row.creator, row.language, row.origin_url, row.rights, row.rights_expires_at?.toISOString() ?? null]) !==
        hash([title, creator, language, origin, rightsRecord, expiry?.toISOString() ?? null])) {
      fail(409, 'TUTORIAL_VERSION_CONFLICT', 'These bytes already have a different or revoked registration.')
    }
    return { id, sha256: asset.digest, durationMs: asset.durationMs, cueHash, chapters: chapters.length }
  })
}

export function rankChapterWindows(assets, query) {
  const queryWords = words(query)
  const candidates = []
  for (const asset of assets) for (const chapter of asset.cues) {
    const titleWords = words(chapter.title)
    const textWords = words(chapter.text)
    const matches = [...queryWords].filter(word => titleWords.has(word) || textWords.has(word))
    const titleMatches = matches.filter(word => titleWords.has(word))
    if (matches.length < 2 || !titleMatches.length) continue
    const duration = chapter.endMs - chapter.startMs
    const points = Math.round(35 * titleMatches.length / titleWords.size + 20 * matches.length / queryWords.size +
      20 + 10 + (duration >= 45_000 ? 5 : 2))
    candidates.push({ asset, chapter, points, matches })
  }
  return candidates.sort((a, b) => b.points - a.points || a.asset.id.localeCompare(b.asset.id) ||
    a.chapter.startMs - b.chapter.startMs).slice(0, 3)
}

const clipId = (asset, chapter) => 'topic-clip-' + hash([asset.id, asset.sha256, chapter.startMs, chapter.endMs]).slice(0, 36)

function candidateDocument(asset, chapter) {
  return { id: clipId(asset, chapter), lane: 'watch', source: 'Local tutorial', title: chapter.title,
    creatorName: asset.creator, creatorUrl: asset.origin_url ?? '#/home', canonicalUrl: asset.origin_url ?? '#/home',
    language: asset.language, minutes: Math.ceil((chapter.endMs - chapter.startMs) / 60_000),
    licence: 'Authorized excerpt', status: 'unavailable', provenance: basis,
    media: { kind: 'topic-clip', tutorialId: asset.id, sourceTitle: asset.title, startMs: chapter.startMs, endMs: chapter.endMs,
      chapterStartMs: chapter.chapterStartMs ?? chapter.startMs, chapterEndMs: chapter.chapterEndMs ?? chapter.endMs,
      sourceDurationMs: asset.duration_ms, sourceHash: asset.sha256, cueHash: asset.cue_hash } }
}

async function evaluatedClip(db, id, { courseId, courseVersion, unitId }) {
  return (await db.query(`SELECT r.document,e.points,e.rationale FROM capx_intel.resource_catalog r
    JOIN capx_intel.resource_evaluations e ON r.id=e.resource_id
    WHERE r.id=$1 AND e.course_id=$2 AND e.course_version=$3 AND e.unit_id=$4 AND r.status IN ('draft','published')`,
  [id, courseId, courseVersion, unitId])).rows[0]
}

async function getAsset(db, id, lock = false) {
  const row = (await db.query(`SELECT a.* FROM capx_intel.tutorial_assets a WHERE a.id=$1 AND ${tutorialAvailable}${lock ? ' FOR SHARE' : ''}`, [id])).rows[0]
  if (!row) assetMissing()
  return row
}

export async function bindClipSelection({ tx, candidate, storage, review, objectiveId, objectiveHash }) {
  if (!storage) assetMissing()
  const asset = await getAsset(tx, candidate.media.tutorialId, true)
  const { startMs, endMs, sourceHash, cueHash } = candidate.media
  if (sourceHash !== asset.sha256 || cueHash !== asset.cue_hash) assetMissing()
  const reason = redactKnownPatterns(shortText(review, 'Explain the viewed clip and its boundaries', 800)).sourceText
  if (reason.length < 12) fail(422, 'CLIP_REVIEW_REQUIRED', 'Record why the viewed clip fits this objective and where it starts and ends.')
  let clip = (await tx.query('SELECT * FROM capx_intel.topic_clip_files WHERE resource_id=$1', [candidate.id])).rows[0]
  if (!clip) {
    const created = await excerptPrivateVideo(storage, sizes(asset), startMs, endMs)
    clip = (await tx.query(`INSERT INTO capx_intel.topic_clip_files (resource_id,tutorial_id,sha256,size_bytes,duration_ms)
      VALUES ($1,$2,$3,$4,$5) RETURNING *`, [candidate.id, asset.id, created.digest, created.size, created.durationMs])).rows[0]
  } else await verifyPrivateVideo(storage, sizes(asset))
  const { chapterStartMs = startMs, chapterEndMs = endMs } = candidate.media
  const hasCaptions = Boolean(asset.cues.find(cue => cue.startMs === chapterStartMs && cue.endMs === chapterEndMs)?.captions
    ?.some(cue => cue.endMs > startMs && cue.startMs < endMs))
  return { ...candidate, media: { ...candidate.media, objectiveId, objectiveHash, clipHash: clip.sha256, durationMs: clip.duration_ms, hasCaptions },
    notes: { summary: reason, takeaways: [], lookFor: [], pitfall: '' } }
}

function reviewedObjective(unit, payload, id) {
  const index = unit.objectiveIds.indexOf(id)
  if (index < 0) fail(422, 'OBJECTIVE_NOT_FOUND', 'Choose an objective from this unit.')
  const selected = payload?.acceptedAi?.find(({ stage }) => stage === 'A2')
  const outline = selected && payload.aiProposals?.A2?.items[selected.index]?.output
  const text = (outline?.units?.find(item => item.unitId === unit.id)?.objectives[index]?.text ?? unit.objectives[index]).trim()
  return { text, hash: hash([id, text]) }
}

export function registerTopicClips({ route, db, services, storage, log, selectResource }) {
  async function reviewPlacement(principal, input) {
    const location = loc(input)
    if (principal.role === 'admin') operationsScope(principal)
    else if (principal.role !== 'mentor') fail(403, 'FORBIDDEN', 'Only a course reviewer can access the tutorial source.')
    const { courseId, courseVersion, unitId } = location
    const row = (await db.query(`SELECT v.role_id,v.document,g.version AS gate_version,outline.review_payload AS outline FROM capx_intel.course_versions v
      JOIN capx_intel.gates g ON g.role_id=v.role_id AND g.role_version=v.role_version AND g.kind='G3'
      LEFT JOIN capx_intel.gates outline ON outline.role_id=v.role_id AND outline.role_version=v.role_version AND outline.kind='G2' AND outline.status='approved'
      WHERE v.course_id=$1 AND v.version=$2 AND v.status='draft' AND g.status IN ('pending','changes_requested')`, [courseId, courseVersion])).rows[0]
    const unit = row?.document.modules.flatMap(module => module.units).find(item => item.id === unitId)
    if (!unit || (principal.role === 'mentor' && !(await services.getMentorAssignments(principal))
      .some(assignment => assignment === row.role_id || assignment.roleId === row.role_id))) {
      fail(404, 'UNIT_NOT_FOUND', 'This draft unit was not found in your review queue.')
    }
    if (!storage) fail(503, 'TUTORIAL_STORAGE_DISABLED', 'Local tutorial storage is unavailable.')
    return { ...location, unit, gateVersion: row.gate_version, outline: row.outline }
  }

  route('POST', '/review/topic-clips/search', async ({ principal, body }) => {
    const { courseId, courseVersion, unitId, unit, gateVersion, outline } = await reviewPlacement(principal, body)
    await services.rateLimit?.('topic-clip-search:' + principal.userId, 16, 60)
    const objective = reviewedObjective(unit, outline, body.objectiveId)
    const registry = await services.getCapabilities()
    const terms = registry.filter(c => unit.capabilityIds.includes(c.id)).map(c => c.title)
    const { rows: assets } = await db.query(`SELECT a.* FROM capx_intel.tutorial_assets a WHERE ${tutorialAvailable}
      AND a.language IN ('en','en-us','en-gb') ORDER BY a.id LIMIT 80`)
    const ranked = rankChapterWindows(assets, [unit.title, objective.text, ...terms].join(' '))
    const items = await db.transaction(async tx => {
      const candidates = []
      for (const { asset, chapter, points, matches } of ranked) {
        const resource = candidateDocument(asset, chapter)
        const rationale = { objectiveId: body.objectiveId, basis, rubric: 'chapter-lexical-v1', terms: matches }
        await tx.query("INSERT INTO capx_intel.resource_catalog (id,document,status) VALUES ($1,$2::jsonb,'draft') ON CONFLICT (id) DO NOTHING",
          [resource.id, json(resource)])
        const inserted = await tx.query(`INSERT INTO capx_intel.resource_evaluations
          (course_id,course_version,unit_id,resource_id,points,rationale) SELECT $1,$2,$3,id,$5,$6::jsonb
          FROM capx_intel.resource_catalog WHERE id=$4 AND status IN ('draft','published')
          ON CONFLICT (course_id,course_version,unit_id,resource_id) DO UPDATE SET points=EXCLUDED.points,rationale=EXCLUDED.rationale,evaluated_at=now()
          RETURNING resource_id`, [courseId, courseVersion, unitId, resource.id, points,
          json(['objective:' + body.objectiveId, objective.hash, basis, 'Matched terms: ' + matches.join(', ')])])
        if (inserted.rowCount) candidates.push({ resource, points, rationale })
      }
      return candidates
    })
    await audit(services, log, { principal, action: 'intel.topic-clip.search', subjectId: unitId, details: { courseId, courseVersion, matches: items.length } })
    return { data: { items, gateVersion, objectiveText: objective.text, abstained: items.length === 0 } }
  })

  route('POST', '/review/topic-clips/select', async ({ principal, body }) => {
    const { courseId, courseVersion, unitId, unit, outline } = await reviewPlacement(principal, body)
    await services.rateLimit?.('topic-clip-select:' + principal.userId, 8, 60)
    const resourceId = shortText(body.resourceId, 'Clip', 120)
    if (!/^topic-clip-[a-f0-9]{36}$/.test(resourceId)) fail(422, 'CLIP_REQUIRED', 'Choose a suggested topic clip.')
    const reason = shortText(body.reason, 'Why the viewed clip fits', 800)
    const objective = reviewedObjective(unit, outline, body.objectiveId)
    const data = await selectResource({ db, courseId, courseVersion, unitId, resourceId, storage,
      expectedVersion: expectedVersion(body.expectedVersion), clipReview: reason, objectiveId: body.objectiveId, objectiveHash: objective.hash })
    await audit(services, log, { principal, action: 'intel.topic-clip.select', subjectId: resourceId,
      details: { courseId, courseVersion, unitId, objectiveId: body.objectiveId, gateVersion: data.gateVersion } })
    return { data }
  })

  route('POST', '/review/topic-clips/adjust', async ({ principal, body }) => {
    const placement = await reviewPlacement(principal, body)
    await services.rateLimit?.('topic-clip-adjust:' + principal.userId, 12, 60)
    const objective = reviewedObjective(placement.unit, placement.outline, body.objectiveId)
    const id = shortText(body.resourceId, 'Clip', 120)
    const { startMs, endMs } = body
    return db.transaction(async tx => {
      const original = await evaluatedClip(tx, id, placement)
      const media = original?.document.media
      if (media?.kind !== 'topic-clip' || original.rationale[1] !== objective.hash) assetMissing()
      const asset = await getAsset(tx, media.tutorialId, true)
      const chapter = asset.cues.find(cue => cue.startMs === (media.chapterStartMs ?? media.startMs) &&
        cue.endMs === (media.chapterEndMs ?? media.endMs))
      if (!chapter || asset.sha256 !== media.sourceHash || asset.cue_hash !== media.cueHash ||
          !Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < chapter.startMs || endMs > chapter.endMs ||
          endMs - startMs < Math.min(30_000, chapter.endMs - chapter.startMs)) {
        fail(422, 'CLIP_BOUNDS_INVALID', 'Keep the clip in its chapter and include at least 30 seconds or the complete shorter chapter.')
      }
      const resource = candidateDocument(asset, { ...chapter, startMs, endMs,
        chapterStartMs: chapter.startMs, chapterEndMs: chapter.endMs })
      const rationale = [...original.rationale.slice(0, 4), 'Reviewer-adjusted chapter interval']
      await tx.query("INSERT INTO capx_intel.resource_catalog (id,document,status) VALUES ($1,$2::jsonb,'draft') ON CONFLICT (id) DO NOTHING",
        [resource.id, json(resource)])
      const saved = await tx.query(`INSERT INTO capx_intel.resource_evaluations
        (course_id,course_version,unit_id,resource_id,points,rationale) SELECT $1,$2,$3,id,$5,$6::jsonb
        FROM capx_intel.resource_catalog WHERE id=$4 AND status IN ('draft','published')
        ON CONFLICT (course_id,course_version,unit_id,resource_id) DO UPDATE SET rationale=EXCLUDED.rationale RETURNING resource_id`,
      [placement.courseId, placement.courseVersion, placement.unitId, resource.id, original.points, json(rationale)])
      if (!saved.rowCount) assetMissing()
      return { data: { resource, points: original.points, rationale: { basis: 'Reviewer-adjusted chapter interval', terms: [] } } }
    })
  })

  for (const method of ['GET', 'HEAD']) {
    route(method, '/review/topic-clips/:id/source', async ({ principal, params, query }) => {
      const placement = await reviewPlacement(principal, query)
      const row = await evaluatedClip(db, params.id, placement)
      if (row?.document.media?.kind !== 'topic-clip') assetMissing()
      const asset = await getAsset(db, row.document.media.tutorialId)
      if (row.document.media.sourceHash !== asset.sha256 || row.document.media.cueHash !== asset.cue_hash) assetMissing()
      await services.rateLimit?.('topic-clip-preview:' + principal.userId, 100, 60)
      return { stream: privateVideoResponse(storage, sizes(asset)) }
    })
    route(method, '/learner/topic-clips/:id/:format', async ({ principal, params, query }) => {
      if (!['video', 'captions'].includes(params.format)) fail(404, 'NOT_FOUND', 'Choose an available clip format.')
      if (principal.role !== 'learner') fail(403, 'FORBIDDEN', 'Enroll to play this clip.')
      const { courseId, courseVersion, unitId } = loc(query)
      const row = (await db.query(`SELECT f.sha256,f.size_bytes,f.duration_ms,a.sha256 AS original_hash,a.size_bytes AS original_size,
        CASE WHEN $6='captions' THEN a.cues END AS cues,p.approved_document->'media' AS media
        FROM capx_core.enrollments e JOIN capx_intel.course_versions v ON v.course_id=e.course_id AND v.version=e.course_version
        JOIN capx_intel.resource_placements p ON p.course_id=v.course_id AND p.course_version=v.version
        JOIN capx_intel.resource_catalog r ON r.id=p.resource_id
        JOIN capx_intel.topic_clip_files f ON f.resource_id=r.id JOIN capx_intel.tutorial_assets a ON a.id=f.tutorial_id
        WHERE e.learner_id=$1 AND e.course_id=$2 AND e.course_version=$3 AND p.unit_id=$4 AND r.id=$5
          AND v.status IN ('published','stale') AND v.published_at IS NOT NULL AND r.status='published'
          AND p.approved_document->>'status'='published' AND p.approved_document->'media'->>'clipHash'=f.sha256
          AND p.approved_document->'media'->>'sourceHash'=a.sha256 AND p.approved_document->'media'->>'cueHash'=a.cue_hash
          AND ${tutorialAvailable}`,
      [principal.userId, courseId, courseVersion, unitId, params.id, params.format])).rows[0]
      if (!row || !storage) assetMissing()
      await services.rateLimit?.('topic-clip-fetch:' + principal.userId, 160, 60)
      await verifyPrivateVideo(storage, { digest: row.original_hash, size: row.original_size })
      if (params.format === 'captions') {
        const { startMs, endMs, chapterStartMs = startMs, chapterEndMs = endMs } = row.media
        const cues = row.cues.find(cue => cue.startMs === chapterStartMs && cue.endMs === chapterEndMs)?.captions
          ?.filter(cue => cue.endMs > startMs && cue.startMs < endMs)
        if (!cues?.length) assetMissing()
        const time = (ms) => new Date(ms - startMs).toISOString().slice(11, 23)
        const caption = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        const vtt = 'WEBVTT\n\n' + cues.map(cue => time(Math.max(startMs, cue.startMs)) + ' --> ' + time(Math.min(endMs, cue.endMs))
          + '\n' + caption(cue.text)).join('\n\n') + '\n'
        return { stream(request, response) {
          response.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff', 'Content-Length': Buffer.byteLength(vtt) })
          response.end(request.method === 'HEAD' ? undefined : vtt)
        } }
      }
      return { stream: privateVideoResponse(storage, sizes(row)) }
    })
  }
  route('POST', '/admin/tutorials/:id/revoke', async ({ principal, params, body }) => {
    operationsScope(principal)
    const reason = shortText(body.reason, 'Rights revocation reason', 400)
    const result = await db.query(`UPDATE capx_intel.tutorial_assets SET revoked_at=now(),revoke_reason=$2
      WHERE id=$1 AND revoked_at IS NULL RETURNING id`, [params.id, reason])
    if (result.rowCount) await audit(services, log, { principal, action: 'intel.tutorial.revoke', subjectId: params.id })
    return { data: { revoked: Boolean(result.rowCount) } }
  })
}
