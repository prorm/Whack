import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { process as runLedger, rupees, SCENE, toPaise } from '../../../app/src/flux/payments.ts'
import { redactKnownPatterns } from './redaction.mjs'

const ARTIFACT_VERSION = 'payments-refund-storyboard-v1'
const MEDIA_TYPES = { html: 'text/html; charset=utf-8', vtt: 'text/vtt; charset=utf-8', json: 'application/json' }
const AVAILABLE_ENGLISH = 'Timed storyboard and transcript in English. Narration pending.'
const FILE_HASH = /^[a-f0-9]{64}$/

function refundExample() {
  const orderId = 'STORY-REFUND'
  const events = [
    { id: 'story-capture', type: 'payment.captured', orderId, amount: SCENE.capture },
    { id: 'story-partial-refund', type: 'refund.requested', orderId, amount: SCENE.partialRefund },
    { id: 'story-follow-up', type: 'refund.requested', orderId, amount: SCENE.secondRefund },
  ]
  const afterPartial = runLedger(events.slice(0, 2))
  const followingRequest = runLedger(events)
  return {
    captured: afterPartial.creditedPaise,
    refunded: afterPartial.refundedPaise,
    remaining: afterPartial.creditedPaise - afterPartial.refundedPaise,
    requested: toPaise(events.at(-1).amount),
    response: followingRequest.statuses.at(-1),
    finalRefunded: followingRequest.refundedPaise,
  }
}

function timedScenes(script) {
  let startMs = 0
  return script.map(([id, chapter, spoken, scene]) => {
    const wordCount = spoken.split(/\s+/).length
    const endMs = startMs + Math.max(3_500, Math.ceil(wordCount / 2.3 * 1_000))
    const line = { id, chapter, spoken, scene, startMs, endMs }
    startMs = endMs
    return line
  })
}

export function buildExplainerStoryboard() {
  const numbers = refundExample()
  const fmt = (key) => rupees(numbers[key])
  const lines = timedScenes([
    ['refund-hook', 'Read the refund balance', 'Support submits another refund. How much can the order return?', 'hook'],
    ['refund-capture', 'Find the capture', `The ledger shows ${fmt('captured')} captured for this order. Begin with that amount.`, 'capture'],
    ['refund-subtract', 'Subtract prior refunds', `The earlier refund was ${fmt('refunded')}. Subtract it from the captured amount.`, 'prior-refund'],
    ['refund-remaining', 'Check the remainder', `The remaining refundable balance is ${fmt('remaining')}. Check each new request against this balance.`, 'balance'],
    ['refund-pitfall', 'Check the new request', `The ${fmt('requested')} request exceeds the balance. This simulator returns HTTP ${numbers.response} and records no new refund.`, 'refused'],
    ['refund-finish', 'Reconcile the ledger', 'Keep amounts in whole paise. Read captured funds, subtract earlier refunds, and verify that a rejected refund leaves the ledger unchanged.', 'recap'],
  ])
  const transcript = lines.map(({ spoken }) => spoken).join('\n\n')
  const contentHash = createHash('sha256').update(JSON.stringify([ARTIFACT_VERSION, lines, numbers])).digest('hex')
  return {
    id: 'explainer-refund-balance', contentHash, promptVersion: ARTIFACT_VERSION, title: 'How much can this order still refund?',
    status: 'draft', kind: 'storyboard', language: 'en', narrationStatus: 'narration_pending', mediaNote: AVAILABLE_ENGLISH,
    timing: 'estimated', durationMs: lines.at(-1).endMs, lines, numbers, transcript,
    provenance: 'Existing FLUX Backend & Payments simulator and authored demonstration', practiceRoute: '#/fl-lesson?id=p3',
  }
}

export function verifyStoryboard(artifact) {
  const reference = buildExplainerStoryboard()
  const errors = []
  if (!artifact || !Array.isArray(artifact.lines)) return ['Storyboard lines are missing.']
  if (artifact.lines.length !== reference.lines.length || new Set(artifact.lines.map(({ id }) => id)).size !== artifact.lines.length) {
    errors.push('Storyboard line IDs are incomplete or duplicated.')
  }
  if (artifact.durationMs > 360_000 || artifact.durationMs !== artifact.lines.at(-1)?.endMs) errors.push('Storyboard duration is invalid.')
  for (const [index, line] of artifact.lines.entries()) {
    if (!Number.isSafeInteger(line.startMs) || !Number.isSafeInteger(line.endMs) || line.endMs <= line.startMs ||
        line.startMs !== (index > 0 ? artifact.lines[index - 1].endMs : 0)) errors.push(`Time range is invalid for line ${index + 1}.`)
    if (line.spoken !== reference.lines[index]?.spoken) errors.push(`Line ${index + 1} differs from the simulator-backed script.`)
  }
  for (const key of Object.keys(reference.numbers)) {
    if (reference.numbers[key] !== artifact.numbers?.[key]) errors.push(`The ${key} assertion differs from the simulator.`)
  }
  if (reference.transcript !== artifact.transcript) errors.push('The transcript differs from the simulator-backed script.')
  if (reference.contentHash !== artifact.contentHash) errors.push('The storyboard content hash differs.')
  return errors
}

function timestamp(milliseconds) {
  return new Date(milliseconds).toISOString().slice(11, 23)
}

function splitCaption(text) {
  const lines = ['']
  for (const word of text.split(' ')) {
    const line = lines.at(-1)
    if (line.length + word.length + 1 > 58 && line) lines.push(word)
    else lines[lines.length - 1] = line ? `${line} ${word}` : word
  }
  return lines.join('\n')
}

export function storyboardVtt(artifact) {
  if (verifyStoryboard(artifact).length) throw new TypeError('Verify the storyboard before rendering captions.')
  return 'WEBVTT\n\n' + artifact.lines.map(({ id, startMs, endMs, spoken }) =>
    `${id}\n${timestamp(startMs)} --> ${timestamp(endMs)}\n${splitCaption(spoken)}`).join('\n\n') + '\n'
}

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])

export function renderStoryboardHtml(artifact) {
  if (verifyStoryboard(artifact).length) throw new TypeError('Verify the storyboard before rendering it.')
  const rows = [['Captured', 'captured'], ['Already refunded', 'refunded'], ['Still refundable', 'remaining'], ['New request', 'requested']]
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <title>${escapeHtml(artifact.title)}</title><style>
    :root{color-scheme:dark;background:#101216;color:#f2f4f8;font:17px/1.55 system-ui,sans-serif}
    main{max-width:60ch;margin:auto;padding:clamp(1rem,4vw,3rem)} h1{font-size:clamp(1.8rem,7vw,3rem);line-height:1.06;margin:.5rem 0}
    h2{font-size:1.1rem;margin:0} p{margin:.4rem 0 0} .muted{color:#a5aebb} dl{display:grid;grid-template-columns:1fr auto;margin:1.5rem 0 2rem;border-block:1px solid #303744}
    dt,dd{padding:.55rem 0;margin:0;border-bottom:1px solid #262b34} dd{font-variant-numeric:tabular-nums;text-align:right;color:#55e6c1}
    ol{margin:0;padding-left:0;list-style:none} li{display:grid;grid-template-columns:5rem 1fr;gap:1rem;padding:1rem 0;border-bottom:1px solid #303744}
    time{font: .9rem ui-monospace,monospace;color:#79aaff;padding-top:.2rem} footer{color:#a5aebb;font-size:.9rem;margin-top:1.75rem}
    @media(max-width:410px){li{grid-template-columns:1fr;gap:.35rem}}</style></head>
    <body><main><header><p class="muted">Draft storyboard · ${escapeHtml(artifact.mediaNote)}</p><h1>${escapeHtml(artifact.title)}</h1></header>
    <dl aria-label="Simulated order ledger">${rows.map(([label, key]) =>
      `<dt>${label}</dt><dd>${escapeHtml(rupees(artifact.numbers[key]))}</dd>`).join('')}</dl>
    <ol aria-label="Storyboard transcript">${artifact.lines.map(({ startMs, chapter, spoken }) => {
      const time = timestamp(startMs).slice(3, 8)
      return `<li><time>${time}</time><div><h2>${escapeHtml(chapter)}</h2><p>${escapeHtml(spoken)}</p></div></li>`
    }).join('')}</ol><footer>${escapeHtml(artifact.provenance)}</footer></main></body></html>`
}

export function createLocalMediaStorage(root) {
  if (typeof root !== 'string' || !isAbsolute(root)) throw new TypeError('Use an absolute local media directory.')
  const location = resolve(root)
  const pathOf = (contentHash, format) => {
    if (!FILE_HASH.test(contentHash) || !Object.hasOwn(MEDIA_TYPES, format)) throw new TypeError('Invalid media key.')
    return join(location, `${contentHash}.${format}`)
  }
  return {
    async write(contentHash, format, body) {
      const target = pathOf(contentHash, format)
      const temporary = `${target}.${randomUUID()}.tmp`
      if (typeof body !== 'string' || Buffer.byteLength(body) > 256_000) throw new TypeError('Invalid media body.')
      await mkdir(location, { recursive: true })
      try {
        await writeFile(temporary, body, { encoding: 'utf8', flag: 'wx' })
        await rename(temporary, target)
      } finally {
        await unlink(temporary).catch((error) => { if (error.code !== 'ENOENT') throw error })
      }
      return target
    },
    async read(contentHash, format) {
      return { body: await readFile(pathOf(contentHash, format)), type: MEDIA_TYPES[format] }
    },
  }
}

export async function persistStoryboard(storage, artifact = buildExplainerStoryboard()) {
  const errors = verifyStoryboard(artifact)
  if (errors.length) throw new TypeError(errors.join(' '))
  const [html, captions, manifest] = await Promise.all([
    storage.write(artifact.contentHash, 'html', renderStoryboardHtml(artifact)),
    storage.write(artifact.contentHash, 'vtt', storyboardVtt(artifact)),
    storage.write(artifact.contentHash, 'json', JSON.stringify(artifact, null, 2)),
  ])
  return { html, captions, manifest, contentHash: artifact.contentHash, status: artifact.status }
}

export function draftResourceNotes(unit, resource, observations) {
  // An author supplies their own observation from checking the resource. Feed text never goes into notes.
  const phrases = (list, max) => (Array.isArray(list) ? list : []).filter((line) => typeof line === 'string')
    .map((line) => redactKnownPatterns(line.trim()).sourceText).filter(Boolean).slice(0, max)
  const summary = phrases([observations?.summary], 1)[0]
  const takeaways = phrases(observations?.takeaways, 5)
  const lookFor = phrases(observations?.lookFor, 3)
  const [pitfall] = phrases([observations?.pitfall], 1)
  const prerequisiteIds = [...(unit.prerequisiteIds ?? [])]
  const words = [summary, ...takeaways, ...lookFor, pitfall].filter(Boolean).join(' ').match(/\S+/g) ?? []
  if (!resource?.canonicalUrl || !resource?.creatorName || !resource?.creatorUrl || !summary || !takeaways.length ||
      !lookFor.length || !pitfall || words.length > 120) throw new TypeError('Add attributed, original notes in 120 words or fewer.')
  return { resourceId: resource.id, unitId: unit.id, notes: { summary, takeaways, lookFor, pitfall },
    prerequisiteIds, status: 'draft', provenance: 'author observation' }
}

function keywordSet(text) {
  return new Set((text.toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) ?? [])
    .filter((word) => !['what', 'where', 'which', 'when', 'should', 'explain', 'help', 'this', 'that', 'about', 'could', 'would'].includes(word)))
}

export function coachFromPublishedUnit({ courseId, courseVersion, unit, question }) {
  if (!unit || typeof question !== 'string' || !question.trim() || question.length > 600 || !courseId ||
      !Number.isSafeInteger(courseVersion) || courseVersion < 1) throw new TypeError('Ask a question of up to 600 characters about a published unit.')
  const base = { mode: 'deterministic', courseId, courseVersion, unitId: unit.id }
  const clean = redactKnownPatterns(question).sourceText
  if (/\b(?:hidden (?:test|seed|case)s?|answer key|expected answers?|grade (?:me|my)|grade override|exam (?:answers?|solutions?|seed)|trial (?:answers?|solutions?|seed))\b/i.test(clean)) {
    return { ...base, kind: 'assessment_redirect', answer: 'Use the published practice activities to check your reasoning. The coach can explain the learning objectives and summarize reviewed resources.', sources: [] }
  }
  const keywords = keywordSet(clean)
  const readable = (unit.resources ?? []).filter((resource) => resource.status === 'published' && resource.notes?.summary)
  const ranked = readable.map((resource) => ({ resource, coverage: [...keywordSet(`${resource.title} ${resource.notes.summary}`)]
    .filter((word) => keywords.has(word)).length })).filter(({ coverage }) => coverage > 0)
    .sort((a, b) => b.coverage - a.coverage || a.resource.id.localeCompare(b.resource.id))
  const resource = ranked[0]?.resource
  if (resource) return { ...base, kind: 'hint', answer: resource.notes.summary,
    sources: [{ id: resource.id, title: resource.title, url: resource.canonicalUrl }] }
  const objectives = (Array.isArray(unit.objectives) ? unit.objectives : []).slice(0, 3)
  return { ...base, kind: 'overview', answer: objectives.length ? `Work through the published objectives. ${objectives.join(' ')}`
    : 'This unit has no reviewed coaching notes. Open its published material to continue.', sources: [] }
}

export function suggestModeration(text) {
  if (typeof text !== 'string' || text.length > 12_000) throw new TypeError('Moderation requires bounded message text.')
  const redactions = redactKnownPatterns(text).redactions
  const reasons = [...new Set(redactions.map(({ category }) => category === 'contact_email' ? 'possible_contact_details' : 'possible_secret'))]
  if ((text.match(/https?:\/\//gi) ?? []).length >= 5) reasons.push('possible_link_spam')
  return { advisory: true, reasons }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , command, directory] = process.argv
  if (command !== '--preview' || !directory) {
    console.error('Usage: node scripts/capx/intelligence/explain.mjs --preview <output-directory>')
    process.exitCode = 2
  } else {
    const generated = await persistStoryboard(createLocalMediaStorage(resolve(directory)))
    console.log(JSON.stringify(generated, null, 2))
  }
}
