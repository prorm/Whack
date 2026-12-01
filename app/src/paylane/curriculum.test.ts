// The Paylane demo spine: the curriculum passes its own ten hard checks on the Work Compiler's real output, every clip
// and reading is credited and bounded, and the motion lessons it links exist. Run: npm run test:paylane
import test from 'node:test'
import assert from 'node:assert/strict'
import { CAPSTONE, MODULES, PAYLANE_CAPS, PAYLANE_COMPILED, VIDEOS, embedUrl, hardChecks, resourceSwarm } from './curriculum.ts'
import { LESSONS_PAY } from '../flux/learn/course2.ts'
import { CAP } from '../os/taxonomy.ts'

test('Paylane compiles to 4 tasks, 8 capabilities and 1 implied prerequisite (the film numbers)', () => {
  assert.equal(PAYLANE_COMPILED.tasks.length, 4)
  assert.equal(PAYLANE_COMPILED.matched.length, 8)
  assert.deepEqual(PAYLANE_COMPILED.implied, ['log-analysis'])
})

test('all ten hard checks pass, and a broken curriculum fails them', () => {
  const checks = hardChecks()
  assert.equal(checks.length, 10)
  for (const c of checks) assert.ok(c.ok, `${c.label}: ${c.detail}`)
  const broken = MODULES.map((m) => (m.n === 11 ? { ...m, caps: [], recall: m.recall.slice(0, 1) } : m))
  const failed = hardChecks(broken).filter((c) => !c.ok).map((c) => c.id)
  assert.ok(failed.includes('coverage') && failed.includes('recall'), failed.join(','))
})

test('every clip is a bounded, privacy-enhanced embed of a credited video', () => {
  for (const m of MODULES) for (const c of m.clips) {
    assert.ok(VIDEOS[c.videoId], c.videoId)
    assert.ok(c.end === undefined || c.end > c.start)
    assert.match(embedUrl(c), /^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]{11}\?start=\d+/)
  }
})

test('the swarm de-duplicates repeated readings and never scores above 100', () => {
  const swarm = resourceSwarm()
  assert.ok(swarm.every((s) => s.score >= 0 && s.score <= 100))
  const urls = swarm.filter((s) => s.duplicateOf === undefined).map((s) => s.r.url)
  assert.equal(new Set(urls).size, urls.length)
  assert.ok(swarm.some((s) => s.duplicateOf !== undefined))
})

test('linked motion lessons exist; capstone points at real modules; pending capabilities are flagged', () => {
  const ids = new Set(LESSONS_PAY.map((l) => l.id))
  for (const m of MODULES) for (const l of m.lessons) assert.ok(ids.has(l.id), l.id)
  for (const x of [...CAPSTONE.scenarios, ...CAPSTONE.invariants]) assert.ok(MODULES.some((m) => m.n === x.module))
  assert.deepEqual(PAYLANE_CAPS.filter((c) => CAP[c].proof.kind === 'pending').sort(), ['regression-testing', 'sql'])
})
