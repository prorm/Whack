import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { CONCEPTS, isConcept } from './concepts.ts'
import { lintLines } from './tone.ts'
import { checkPractice, cutsForConcept, toneAllows, type ViralManifest } from './viralCuts.ts'

const publicDir = new URL('../../../public', import.meta.url)
const manifestFile = new URL('../../../public/reels/manifest.json', import.meta.url)
const manifest: ViralManifest = JSON.parse(readFileSync(manifestFile, 'utf8'))

test('every viral cut maps to a real registry concept and its misconceptions, or to none', () => {
  assert.equal(new Set(manifest.reels.map((cut) => cut.id)).size, manifest.reels.length)
  for (const cut of manifest.reels) {
    if (cut.registryConcept === null) { assert.deepEqual(cut.registryMisconceptions, [], cut.id); continue }
    assert.ok(isConcept(cut.registryConcept), `${cut.id}: unknown concept ${cut.registryConcept}`)
    const known = CONCEPTS[cut.registryConcept].misconceptions.map((item) => item.id)
    for (const id of cut.registryMisconceptions) assert.ok(known.includes(id), `${cut.id}: ${id} is not a misconception of ${cut.registryConcept}`)
  }
})

test('viral cuts are sarcastic at most, pass the tone lint, and never show a real company', () => {
  for (const cut of manifest.reels) {
    assert.equal(cut.toneLevel, 1, cut.id)
    const lines = [cut.title, cut.transfer.question, ...cut.transfer.options, cut.transfer.explanation].map((text, i) => ({ where: `${cut.id}#${i}`, text }))
    assert.deepEqual(lintLines(lines, cut.toneLevel), [], cut.id)
    assert.ok(cut.transfer.options[cut.transfer.answerIndex], `${cut.id}: answer index out of range`)
  }
  assert.ok(/practice|awards nothing/i.test(manifest.note))
})

test('rendered cuts exist on disk, match their recorded size and stay under 4 MB', () => {
  for (const cut of manifest.reels) {
    if (!cut.src) { assert.equal(cut.bytes, null, cut.id); continue }
    const file = new URL(`.${cut.src}`, publicDir.href + '/')
    assert.ok(existsSync(file), `${cut.id}: ${cut.src} is missing`)
    assert.equal(statSync(file).size, cut.bytes, `${cut.id}: size differs from the manifest`)
    assert.ok(cut.bytes! < 4_000_000, `${cut.id}: ${cut.bytes} bytes is over 4 MB`)
  }
})

test('the feed offers cuts per concept in manifest order and only within the tone ceiling', () => {
  const refunds = cutsForConcept(manifest, 'payments.cumulative-refunds').map((cut) => cut.id)
  assert.deepEqual(refunds, ['pay-01-cumulative-refunds', 'pay-07-ai-pair-sabotage'])
  assert.deepEqual(cutsForConcept(manifest, 'payments.unknown'), [])
  assert.deepEqual(cutsForConcept(null, 'payments.cumulative-refunds'), [])
  const cut = manifest.reels[0]
  assert.equal(toneAllows(cut, 0), false)
  assert.equal(toneAllows(cut, 1), true)
})

test('the practice check is local and reports the correct option', () => {
  const cut = manifest.reels.find((item) => item.id === 'pay-03-capped-exponential-backoff')!
  assert.equal(checkPractice(cut, cut.transfer.answerIndex).correct, true)
  const wrong = checkPractice(cut, 1 - cut.transfer.answerIndex)
  assert.equal(wrong.correct, false)
  assert.equal(wrong.correctOption, '16 s')
})
