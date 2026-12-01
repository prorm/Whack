import { roleRow } from './roles.mjs';
import { bindClipSelection } from './topic-clips.mjs';
import { assertVersion, expectedVersion, fail, hash, json, shortText } from './support.mjs';

const SOURCES = new Set(['youtube', 'dev', 'hashnode', 'freecodecamp']);
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port;
  } catch {
    return false;
  }
}

function projectCandidate(id, candidate) {
  const { lane, source, title, creatorName, creatorUrl, canonicalUrl, language, minutes, licence, provenance } = candidate;
  if (!SOURCES.has(source) || !['watch', 'read'].includes(lane) || typeof title !== 'string' || !title.trim() ||
      typeof creatorName !== 'string' || !creatorName.trim() || !httpsUrl(creatorUrl) || !httpsUrl(canonicalUrl) ||
      typeof language !== 'string' || !language.trim() || language === 'und' || !Number.isSafeInteger(minutes) || minutes < 1 || minutes > 30 ||
      provenance !== `${source}:official-metadata`) {
    fail(422, 'RESOURCE_METADATA_REQUIRED', 'The selected resource needs complete reviewed metadata.');
  }
  const projected = { id, lane, source, title, creatorName, creatorUrl, canonicalUrl, language, minutes,
    licence: typeof licence === 'string' ? licence : null, status: 'unavailable', provenance };
  if (lane === 'watch') {
    const videoId = candidate.media?.videoId;
    if (source !== 'youtube' || candidate.media?.kind !== 'youtube' || typeof videoId !== 'string' || !VIDEO_ID.test(videoId)) {
      fail(422, 'RESOURCE_METADATA_REQUIRED', 'The selected video needs verified embed metadata.');
    }
    projected.media = { kind: 'youtube', videoId, url: `https://www.youtube-nocookie.com/embed/${videoId}` };
  }
  return projected;
}

export async function listEvaluations(db, { courseId, courseVersion, unitId }) {
  const id = shortText(courseId, 'Course');
  const version = expectedVersion(courseVersion);
  const unit = unitId == null ? null : shortText(unitId, 'Unit');
  const result = await db.query(`SELECT e.resource_id AS "resourceId", e.course_id AS "courseId", e.course_version AS "courseVersion",
    e.unit_id AS "unitId", e.points, e.rationale, e.evaluated_at AS "evaluatedAt", r.document AS resource,
    p.resource_id IS NOT NULL AS selected
    FROM capx_intel.resource_evaluations e JOIN capx_intel.resource_catalog r ON r.id=e.resource_id
    LEFT JOIN capx_intel.resource_placements p USING (course_id, course_version, unit_id, resource_id)
    WHERE e.course_id=$1 AND e.course_version=$2 AND ($3::text IS NULL OR e.unit_id=$3)
      AND r.status IN ('draft','published') AND NOT EXISTS (
        SELECT 1 FROM capx_intel.source_opt_outs o WHERE o.url IN (r.document->>'canonicalUrl',r.document->>'creatorUrl'))
    ORDER BY e.unit_id, e.points DESC, e.resource_id`, [id, version, unit]);
  return result.rows;
}

export async function selectResource({ db, courseId, courseVersion, unitId, resourceId, expectedVersion: wantedGateVersion,
  storage, clipReview, objectiveId, objectiveHash }) {
  const id = shortText(courseId, 'Course');
  const version = expectedVersion(courseVersion);
  const target = shortText(unitId, 'Unit');
  const candidateId = shortText(resourceId, 'Resource');
  return db.transaction(async tx => {
    const descriptor = (await tx.query('SELECT role_id,role_version FROM capx_intel.course_versions WHERE course_id=$1 AND version=$2', [id, version])).rows[0];
    if (!descriptor) fail(404, 'COURSE_NOT_FOUND', 'Course version not found.');
    const role = await roleRow(tx, descriptor.role_id, { lock: true });
    if (!role || role.version !== descriptor.role_version || role.status !== 'confirmed') {
      fail(409, 'COURSE_NOT_IN_REVIEW', 'Select resources for the current confirmed role version.');
    }
    const gate = (await tx.query(`SELECT id,version,status,applicable,review_payload FROM capx_intel.gates
      WHERE role_id=$1 AND role_version=$2 AND kind='G3' FOR UPDATE`, [role.id, role.version])).rows[0];
    if (!gate?.applicable || !['pending', 'changes_requested'].includes(gate.status)) {
      fail(409, 'GATE_CLOSED', 'Resource selection requires an open G3 review.');
    }
    assertVersion(gate.version, wantedGateVersion);
    const draft = (await tx.query(`SELECT document,status FROM capx_intel.course_versions
      WHERE course_id=$1 AND version=$2 AND role_version=$3 FOR NO KEY UPDATE`, [id, version, role.version])).rows[0];
    if (!draft || draft.status !== 'draft') fail(409, 'COURSE_NOT_IN_REVIEW', 'The course version is read-only.');
    const units = draft.document.modules.flatMap(module => module.units);
    const unit = units.find(item => item.id === target);
    if (!unit) fail(404, 'UNIT_NOT_FOUND', 'The draft unit was not found.');
    const candidate = (await tx.query(`SELECT r.status,r.document,e.rationale FROM capx_intel.resource_catalog r
      JOIN capx_intel.resource_evaluations e ON e.resource_id=r.id
      WHERE e.course_id=$1 AND e.course_version=$2 AND e.unit_id=$3 AND e.resource_id=$4 FOR UPDATE OF r`,
    [id, version, target, candidateId])).rows[0];
    if (!candidate) fail(404, 'RESOURCE_NOT_FOUND', 'This resource was not evaluated for this unit.');
    const optedOut = (await tx.query('SELECT 1 FROM capx_intel.source_opt_outs WHERE url IN ($1,$2) LIMIT 1',
      [candidate.document.canonicalUrl, candidate.document.creatorUrl])).rowCount;
    if (optedOut || !['draft', 'published'].includes(candidate.status)) {
      fail(409, 'RESOURCE_UNAVAILABLE', 'This resource can no longer be selected.');
    }
    const result = { courseId: id, courseVersion: version, unitId: target, resourceId: candidateId, selected: true, gateVersion: gate.version };
    if (unit.resources.some(resource => resource.id === candidateId)) return result;
    const topicClip = candidate.document.media?.kind === 'topic-clip';
    if (topicClip && (!unit.objectiveIds.includes(objectiveId) || candidate.rationale[0] !== 'objective:' + objectiveId ||
        candidate.rationale[1] !== objectiveHash)) {
      fail(409, 'CLIP_SEARCH_STALE', 'Refresh the candidates for this objective before selecting a clip.');
    }
    const resource = topicClip
      ? await bindClipSelection({ tx, candidate: candidate.document, storage, review: clipReview, objectiveId, objectiveHash })
      : projectCandidate(candidateId, candidate.document);
    if (!topicClip && unit.resources.some(item => item.canonicalUrl === resource.canonicalUrl)) {
      fail(409, 'RESOURCE_DUPLICATE', 'This unit already includes the same source URL.');
    }
    await tx.query(`INSERT INTO capx_intel.resource_placements
      (course_id,course_version,unit_id,resource_id,rank,approved_document)
      SELECT $1,$2,$3,$4,COALESCE(max(rank),0)+1,$5::jsonb FROM capx_intel.resource_placements WHERE course_id=$1 AND course_version=$2
      ON CONFLICT (course_id,course_version,unit_id,resource_id) DO NOTHING`,
    [id, version, target, candidateId, json(resource)]);
    unit.resources.push(resource);
    const { rows: privateRows } = await tx.query('SELECT unit_id,spec FROM capx_intel.checkpoints WHERE course_id=$1 AND course_version=$2', [id, version]);
    const privateByUnit = new Map(privateRows.map(({ unit_id, spec }) => [unit_id, spec]));
    const checkpoints = units.map(item => privateByUnit.get(item.id));
    if (checkpoints.some(checkpoint => !checkpoint)) fail(422, 'CURRICULUM_INVALID', 'Rebuild the draft before reviewing resource selection.');
    const payload = { ...gate.review_payload, resources: units.flatMap(item => item.resources) };
    await tx.query('UPDATE capx_intel.course_versions SET document=$3::jsonb WHERE course_id=$1 AND version=$2',
      [id, version, json(draft.document)]);
    const updated = (await tx.query(`UPDATE capx_intel.gates SET review_payload=$2::jsonb,subject_hash=$3,version=version+1
      WHERE id=$1 RETURNING version`, [gate.id, json(payload), hash({ payload, checkpoints })])).rows[0];
    return { ...result, gateVersion: updated.version };
  });
}
