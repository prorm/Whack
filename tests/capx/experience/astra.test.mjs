import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, symlink, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { sampledCounter, cacheExpiry, errorRatio, errorBudgetMinutes, simulateLru, estimateQuantile, cartesianCardinality } from '../../../app/src/capx/motion/observability.ts'
import { buildBeaconMotions } from '../../../app/src/capx/motion/beacon-lessons.ts'
import { validateLesson } from '../../../app/src/capx/motion/spec.ts'
import { gradeBeaconPractice } from '../../../scripts/capx/experience/beacon-practice.mjs'
import { validateBeaconAssignment, validateBeaconTemplate } from '../../../scripts/capx/experience/beacon-assignment.mjs'
import { rankChapterWindows, validateTutorialChapters } from '../../../scripts/capx/intelligence/topic-clips.mjs'
import { publicSourceAddress, createSourceTransport } from '../../../scripts/capx/intelligence/source-transport.mjs'
import { importPrivateVideo, parseVideoRange, verifyPrivateVideo } from '../../../scripts/capx/platform/private-video.mjs'
import { trialDraftAnswers } from '../../../scripts/capx/platform/assessment.mjs'
import { SYNTHETIC } from '../../../scripts/capx/intelligence/ai/fixtures.mjs'
import { planCurriculum, STAGE_CONTRACTS } from '../../../scripts/capx/intelligence/ai/stages.mjs'
import { compileWorkProfile } from '../../../scripts/capx/intelligence/compiler.mjs'
import { buildCourse } from '../../../scripts/capx/intelligence/curriculum.mjs'
import { DEMO_ROLES } from '../../../scripts/capx/intelligence/demo-fixtures.mjs'
import { getCapabilities, getAssessmentCatalog } from '../../../scripts/capx/platform/registry.mjs'

test('private ranges handle start, suffix and clamping without accepting invalid or multiple ranges', () => {
  assert.deepEqual(parseVideoRange('bytes=5-9', 100), { start: 5, end: 9 })
  assert.deepEqual(parseVideoRange('bytes=-5', 100), { start: 95, end: 99 })
  assert.deepEqual(parseVideoRange('bytes=99-999', 100), { start: 99, end: 99 })
  for (const header of ['bytes=100-', 'bytes=10-9', 'bytes=-0', 'bytes=0-4,8-9', 'bytes=../1-', 'bytes=9007199254740999-']) {
    assert.equal(parseVideoRange(header, 100), null)
  }
})

test('private import is replayable, rejects linked storage and detects changes to actual MP4 bytes', async t => {
  try {
    execFileSync('ffmpeg', ['-version'], { windowsHide: true, stdio: 'ignore' })
    execFileSync('ffprobe', ['-version'], { windowsHide: true, stdio: 'ignore' })
  } catch {
    t.skip('Install FFmpeg and FFprobe for the private video integration check.')
    return
  }
  const directory = await mkdtemp(join(tmpdir(), 'capx-storage-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const storage = join(directory, 'private')
  const source = join(directory, 'source.mp4')
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=green:s=160x90:r=10',
    '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', source], { windowsHide: true, timeout: 12_000 })
  const asset = await importPrivateVideo(storage, source)
  assert.deepEqual(await importPrivateVideo(storage, source), asset)
  await verifyPrivateVideo(storage, asset)
  const alias = join(directory, 'alias')
  await symlink(storage, alias, 'junction')
  await assert.rejects(verifyPrivateVideo(alias, asset), { status: 410 })
  const saved = join(storage, 'tutorials', asset.digest + '.mp4')
  const changed = await readFile(saved)
  changed[changed.length - 1] ^= 1
  await writeFile(saved, changed)
  await assert.rejects(verifyPrivateVideo(storage, asset), { status: 410 })
})

test('public metadata transport rejects non-public DNS before making any connection', async () => {
  for (const address of ['127.0.0.1', '169.254.169.254', '10.10.10.10', '100.64.0.1', '::1', '::ffff:8.8.8.8', 'fc00::1', 'fe80::1', '2001:db8::1']) {
    assert.equal(publicSourceAddress(address), false, address)
  }
  assert.equal(publicSourceAddress('8.8.8.8'), true)
  assert.equal(publicSourceAddress('2606:4700:4700::1111'), true)
  let lookups = 0
  const transport = createSourceTransport(['https://dev.to/api/'], (_host, _options, callback) => {
    lookups++
    callback(null, [{ family: 4, address: '127.0.0.1' }])
  })
  const options = { method: 'GET', signal: AbortSignal.timeout(3000) }
  await assert.rejects(transport(new URL('https://dev.to/profile'), options), /Unsupported source endpoint/)
  assert.equal(lookups, 0)
  await assert.rejects(transport(new URL('https://dev.to/api/articles'), options), /non-public address/)
  assert.equal(lookups, 1)
})

test('chapter retrieval abstains on shared filler, rejects outside timestamps and ranks exact topical evidence first', () => {
  const cues = validateTutorialChapters([
    { title: 'Counter resets and rate', text: 'Counter resets after a restart increase over the sampled rate window.', startMs: 0, endMs: 60_000 },
    { title: 'Cache expiry and LRU', text: 'A cache expiry deadline comes from TTL.', startMs: 60_000, endMs: 120_000 },
  ], 120_000)
  assert.equal(rankChapterWindows([{ id: 'first', cues }], 'calculate a counter rate after a restart')[0].chapter.id, 'chapter-1')
  assert.equal(rankChapterWindows([{ id: 'first', cues }], 'verify the accessibility of keyboard shortcuts').length, 0)
  assert.throws(() => validateTutorialChapters([{ ...cues[0], endMs: 120_001 }], 120_000), /duration/)
})

test('observability formulas match hand calculations and reject invalid source data', () => {
  const samples = [{ time: 0, total: 90 }, { time: 10, total: 110 }, { time: 20, total: 5 }, { time: 30, total: 25 }]
  assert.deepEqual(sampledCounter(samples), { increase: 45, resets: 1, elapsed: 30, rate: 1.5 })
  assert.equal(sampledCounter(samples.filter(row => row.time !== 10)).rate, 25 / 30)
  assert.throws(() => sampledCounter([samples[1], samples[0]]), /strict time/)
  assert.equal(errorRatio(9, 720), 0.0125)
  assert.equal(errorRatio(0, 0), null)
  assert.throws(() => errorRatio(1, 0), /exceed/)
  assert.equal(cartesianCardinality([3, 4, 2]), 24)
  assert.ok(Math.abs(errorBudgetMinutes(0.99, 60 * 24) - 14.4) < 1e-10)
  assert.equal(estimateQuantile(0.75, [{ bound: 100, cumulative: 2 }, { bound: 200, cumulative: 4 }]), 150)
  assert.throws(() => estimateQuantile(0.9, [{ bound: 0, cumulative: 1 }]), /buckets/)
  assert.deepEqual(cacheExpiry(10, 30, 40), { expiresAt: 40, hit: false })
  const steps = [
    { kind: 'write', key: 'A', time: 0, ttl: 10 },
    { kind: 'write', key: 'B', time: 1, ttl: 10 },
    { kind: 'read', key: 'A', time: 2 },
    { kind: 'write', key: 'C', time: 3, ttl: 10 },
    { kind: 'read', key: 'A', time: 10 },
  ]
  const result = simulateLru(2, steps)
  assert.equal(result[3].evicted, 'B')
  assert.equal(result[4].hit, false)
  assert.ok(gradeBeaconPractice({ samples }, { increase: 45, logId: 'boot' }).correct)
  assert.ok(!gradeBeaconPractice({ samples }, { increase: 45, logId: 'probe' }).correct)
})

test('Beacon motion uses the same oracle and rejects a forged computed fact', () => {
  const capabilities = ['obs-prom-rate', 'obs-cache-ttl-lru']
  const results = buildBeaconMotions('obs-course', capabilities.map(id => ({ id, capabilityIds: [id], objectiveIds: [id + '-obj'] })))
  assert.equal(results.length, 3)
  for (const spec of results) assert.deepEqual(validateLesson(spec), { ok: true, errors: [] })
  const forged = structuredClone(results[0])
  forged.facts.sample.increase = 200
  assert.equal(validateLesson(forged).ok, false)
})

test('every Beacon fixture batch teaches the scoped edition and meets the existing A2.2 contract', () => {
  const capabilities = getCapabilities()
  const assessments = getAssessmentCatalog()
  const fixture = DEMO_ROLES.find(item => item.id === 'role-beacon-observability')
  const role = { ...fixture, ...compileWorkProfile(fixture, capabilities), version: 1 }
  const { course } = buildCourse({ role, capabilities, assessments })
  const plan = planCurriculum({ role, course, assessments })
  const strategy = SYNTHETIC['A2.1'](STAGE_CONTRACTS['A2.1'].buildInput({ role, course, assessments }))
  for (const batch of plan.batches) {
    const context = { role, batch, strategy }
    const input = STAGE_CONTRACTS['A2.2'].buildInput(context)
    const output = SYNTHETIC['A2.2'](input, context)
    assert.deepEqual(STAGE_CONTRACTS['A2.2'].validate(output, context), { ok: true, errors: [] })
    assert.doesNotMatch(JSON.stringify(output), /Paylane/)
  }
})

test('assignment and assessment draft payloads reject caller-defined fields and nonnumeric input', () => {
  const document = { observation: 'A valid observation', logEvidence: 'A supporting log event', handoff: 'A tentative diagnosis' }
  assert.deepEqual(validateBeaconAssignment(document), document)
  assert.throws(() => validateBeaconAssignment({ ...document, passed: true }), /each assignment/)
  const template = validateBeaconTemplate({ title: 'Measure a dashboard', rubric: ['Use consistent units'], fields: [
    { type: 'number', label: 'Error ratio' }, { type: 'checkbox', label: 'Scope recorded' },
    { type: 'select', label: 'Unit', options: ['percent', 'ratio'] }, { type: 'url', label: 'Read-only report' },
  ] })
  const response = { 'field-1': 0.05, 'field-2': true, 'field-3': 'ratio', 'field-4': 'https://example.org/report' }
  assert.deepEqual(validateBeaconAssignment(response, template), response)
  assert.throws(() => validateBeaconAssignment({ ...response, 'field-3': 'invented' }, template), /requested value/)
  assert.throws(() => validateBeaconAssignment({ ...response, 'field-4': 'javascript:alert(1)' }, template), /requested value/)
  const trial = { items: [{ id: 'item', asks: [{ id: 'count' }] }] }
  assert.deepEqual(trialDraftAnswers(trial, { item: { count: '3.' } }), { item: { count: '3.' } })
  assert.throws(() => trialDraftAnswers(trial, { item: { count: 'three' } }), /numeric/)
  assert.throws(() => trialDraftAnswers(trial, { unknown: { count: '3' } }), /unknown/)
})
