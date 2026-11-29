import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ARENA_VERSION, faultFor, supplyFor } from './arena.ts'
import { arenaWorkOrder, isWorkOrderLanguage, WORK_ORDER_LANGUAGES, type WorkOrderLanguage } from './arenaWorkOrder.ts'

const languages = Object.keys(WORK_ORDER_LANGUAGES) as WorkOrderLanguage[]

test('all simulation cases map to 12 distinct transcripts per language without exposing the fault', () => {
  const seedPeriod = Array.from({ length: 48 }, (_, index) => index + 1)
  assert.equal(new Set(seedPeriod.map((seed) => [supplyFor(seed), faultFor(seed)].join('/'))).size, 48)
  for (const lang of languages) {
    const orders = seedPeriod.map((seed) => arenaWorkOrder(seed, ARENA_VERSION, lang)!)
    assert.equal(new Set(orders.map(({ transcript }) => transcript)).size, 12)
    assert.equal(new Set(orders.map(({ key }) => key)).size, 12)
    for (const [index, order] of orders.entries()) {
      const seed = seedPeriod[index]!
      assert.match(order.transcript, new RegExp(String(supplyFor(seed))))
      assert.equal(order.key, arenaWorkOrder(seed + 48, ARENA_VERSION, lang)?.key)
    }
    assert.equal(arenaWorkOrder(0xffffffff, ARENA_VERSION, lang)?.voltage, supplyFor(0xffffffff))
  }
})

test('language selects the exact transcript and only its matching recording', () => {
  const file = 'a'.repeat(64) + '.mp3'
  const english = arenaWorkOrder(1, ARENA_VERSION, 'en', {})!
  const hindi = arenaWorkOrder(1, ARENA_VERSION, 'hi', {})!
  const kannada = arenaWorkOrder(1, ARENA_VERSION, 'kn', {})!
  const manifest = { [hindi.key]: { file, transcript: hindi.transcript } }
  assert.equal(arenaWorkOrder(1, ARENA_VERSION, 'hi', manifest)?.src, '/media/tradelab/' + file)
  assert.equal(arenaWorkOrder(1, ARENA_VERSION, 'en', manifest)?.src, null)
  assert.equal(arenaWorkOrder(1, ARENA_VERSION, 'kn', manifest)?.src, null)
  assert.equal(arenaWorkOrder(4, ARENA_VERSION, 'hi', manifest)?.src, null)
  assert.equal(new Set([english.transcript, hindi.transcript, kannada.transcript]).size, 3)
  assert.equal(isWorkOrderLanguage('hi'), true)
  assert.equal(isWorkOrderLanguage('other'), false)
})

test('a missing, stale or malformed entry leaves the exact text available instead', () => {
  const order = arenaWorkOrder(4, ARENA_VERSION, 'en', {})!
  const file = 'b'.repeat(64) + '.mp3'
  assert.equal(order.src, null)
  assert.equal(arenaWorkOrder(4, ARENA_VERSION, 'en', { [order.key]: { transcript: 'Other work order', file } })?.src, null)
  assert.equal(arenaWorkOrder(4, ARENA_VERSION, 'en', { [order.key]: { transcript: order.transcript, file: 'other.mp3' } })?.src, null)
  assert.match(order.transcript, /226 volts AC/)
  assert.equal(arenaWorkOrder(4, ARENA_VERSION + 1, 'en'), null)
  assert.equal(arenaWorkOrder(0, ARENA_VERSION, 'en'), null)
})

test('published recordings have a matching work order and a nonempty checked-in asset', () => {
  const manifest = JSON.parse(readFileSync(new URL('./arenaWorkOrderClips.json', import.meta.url), 'utf8')) as Record<string, { file: string; transcript: string }>
  const expected = new Map(languages.flatMap((lang) => Array.from({ length: 48 }, (_, index) => {
    const order = arenaWorkOrder(index + 1, ARENA_VERSION, lang)!
    return [order.key, order] as const
  })))
  for (const [key, clip] of Object.entries(manifest)) {
    const order = expected.get(key)
    assert.ok(order?.src, key)
    assert.equal(clip.transcript, order.transcript)
    assert.ok(readFileSync(new URL('../../public' + order.src, import.meta.url)).length > 0, key)
  }
})
