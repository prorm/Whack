import test from 'node:test'
import assert from 'node:assert/strict'
import { createSourceScouts, discoverUnitResources, evaluateResources, planResourceQueries } from '../../../scripts/capx/intelligence/sources.mjs'

const plan = planResourceQueries({ title: 'Payment webhooks', objectives: ['Differentiate a captured and declined payment'], stack: ['Node.js 22'] })
const query = plan.youtube[0]
const videoId = 'a1b2C3d4e5F'
const video = {
  id: videoId, snippet: { title: 'Payment webhooks worked example', channelId: 'UC01234567890123456789', channelTitle: 'Example author',
    publishedAt: '2026-01-01T00:00:00Z', defaultAudioLanguage: 'en-US', tags: ['webhooks'] },
  contentDetails: { duration: 'PT5M22S' }, status: { embeddable: true, privacyStatus: 'public', license: 'youtube' },
}

test('planner makes three evidence-oriented query options and no provider calls run by default', async () => {
  let calls = 0
  const scouts = createSourceScouts({ env: {}, fetchImpl: async () => { calls++ } })
  assert.equal(Object.keys(plan).length, 4)
  assert.ok(Object.values(plan).every((queries) => queries.length === 3 && queries[0].query.includes('Node.js 22')))
  assert.ok((await scouts.scout(plan)).every((source) => source.status === 'network_disabled'))
  assert.equal(calls, 0)
})

test('YouTube allowlisted playlist is used first, batches IDs and discards unembeddable or private videos', async () => {
  const calls = []
  const scouts = createSourceScouts({ env: { CAPX_SOURCES_LIVE: '1', CAPX_YOUTUBE_API_KEY: 'fixture',
    CAPX_YOUTUBE_PLAYLIST_IDS: 'PL0123456789012' }, fetchImpl: async (url, options) => {
    calls.push(url.pathname)
    assert.equal(url.hostname, 'www.googleapis.com')
    assert.equal(options.redirect, 'error')
    if (url.pathname.endsWith('playlistItems')) return Response.json({ items: [
      { snippet: { title: 'Payment webhooks' }, contentDetails: { videoId } },
    ] })
    assert.equal(url.searchParams.get('id'), videoId)
    return Response.json({ items: [video, { ...video, id: 'a2b3C4d5e6F', status: { privacyStatus: 'private', embeddable: true } },
      { ...video, id: 'a3b4C5d6e7F', status: { privacyStatus: 'public', embeddable: false } }] })
  } })
  const [item, extra] = await scouts.adapters.youtube.search(query)
  assert.equal(extra, undefined)
  assert.equal(item.title, video.snippet.title)
  assert.equal(item.creatorName, 'Example author')
  assert.equal(item.minutes, 6)
  assert.equal(item.media.videoId, videoId)
  assert.equal(item.reviewStatus, 'pending')
  assert.equal(item.status, 'unavailable')
  await scouts.adapters.youtube.search(query)
  assert.deepEqual(calls, ['/youtube/v3/playlistItems', '/youtube/v3/videos'])
  assert.equal((await scouts.health())[0].quotas.find(({ key }) => key === 'search').used, 0)
})

test('YouTube search respects a separate daily quota and missing key has a usable status', async () => {
  const env = { CAPX_SOURCES_LIVE: '1' }
  const missing = createSourceScouts({ env })
  await assert.rejects(missing.adapters.youtube.search(query), { code: 'CONFIGURATION_MISSING' })
  const searched = createSourceScouts({ env: { ...env, CAPX_YOUTUBE_API_KEY: 'fixture' }, fetchImpl: async () => Response.json({ items: [] }) })
  await searched.adapters.youtube.search(query)
  await searched.adapters.youtube.search({ ...query, query: 'different query' })
  await assert.rejects(searched.adapters.youtube.search({ ...query, query: 'third query' }), { code: 'SOURCE_QUOTA' })
  assert.deepEqual((await searched.health())[0].quotas.find(({ key }) => key === 'search'), { key: 'search', limit: 2, used: 2 })
})

test('DEV metadata stays cached across 304, has no body and honors Retry-After', async () => {
  let time = Date.parse('2026-12-01T09:00:00Z')
  let requests = 0
  const scouts = createSourceScouts({ env: { CAPX_SOURCES_LIVE: '1' }, now: () => time, fetchImpl: async (url, options) => {
    assert.equal(url.hostname, 'dev.to')
    requests++
    if (requests === 2) {
      assert.equal(options.headers['If-None-Match'], '"resource-v1"')
      return new Response(null, { status: 304 })
    }
    if (requests === 3) return new Response('later', { status: 429, headers: { 'Retry-After': '300' } })
    return Response.json([{ id: 23, title: 'Payment webhook practice guide', canonical_url: 'https://dev.to/example-author/payment-webhook',
      published_at: '2026-04-01', language: 'en', reading_time_minutes: 7, tag_list: ['webhooks'],
      body_markdown: 'Entire body is deliberately discarded', user: { name: 'Example author', username: 'example-author' } }],
    { headers: { ETag: '"resource-v1"' } })
  } })
  const first = await scouts.adapters.dev.search({ tag: 'webhooks' })
  assert.equal(first[0].canonicalUrl, 'https://dev.to/example-author/payment-webhook')
  assert.equal(first[0].body_markdown, undefined)
  time += 4_000_000
  assert.deepEqual(await scouts.adapters.dev.search({ tag: 'webhooks' }), first)
  await assert.rejects(scouts.adapters.dev.search({ tag: 'other' }), { code: 'SOURCE_COOLDOWN' })
  await assert.rejects(scouts.adapters.dev.search({ tag: 'another' }), { code: 'SOURCE_COOLDOWN' })
  assert.equal(requests, 3)
  assert.equal(scouts.adapters.dev.normalize({ id: 1 }), null)
})

test('Hashnode uses tag variables and freeCodeCamp metadata does not reuse article payloads', async () => {
  const scouts = createSourceScouts({ env: { CAPX_SOURCES_LIVE: '1' }, fetchImpl: async (url, options) => {
    if (url.hostname === 'gql-beta.hashnode.com') {
      assert.equal(options.method, 'POST')
      assert.deepEqual(JSON.parse(options.body).variables, { slug: 'webhooks' })
      assert.doesNotMatch(JSON.parse(options.body).query, /tags\s*\{/)
      return Response.json({ data: { tag: { posts: { edges: [{ node: { id: 'a'.repeat(24), title: 'Payment webhooks',
        url: 'https://hashnode.com/post/guide', publishedAt: '2026-01-01', readTimeInMinutes: 5,
        author: { name: 'Example author', username: 'ledger-guide' }, tags: [{ slug: 'webhooks' }] } }] } } } })
    }
    assert.equal(url.href, 'https://www.freecodecamp.org/news/rss/')
    return new Response(`<?xml version="1.0"?><rss><channel><language>en</language><item><guid>item-one</guid>
      <title><![CDATA[Payment &amp; webhook guide]]></title><link>https://www.freecodecamp.org/news/guide/</link>
      <dc:creator>An Author</dc:creator><pubDate>01 Dec 2026 09:00:00 GMT</pubDate>
      <content:encoded><![CDATA[Article body <item>forged item</item>]]></content:encoded></item></channel></rss>`)
  } })
  const [article] = await scouts.adapters.hashnode.search({ tag: 'webhooks' })
  assert.equal(article.creatorUrl, 'https://hashnode.com/@ledger-guide')
  assert.equal(article.language, 'und')
  assert.deepEqual(article.tags, ['webhooks'])
  const result = await scouts.adapters.freecodecamp.search(query)
  assert.equal(result.length, 1)
  assert.equal(result[0].title, 'Payment & webhook guide')
  assert.equal(result[0].creatorUrl, null)
  assert.equal(result[0].minutes, null)
  assert.ok(!JSON.stringify(result).includes('Article body'))
})

test('discovery uses only canonical query text, filters opt-outs and drafts ranked records without placements', async () => {
  const testScouts = createSourceScouts({ env: {} })
  const candidate = testScouts.adapters.youtube.normalize(video)
  const outdated = { ...candidate, id: 'variant-old', date: '2010-01-01T00:00:00.000Z', canonicalUrl: 'https://www.youtube.com/watch?v=q2b3C4d5e6F' }
  const optOut = { ...candidate, id: 'variant-opted-out', canonicalUrl: 'https://www.youtube.com/watch?v=p2b3C4d5e6F' }
  const missing = { ...candidate, id: 'variant-missing', creatorUrl: null, canonicalUrl: 'https://www.youtube.com/watch?v=h2b3C4d5e6F' }
  const ranked = evaluateResources([outdated, candidate, optOut, missing], { title: 'Payment webhooks', optOuts: [optOut.canonicalUrl] })
  assert.deepEqual(ranked.watch.map(({ candidate }) => candidate.id), [candidate.id, outdated.id])
  assert.deepEqual(ranked.rejected.map(({ reason }) => reason), ['source opt-out', 'missing attribution'])

  const writes = []
  const db = { transaction: (operation) => operation({ async query(sql, args) {
    if (sql.includes('source_opt_outs')) return { rows: [{ url: optOut.canonicalUrl }] }
    writes.push({ sql, args })
    return { rows: [{ resource_id: candidate.id }] }
  } }) }
  const scouts = { async scout(queries) {
    assert.equal(JSON.stringify(queries).includes('Sensitive role text'), false)
    assert.ok(queries.youtube[0].query.includes('Payment webhooks'))
    return [{ source: 'youtube', status: 'ok', entries: [candidate, optOut] }]
  } }
  const result = await discoverUnitResources({ db, scouts, unitId: 'u1', course: { id: 'course1', version: 1,
    modules: [{ level: 'core', units: [{ id: 'u1', title: 'Sensitive role text', capabilityIds: ['http-apis'] }] }] },
  capabilities: [{ id: 'http-apis', title: 'Payment webhooks', description: 'Identify payment notification events.' }] })
  assert.equal(result.queued.length, 1)
  assert.equal(result.status, 'review_pending')
  assert.equal(JSON.parse(writes[0].args[1]).reviewStatus, 'pending')
  assert.ok(writes.every(({ sql }) => !sql.includes('resource_placements')))
})

test('PostgreSQL source cache and quota survive a restart and discoveries remain draft evaluations',
  { skip: !process.env.CAPX_INTEL_TEST_DATABASE_URL }, async (t) => {
    const { migratePreview } = await import('../../../scripts/capx/intelligence/preview/database.mjs')
    const { disposableDatabase } = await import('./database-fixture.mjs')
    const db = await disposableDatabase(t, process.env.CAPX_INTEL_TEST_DATABASE_URL)
    await migratePreview(db)
    await db.transaction(async (tx) => {
      await tx.query("INSERT INTO capx_intel.roles (id, org_id, company_name, demo, version) VALUES ('scout-fixture-role','fixture-org','Fixture',true,1)")
      await tx.query("INSERT INTO capx_intel.role_versions (role_id,version,title,status,source_hash,work_profile,compilation) VALUES ('scout-fixture-role',1,'Fixture','confirmed','hash','{}'::jsonb,'{}'::jsonb)")
      await tx.query("INSERT INTO capx_intel.courses (id, role_id, version) VALUES ('scout-fixture-course','scout-fixture-role',1)")
      await tx.query("INSERT INTO capx_intel.course_versions (course_id,version,role_id,role_version,status,document) VALUES ('scout-fixture-course',1,'scout-fixture-role',1,'draft','{}'::jsonb)")
    })
    const env = { CAPX_SOURCES_LIVE: '1', CAPX_YOUTUBE_API_KEY: 'fixture' }
    let requests = 0
    async function fetchImpl(url) {
      requests++
      if (url.pathname.endsWith('/search')) return Response.json({ items: [{ id: { videoId } }] })
      if (url.pathname.endsWith('/videos')) return Response.json({ items: [video] })
      return new Response('fixture source unavailable', { status: 503 })
    }
    const course = { id: 'scout-fixture-course', version: 1, modules: [{ level: 'core', units: [{ id: 'scout-unit', capabilityIds: ['http-apis'] }] }] }
    const request = { db, course, unitId: 'scout-unit', capabilities: [{ id: 'http-apis', title: 'Payment webhooks', description: 'HTTP events' }] }
    const first = createSourceScouts({ db, env, fetchImpl })
    const searched = await discoverUnitResources({ ...request, scouts: first })
    assert.equal(searched.queued.length, 1)
    const restarted = createSourceScouts({ db, env, fetchImpl })
    const youtube = (await restarted.health()).find(({ source }) => source === 'youtube')
    assert.equal(youtube.quotas.find(({ key }) => key === 'search').used, 1)
    assert.equal(youtube.quotas.find(({ key }) => key === 'metadata').used, 1)
    const before = requests
    await discoverUnitResources({ ...request, scouts: restarted })
    assert.equal(requests - before, 3, 'Only the three unsuccessful non-YouTube requests are retried')
    const result = await db.query(`SELECT r.status, r.document, e.points FROM capx_intel.resource_evaluations e
      JOIN capx_intel.resource_catalog r ON r.id = e.resource_id WHERE e.course_id = $1`, [course.id])
    assert.equal(result.rows.length, 1)
    assert.equal(result.rows[0].status, 'draft')
    assert.equal(result.rows[0].document.reviewStatus, 'pending')
    assert.ok(result.rows[0].points > 0)
    assert.equal((await db.query('SELECT 1 FROM capx_intel.resource_placements WHERE course_id = $1', [course.id])).rowCount, 0)
  })
