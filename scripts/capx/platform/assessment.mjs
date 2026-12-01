import { randomInt } from 'node:crypto'
import EV from '../../../app/src/flux/blueprints/ev_charger.json' with { type: 'json' }
import { grade, makeTask, outcomes } from '../../../app/src/flux/assess.ts'
import { ApiError, invalid } from './errors.mjs'
import { blueprint, canonicalCapability } from './registry.mjs'
import { digest } from './signing.mjs'

export const issueItems = (entry, random = () => randomInt(1, 0x1_0000_0000)) =>
  entry.items.map(({ id, version }) => ({ id, version, seed: random() }))

export function examTasks(entry, items) {
  if (!Array.isArray(items) || items.length !== entry.items.length) throw stale()
  return items.map((item, index) => {
    const family = entry.items[index]
    if (item.id !== family.id || item.version !== family.version) throw stale()
    const task = makeTask(item.id, item.seed, EV)
    if (task.version !== item.version) throw stale()
    return { family, task }
  })
}

const stale = () => new ApiError(409, 'ASSESSMENT_CHANGED', 'This assessment version changed. Start a fresh trial.')

export function publicTrial(row) {
  const entry = blueprint(row.blueprint_id)
  if (row.blueprint_version !== entry.version) throw stale()
  return {
    id: row.id, blueprintId: entry.id, version: entry.version, issuedAt: row.issued_at.toISOString(), expiresAt: row.expires_at.toISOString(),
    submitted: row.submitted_at !== null,
    ...(row.submitted_at === null ? { draftAnswers: row.draft_answers ?? {}, draftRevision: row.draft_revision ?? 0 } : {}),
    items: examTasks(entry, row.private_items).map(({ family, task }) => ({
      id: family.id, title: family.title, difficulty: family.difficulty, story: task.story, givens: task.givens, asks: task.asks,
    })),
  }
}

export function trialDraftAnswers(trial, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw invalid('Send a draft answer object.')
  const allowed = new Map(trial.items.map(item => [item.id, new Set(item.asks.map(ask => ask.id))]))
  return Object.fromEntries(Object.entries(raw).sort(([a], [b]) => a.localeCompare(b)).map(([itemId, group]) => {
    if (!allowed.has(itemId) || !group || typeof group !== 'object' || Array.isArray(group)) throw invalid('The draft contains an unknown assessment item.')
    return [itemId, Object.fromEntries(Object.entries(group).sort(([a], [b]) => a.localeCompare(b)).map(([id, value]) => {
      if (!allowed.get(itemId).has(id) || typeof value !== 'string' || value.length > 32 || !/^[+-]?\d*(?:[.,]\d*)?$/.test(value.trim())) {
        throw invalid('Use a numeric response for each draft field.')
      }
      return [id, value]
    }))]
  }))
}

function responsesFor(tasks, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== tasks.length) throw invalid('Answer each assessment item.')
  return Object.fromEntries(tasks.map(({ task }) => {
    const group = raw[task.assessmentId]
    if (!group || typeof group !== 'object' || Array.isArray(group) || Object.keys(group).length !== task.asks.length) {
      throw invalid('Answer every question in each item.')
    }
    const values = task.asks.map(({ id }) => {
      const value = group[id]
      if (typeof value !== 'string' || !/^[+-]?\d+(?:[.,]\d+)?$/.test(value.trim()) || value.length > 32) {
        throw invalid('Enter a numeric answer for each question.', { [`${task.assessmentId}:${id}`]: 'Use a number.' })
      }
      return [id, value.trim()]
    })
    return [task.assessmentId, Object.fromEntries(values)]
  }))
}

export function assess(row, raw, submittedAt) {
  const entry = blueprint(row.blueprint_id)
  if (row.blueprint_version !== entry.version) throw stale()
  const tasks = examTasks(entry, row.private_items)
  const answers = responsesFor(tasks, raw)
  const overtime = submittedAt > row.expires_at
  const items = tasks.map(({ family, task }) => {
    const result = grade(task, answers[family.id])
    const perCompetency = Object.entries(outcomes(task, result)).map(([id, value]) => [canonicalCapability(id), value])
    const byCapability = new Map(perCompetency)
    const passed = family.tests.every(({ capabilityId, required }) => !required || byCapability.get(capabilityId)?.pass === true)
    return {
      id: family.id, version: family.version, passed,
      misconceptions: [...new Set(perCompetency.flatMap(([, result]) => result.misconceptions))],
    }
  })
  const passed = !overtime && items.every((item) => item.passed)
  const awards = passed ? [...new Set(entry.items.flatMap((family) => family.tests.map((check) => check.capabilityId)))] : []
  return {
    answers,
    record: {
      id: row.id, assessmentId: entry.id, version: entry.version, kind: 'numeric',
      at: submittedAt.getTime(), passed, overtime, items, awards, demo: row.demo === true,
      ...(row.viva_digest ? { vivaDigest: row.viva_digest } : {}),
      digest: digest(JSON.stringify({ trialId: row.id, assessmentId: entry.id, version: entry.version, answers })),
    },
  }
}
