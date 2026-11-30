// CodeLab exam engine: turns a vault exam family (data) into an unseen incident for one seed, and runs the
// foundry gates that every family must pass before it can be used for proof.
//
// The repository is public, so nothing secret lives here. A family's reference service, its bugs, hidden checks
// and log templates live in the private vault (VAULT_DIR, outside this repository). This engine is the loader and
// the generic machinery; `vault.example/` holds an obviously fake family so the pipeline can be tested in CI.
//
// Family format `capable.codelab-service/1` (JSON):
//   id, version, status ('draft' | 'machine_checked' | 'verified'), canary, title, company,
//   files[], bundleOrder[], reference{file: source}, briefing[],
//   pools{ name: [amount strings] }, visible[check], hidden[check], noise[line],
//   variants{ id: { title, ticket, symptom, bug{file, find, replace}, repro: check, log[line], rootCause[index], viva[term] } }
//   check = { name, capabilities[], events: [{ type, order, amount, same? }] }
//     order: a slot name ('o1', 'o2', ...) shared within the check; amount: '@pool' or a literal; same: index of an
//     earlier event in the check to re-deliver unchanged (a gateway retry).
//   log line placeholders: {t:N} time, {e:N.id|order|amount|paise} fields of the repro check's events.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const FAMILY_FORMAT = 'capable.codelab-service/1'
const STATUSES = new Set(['draft', 'machine_checked', 'verified'])
const EVENT_TYPES = new Set(['payment.captured', 'payment.failed', 'refund.requested'])

const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }
const hash32 = (text) => createHash('sha256').update(text).digest().readUInt32BE(0)
export const contentHash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

/** Structural checks. A family that fails any of these is never loaded. */
export function familyErrors(f) {
  const errors = []
  const need = (cond, message) => { if (!cond) errors.push(message) }
  need(f && typeof f === 'object', 'family must be an object')
  if (!f || typeof f !== 'object') return errors
  need(f.format === FAMILY_FORMAT, `format must be ${FAMILY_FORMAT}`)
  need(typeof f.id === 'string' && /^[a-z0-9-]{3,60}$/.test(f.id), 'id must be kebab-case')
  need(Number.isInteger(f.version) && f.version > 0, 'version must be a positive integer')
  need(STATUSES.has(f.status), 'status must be draft, machine_checked or verified')
  need(typeof f.canary === 'string' && f.canary.length >= 16, 'canary must be a unique string of 16+ characters')
  need(Array.isArray(f.files) && f.files.length >= 1 && f.files.every((n) => /^[a-z][a-z0-9-]*\.js$/.test(n)), 'files must be .js names')
  need(Array.isArray(f.bundleOrder) && f.bundleOrder.length === f.files?.length && f.bundleOrder.every((n) => f.files.includes(n)), 'bundleOrder must list every file once')
  need(f.reference && f.files?.every((n) => typeof f.reference[n] === 'string'), 'reference must have every file')
  const checks = [...(f.visible ?? []), ...(f.hidden ?? []), ...Object.values(f.variants ?? {}).map((v) => v?.repro)]
  need(Array.isArray(f.hidden) && f.hidden.length >= 3, 'at least three hidden checks')
  for (const c of checks) {
    need(c && typeof c.name === 'string' && Array.isArray(c.events) && c.events.length > 0, `check ${c?.name ?? '?'} needs events`)
    for (const [i, e] of (c?.events ?? []).entries()) {
      if (e.same !== undefined) { need(Number.isInteger(e.same) && e.same < i, `${c.name}: same must point to an earlier event`); continue }
      need(EVENT_TYPES.has(e.type), `${c.name}: unknown event type ${e.type}`)
      need(typeof e.order === 'string', `${c.name}: event needs an order slot`)
      need(typeof e.amount === 'string' && (!e.amount.startsWith('@') || Array.isArray(f.pools?.[e.amount.slice(1)])), `${c.name}: amount ${e.amount} is not a literal or a known pool`)
    }
  }
  for (const [id, v] of Object.entries(f.variants ?? {})) {
    need(f.files?.includes(v?.bug?.file), `variant ${id}: bug file must be one of the files`)
    const source = f.reference?.[v?.bug?.file] ?? ''
    need(typeof v?.bug?.find === 'string' && source.split(v.bug.find).length === 2, `variant ${id}: bug.find must occur exactly once in ${v?.bug?.file}`)
    need(Array.isArray(v?.log) && Array.isArray(v?.rootCause) && v.rootCause.every((n) => Number.isInteger(n) && n < v.log.length), `variant ${id}: rootCause must index log lines`)
    need(Array.isArray(v?.viva) && v.viva.length > 0, `variant ${id}: viva terms needed`)
  }
  need(Object.keys(f.variants ?? {}).length >= 1, 'at least one variant')
  return errors
}

/** Load every family in `${dir}/codelab`. Returns [] when no vault is configured. */
export function loadVault(dir) {
  if (!dir || !existsSync(join(dir, 'codelab'))) return []
  return readdirSync(join(dir, 'codelab')).filter((n) => n.endsWith('.json')).sort().map((name) => {
    const family = JSON.parse(readFileSync(join(dir, 'codelab', name), 'utf8'))
    const errors = familyErrors(family)
    if (errors.length) throw new Error(`Vault family ${name} is invalid: ${errors.join('; ')}`)
    return Object.freeze({ ...family, hash: contentHash(family) })
  })
}

/** Families that may be used for proof: machine-checked or verified, never drafts, and never the public example unless asked (tests, local dev). */
export const provable = (families, { allowExample = false } = {}) => families.filter((f) => f.status !== 'draft' && (allowExample || !f.example))

export const bundle = (family, files) => family.bundleOrder.map((name) => `// ---- ${name}\n${files[name]}`).join('\n\n')
export function starter(family, variantId) {
  const bug = family.variants[variantId].bug
  return { ...family.reference, [bug.file]: family.reference[bug.file].replace(bug.find, bug.replace) }
}
export const changedFiles = (family, variantId, files) => family.files.filter((name) => files[name] !== starter(family, variantId)[name])
export function validFiles(family, files) {
  if (!files || typeof files !== 'object' || Array.isArray(files)) return false
  const keys = Object.keys(files)
  if (keys.length !== family.files.length || !family.files.every((n) => keys.includes(n))) return false
  const values = family.files.map((n) => files[n])
  return values.every((v) => typeof v === 'string' && v.length <= 6_000) && values.join('').length < 14_000
}

function instantiateCheck(check, r, family, counter) {
  const orders = {}
  const order = (slot) => orders[slot] ??= `ORD-${Math.floor(r() * 9000) + 1000}`
  const amount = (a) => a.startsWith('@') ? family.pools[a.slice(1)][Math.floor(r() * family.pools[a.slice(1)].length)] : a
  const events = []
  for (const e of check.events) {
    if (e.same !== undefined) { events.push({ ...events[e.same] }); continue }
    events.push({ id: `evt_${(counter.n++).toString(36)}`, type: e.type, orderId: order(e.order), amount: amount(e.amount) })
  }
  return { name: check.name, capabilities: check.capabilities ?? [], events }
}

const paise = (amount) => Math.round(Number(String(amount).replace(/,/g, '')) * 100)

/** One unseen incident for a seed: visible checks (incl. the repro), hidden checks, the production log and the root-cause lines. */
export function instantiate(family, variantId, seed) {
  const v = family.variants[variantId]
  if (!v) throw new Error(`Unknown variant ${variantId}`)
  const r = rng((seed ^ hash32(`${family.id}:${variantId}`)) >>> 0)
  const counter = { n: Math.floor(r() * 9000) + 1000 }
  const repro = instantiateCheck(v.repro, r, family, counter)
  const visible = [...family.visible.map((c) => instantiateCheck(c, r, family, counter)), repro].map((c) => ({ ...c, hidden: false, capabilities: [] }))
  const hidden = family.hidden.map((c) => ({ ...instantiateCheck(c, r, family, counter), hidden: true }))
  const t = (n) => `12:${String(4 + n).padStart(2, '0')}:${String((seed + n * 7) % 60).padStart(2, '0')}`
  const fill = (line) => line.replace(/\{t:(\d+)\}/g, (_, n) => t(Number(n)))
    .replace(/\{e:(\d+)\.(id|order|amount|paise)\}/g, (_, n, field) => {
      const e = repro.events[Number(n)]
      return field === 'order' ? e.orderId : field === 'paise' ? String(paise(e.amount)) : e[field]
    })
  const own = v.log.map(fill)
  const used = new Set(own.join(' ').match(/ORD-\d{4}/g) ?? [])
  const lr = rng((seed ^ 0x7a11) >>> 0)
  const freshOrder = () => { let o; do o = `ORD-${Math.floor(lr() * 9000) + 1000}`; while (used.has(o)); used.add(o); return o }
  const noise = family.noise.map((line, i) => `12:${String(3 + i).padStart(2, '0')}:${String(Math.floor(lr() * 60)).padStart(2, '0')} ${line.replace('{o}', freshOrder)}`)
  const log = [...own, ...noise].sort((a, b) => a.slice(0, 8).localeCompare(b.slice(0, 8)))
  return { variant: variantId, title: v.title, ticket: v.ticket, visible, hidden, log, rootCause: v.rootCause.map((i) => own[i]), order: repro.events[0].orderId, viva: v.viva }
}

/** Pick a variant for a seed, never the same as the learner's previous one when there is a choice. */
export function pickVariant(family, seed, previous) {
  const ids = Object.keys(family.variants)
  const pool = ids.length > 1 && previous ? ids.filter((id) => id !== previous) : ids
  return pool[seed % pool.length]
}

/** The learner's view of an incident: never the reference, hidden events or root cause. */
export const learnerIncident = (family, inst, expectations) => ({
  family: family.id, version: family.version, title: inst.title, ticket: inst.ticket, company: family.company,
  briefing: family.briefing, fileNames: family.files, bundleOrder: family.bundleOrder, files: starter(family, inst.variant), logs: inst.log,
  visible: inst.visible.map((c, i) => ({ name: c.name, hidden: false, events: c.events, expect: expectations[i], capabilities: [] })),
  hidden: inst.hidden.length,
})

/**
 * The foundry gates every family must pass before proof use (run by `npm run vault:check` and in tests):
 * reference runs; each starter fails its own repro and at least one hidden check; each starter passes the generic
 * visible checks; the reference is deterministic over repeated runs; fresh seeds keep all of this true.
 * `run(job)` executes a sandbox job: { code, reference, cases } → results, or { reference, cases } → expectations.
 */
export async function gateFamily(family, run, { seeds = [11, 2027, 90001], reruns = 20 } = {}) {
  const failures = []
  const reference = bundle(family, family.reference)
  for (const seed of seeds) {
    for (const variantId of Object.keys(family.variants)) {
      const inst = instantiate(family, variantId, seed)
      const cases = [...inst.visible, ...inst.hidden]
      const ref = await run({ code: reference, reference, cases })
      if (!Array.isArray(ref) || !ref.every((r) => r.pass)) failures.push(`${variantId}@${seed}: the reference does not pass its own checks`)
      const broken = await run({ code: bundle(family, starter(family, variantId)), reference, cases })
      if (!Array.isArray(broken)) { failures.push(`${variantId}@${seed}: starter did not finish`); continue }
      const byName = Object.fromEntries(broken.map((r) => [r.name, r.pass]))
      if (byName[family.variants[variantId].repro.name] !== false) failures.push(`${variantId}@${seed}: starter passes its own repro`)
      if (!inst.hidden.some((c) => byName[c.name] === false)) failures.push(`${variantId}@${seed}: starter passes every hidden check`)
      for (const c of family.visible) if (byName[c.name] !== true) failures.push(`${variantId}@${seed}: starter fails the generic check "${c.name}"`)
    }
  }
  const inst = instantiate(family, Object.keys(family.variants)[0], seeds[0])
  const first = JSON.stringify(await run({ reference, cases: [...inst.visible, ...inst.hidden] }))
  for (let i = 1; i < reruns; i++) {
    if (JSON.stringify(await run({ reference, cases: [...inst.visible, ...inst.hidden] })) !== first) { failures.push('reference is not deterministic over reruns'); break }
  }
  return failures
}
