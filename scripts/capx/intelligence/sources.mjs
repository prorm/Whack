import { createHash } from 'node:crypto'
import { isIP } from 'node:net'
import { createSourceTransport } from './source-transport.mjs'

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const API_ROOTS = Object.freeze({ youtube: 'https://www.googleapis.com/youtube/v3/', dev: 'https://dev.to/api/',
  hashnode: 'https://gql-beta.hashnode.com/', freecodecamp: 'https://www.freecodecamp.org/news/rss/' })
const LIMITS = Object.freeze({ youtube: { search: 2, metadata: 30 }, dev: { read: 20 }, hashnode: { read: 15 }, freecodecamp: { read: 8 } })
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
const PLAYLIST_ID = /^[A-Za-z0-9_-]{12,80}$/
const SLUG = /^[a-z\d][a-z\d-]{0,39}$/
const LANGUAGE = /^[a-z]{2,3}(?:-[A-Za-z\d]{2,8})*$/
const STOP_WORDS = new Set(['the', 'for', 'and', 'with', 'how', 'when', 'that', 'your', 'from', 'into', 'using', 'use', 'an', 'of', 'to', 'is', 'by', 'in', 'on', 'a'])

export class SourceError extends Error {
  constructor(code, message, status = 503) {
    super(message)
    this.code = code
    this.status = status
  }
}

const digest = (value) => createHash('sha256').update(value).digest('hex')
const clean = (value, limit) => typeof value === 'string' ? value.replace(/[\r\n\t ]+/g, ' ').trim().slice(0, limit) : ''
const languageOf = (value) => LANGUAGE.test(value) && typeof value === 'string' ? value.toLowerCase() : 'und'
const minutesOf = (value) => Number.isFinite(value) && value > 0 && value <= 1_440 ? Math.ceil(value) : null
const tokens = (value) => [...new Set((value.toLowerCase().match(/[a-z\d][a-z\d.+#-]*/g) ?? [])
  .map((term) => term.replace(/^[.+-]+|[.+-]+$/g, '')).filter((term) => term.length >= 2 && !STOP_WORDS.has(term)))]

function safeHttps(value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.href.length > 1_000 ||
        !url.hostname.includes('.') || /(?:\.|^)(?:localhost|internal|local|test|invalid|example)$/.test(url.hostname) ||
        isIP(url.hostname.replace(/^\[|\]$/g, ''))) return null
    url.hash = ''
    return url.href
  } catch {
    return null
  }
}

function resource({ source, externalId, title, creatorName, creatorUrl, canonicalUrl, language, minutes, licence,
  date, tags, media }) {
  const link = safeHttps(canonicalUrl)
  const authorLink = safeHttps(creatorUrl)
  const name = clean(creatorName, 100)
  const heading = clean(title, 180)
  if (!externalId || !link || !name || !heading) return null
  const timestamp = typeof date === 'string' ? Date.parse(date) : NaN
  return { id: `${source}:${digest(String(externalId)).slice(0, 20)}`, source, externalId: String(externalId),
    lane: source === 'youtube' ? 'watch' : 'read', title: heading, creatorName: name, creatorUrl: authorLink,
    canonicalUrl: link, language: languageOf(language), minutes: minutesOf(minutes), licence: clean(licence, 80) || null,
    date: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null, status: 'unavailable', reviewStatus: 'pending',
    ...(media ? { media } : {}), tags: (Array.isArray(tags) ? tags : []).map((tag) => clean(tag, 60)).filter(Boolean).slice(0, 15),
    provenance: `${source}:official-metadata` }
}

function youtubeVideo(item) {
  const id = item?.id
  const snippet = item?.snippet
  if (!VIDEO_ID.test(id) || !snippet || typeof snippet.channelId !== 'string' || !/^UC[A-Za-z0-9_-]{20,30}$/.test(snippet.channelId) ||
      item.status?.embeddable !== true || item.status?.privacyStatus !== 'public' || item.contentDetails?.regionRestriction) return null
  const duration = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(item.contentDetails?.duration)
  const minutes = duration ? Number(duration[1] || 0) * 60 + Number(duration[2] || 0) + Number(duration[3] || 0) / 60 : null
  return resource({ source: 'youtube', externalId: id, title: snippet.title, creatorName: snippet.channelTitle,
    creatorUrl: `https://www.youtube.com/channel/${snippet.channelId}`, canonicalUrl: `https://www.youtube.com/watch?v=${id}`,
    language: snippet.defaultAudioLanguage || snippet.defaultLanguage, minutes, licence: item.status.license,
    date: snippet.publishedAt, tags: snippet.tags, media: { kind: 'youtube', videoId: id,
      url: `https://www.youtube-nocookie.com/embed/${id}` } })
}

function foremArticle(item) {
  if (!Number.isSafeInteger(item?.id) || item.id <= 0 || typeof item.user?.username !== 'string' || !SLUG.test(item.user.username)) return null
  return resource({ source: 'dev', externalId: item.id, title: item.title, creatorName: item.user?.name,
    creatorUrl: `https://dev.to/${item.user.username}`, canonicalUrl: safeHttps(item.canonical_url) ?? item.url,
    date: item.published_at ?? item.published_timestamp, language: item.language, minutes: item.reading_time_minutes,
    licence: item.licence ?? item.license, tags: typeof item.tag_list === 'string' ? item.tag_list.split(',') : item.tag_list })
}

function hashnodeArticle(item) {
  if (typeof item?.id !== 'string' || !/^[a-f0-9]{24}$/.test(item.id) || typeof item.author?.username !== 'string' ||
      !SLUG.test(item.author.username)) return null
  return resource({ source: 'hashnode', externalId: item.id, title: item.title, creatorName: item.author?.name,
    creatorUrl: `https://hashnode.com/@${item.author.username}`, canonicalUrl: safeHttps(item.canonicalUrl) ?? item.url,
    date: item.publishedAt, language: item.language, minutes: item.readTimeInMinutes, tags: item.tags?.map?.((tag) => tag.slug) })
}

const textEntities = { amp: '&', lt: '<', gt: '>', apos: "'", quot: '"' }
function xmlText(section, name) {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i').exec(section)
  return match?.[1].trim().replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')
    .replace(/&(?:#(\d+)|#x([a-f\d]+)|([a-z]+));/gi, (entity, decimal, hex, key) => {
      const number = decimal ? Number(decimal) : hex ? Number.parseInt(hex, 16) : NaN
      if (number > 0 && number <= 0x10ffff) return String.fromCodePoint(number)
      return textEntities[key] ?? entity
    }) ?? ''
}

function parseFreeCodeCamp(xml) {
  if (!/<rss(?:\s|>)/i.test(xml) || /<!\s*(DOCTYPE|ENTITY)/i.test(xml)) {
    throw new SourceError('SOURCE_FORMAT', 'The freeCodeCamp response was not a supported RSS feed.')
  }
  // Ignore article payloads. Only the known public feed and these named fields are read.
  const metadata = xml.replace(/<(?:description|content:encoded)(?:\s[^>]*)?>(?:<!\[CDATA\[[\s\S]*?\]\]>|[\s\S]*?)<\/(?:description|content:encoded)>/gi, '')
  const lang = xmlText(metadata.slice(0, metadata.search(/<item\b/i)), 'language')
  return Array.from(metadata.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi), ([, item]) => ({
    id: xmlText(item, 'guid') || xmlText(item, 'link'), title: xmlText(item, 'title'), canonicalUrl: xmlText(item, 'link'),
    creatorName: xmlText(item, 'dc:creator'), date: xmlText(item, 'pubDate'), language: lang,
    creatorUrl: xmlText(item, 'dc:creatorUrl'), minutes: Number(xmlText(item, 'readingTime')) || null,
  })).slice(0, 60)
}

async function readBounded(response, maxBytes) {
  const length = Number(response.headers.get('content-length'))
  if (length > maxBytes || !response.body) throw new SourceError('SOURCE_FORMAT', 'The source returned an unsupported response size.')
  let bytes = 0
  const chunks = []
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > maxBytes) throw new SourceError('SOURCE_FORMAT', 'The source returned an oversized response.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

const sourceTransport = createSourceTransport(Object.values(API_ROOTS))

export function createSourceScouts({ db, env = process.env, fetchImpl = sourceTransport, freeCodeCampAuthors = new Map(), now = Date.now } = {}) {
  if (env.CAPX_SOURCES_LIVE && !['0', '1'].includes(env.CAPX_SOURCES_LIVE)) throw new Error('Set CAPX_SOURCES_LIVE to 0 or 1.')
  const lives = env.CAPX_SOURCES_LIVE === '1' && env.CAPX_AI_MODE !== 'fixture' && env.CAPX_FIXTURE_MODE !== '1'
  const youtubeKey = env.CAPX_YOUTUBE_API_KEY || env.YOUTUBE_API_KEY
  const playlists = [...new Set(String(env.CAPX_YOUTUBE_PLAYLIST_IDS || '').split(',').map((value) => value.trim()))]
    .filter((value) => PLAYLIST_ID.test(value)).slice(0, 3)
  // Daily caps default to the conservative LIMITS; an operator may raise the YouTube search cap (100 API units each, 10,000/day).
  const raised = Math.min(80, Math.max(0, Math.floor(Number(env.CAPX_YOUTUBE_SEARCHES_PER_DAY) || 0)))
  const limits = { ...LIMITS, youtube: { ...LIMITS.youtube, search: Math.max(LIMITS.youtube.search, raised) } }
  const last = new Map()
  const cooldowns = new Map()
  const cache = new Map()
  const quotas = new Map()
  const pending = new Map()
  const localLimit = 128
  const gate = (source) => {
    if (!lives) return 'network_disabled'
    if (source === 'youtube' && !youtubeKey) return 'configuration_missing'
    return null
  }

  async function reserve(source, bucket, units = 1) {
    const limit = limits[source][bucket]
    const date = new Date(now()).toISOString().slice(0, 10)
    if (db) {
      const result = await db.query(`INSERT INTO capx_intel.scout_quota (source, quota_key, quota_day, used)
        VALUES ($1, $2, $3::date, $4) ON CONFLICT (source, quota_key, quota_day) DO UPDATE SET
        used = capx_intel.scout_quota.used + excluded.used WHERE capx_intel.scout_quota.used + excluded.used <= $5 RETURNING used`,
      [source, bucket, date, units, limit])
      if (!result.rows.length) throw new SourceError('SOURCE_QUOTA', 'The source reached its daily request budget.', 429)
      return
    }
    const key = `${source}:${bucket}:${date}`
    const spent = (quotas.get(key) ?? 0) + units
    if (spent > limit) throw new SourceError('SOURCE_QUOTA', 'The source reached its daily request budget.', 429)
    for (const oldKey of quotas.keys()) if (!oldKey.endsWith(date)) quotas.delete(oldKey)
    quotas.set(key, spent)
  }

  async function cachedEntries(id) {
    if (!db) return cache.get(id)
    const result = await db.query(`SELECT entries, etag, last_modified, extract(epoch from fresh_until) * 1000 AS fresh_ms,
      extract(epoch from expires_at) * 1000 AS expires_ms FROM capx_intel.scout_cache WHERE cache_id = $1`, [id])
    const row = result.rows[0]
    return row && { entries: row.entries, etag: row.etag, lastModified: row.last_modified,
      freshUntil: Number(row.fresh_ms), expiresAt: Number(row.expires_ms) }
  }

  async function saveEntries(id, source, entries, headers, previous) {
    const stored = { entries, etag: headers.get('etag') ?? previous?.etag ?? null,
      lastModified: headers.get('last-modified') ?? previous?.lastModified ?? null,
      freshUntil: now() + HOUR_MS, expiresAt: now() + DAY_MS }
    if (!db) {
      if (cache.size >= localLimit) cache.delete(cache.keys().next().value)
      cache.set(id, stored)
      return
    }
    await db.query('DELETE FROM capx_intel.scout_cache WHERE expires_at <= now()')
    await db.query(`INSERT INTO capx_intel.scout_cache (cache_id, source, entries, etag, last_modified, fresh_until, expires_at)
      VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7) ON CONFLICT (cache_id) DO UPDATE SET entries = excluded.entries,
      etag = excluded.etag, last_modified = excluded.last_modified, fresh_until = excluded.fresh_until, expires_at = excluded.expires_at`,
    [id, source, JSON.stringify(entries), stored.etag, stored.lastModified, new Date(stored.freshUntil), new Date(stored.expiresAt)])
  }

  async function liveCall(source, bucket, path, { params = {}, body, headers = {}, parse, signal, maxBytes = 512_000 }) {
    const reason = gate(source)
    if (reason) throw new SourceError(reason.toUpperCase(), reason === 'configuration_missing'
      ? 'The YouTube API key is missing.' : 'Live source discovery is disabled.')
    const url = new URL(path, API_ROOTS[source])
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
    const id = digest(JSON.stringify([source, path, params, body ?? null]))
    const previous = await cachedEntries(id)
    if (previous && previous.freshUntil > now()) return previous.entries
    if (pending.has(id)) return pending.get(id)
    const launch = async () => {
      if ((cooldowns.get(source) ?? 0) > now()) throw new SourceError('SOURCE_COOLDOWN', 'The source requested a retry delay.', 429)
      await reserve(source, bucket)
      if (source === 'youtube') url.searchParams.set('key', youtubeKey)
      const keep = previous && previous.expiresAt > now()
      const requestHeaders = { ...headers }
      if (keep && !body && previous.etag) requestHeaders['If-None-Match'] = previous.etag
      if (keep && !body && previous.lastModified) requestHeaders['If-Modified-Since'] = previous.lastModified
      const timeout = AbortSignal.timeout(8_000)
      let response
      try {
        response = await fetchImpl(url, { method: body ? 'POST' : 'GET', body, headers: requestHeaders, redirect: 'error',
          signal: signal ? AbortSignal.any([timeout, signal]) : timeout })
      } catch {
        throw new SourceError('SOURCE_TRANSPORT', 'The source did not complete the request.')
      }
      if (response.status === 304 && keep) {
        await saveEntries(id, source, previous.entries, response.headers, previous)
        last.set(source, { status: 'ok', checkedAt: new Date(now()).toISOString() })
        return previous.entries
      }
      if (response.status === 429) {
        const retry = response.headers.get('retry-after')
        const ms = retry && /^\d+$/.test(retry) ? Number(retry) * 1_000 : Date.parse(retry) - now()
        cooldowns.set(source, now() + (Number.isFinite(ms) ? Math.max(1_000, Math.min(ms, HOUR_MS)) : 60_000))
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => {})
        throw new SourceError(response.status === 429 ? 'SOURCE_COOLDOWN' : 'SOURCE_HTTP', `The source returned HTTP ${response.status}.`,
          response.status === 429 ? 429 : 503)
      }
      let entries
      try {
        entries = parse(await readBounded(response, maxBytes))
      } catch (error) {
        if (error instanceof SourceError) throw error
        throw new SourceError('SOURCE_FORMAT', 'The source returned unreadable metadata.')
      }
      await saveEntries(id, source, entries, response.headers)
      last.set(source, { status: 'ok', checkedAt: new Date(now()).toISOString() })
      return entries
    }
    const operation = launch().catch((error) => {
      last.set(source, { status: 'unavailable', code: error.code ?? 'SOURCE_UNAVAILABLE', checkedAt: new Date(now()).toISOString() })
      throw error
    }).finally(() => pending.delete(id))
    pending.set(id, operation)
    return operation
  }

  const youtube = {
    normalize: youtubeVideo,
    async fetchDetails(ids, options = {}) {
      const selected = [...new Set(ids)].filter((id) => typeof id === 'string' && VIDEO_ID.test(id)).sort().slice(0, 25)
      if (!selected.length) return []
      return liveCall('youtube', 'metadata', 'videos', { signal: options.signal,
        params: { part: 'snippet,contentDetails,status', id: selected.join(','),
          fields: 'items(id,snippet(title,channelId,channelTitle,publishedAt,defaultAudioLanguage,defaultLanguage,tags),contentDetails(duration,regionRestriction),status(embeddable,privacyStatus,license))' },
        parse: (text) => JSON.parse(text).items.map(youtubeVideo).filter(Boolean) })
    },
    async search({ query, language }, options = {}) {
      const terms = tokens(query)
      for (const playlistId of playlists) {
        const ids = await liveCall('youtube', 'metadata', 'playlistItems', { signal: options.signal,
          params: { part: 'snippet,contentDetails', playlistId, maxResults: '50', fields: 'items(snippet(title),contentDetails(videoId))' },
          parse: (text) => JSON.parse(text).items.flatMap(({ snippet, contentDetails }) => VIDEO_ID.test(contentDetails?.videoId)
            ? [{ videoId: contentDetails.videoId, title: clean(snippet?.title, 180) }] : []) })
        const matching = ids.filter(({ title }) => tokens(title).some((term) => terms.includes(term)))
        const fromPlaylist = await youtube.fetchDetails(matching.slice(0, 10).map(({ videoId }) => videoId), options)
        if (fromPlaylist.length) return fromPlaylist
      }
      const ids = await liveCall('youtube', 'search', 'search', { signal: options.signal,
        params: { part: 'snippet', type: 'video', videoEmbeddable: 'true', safeSearch: 'strict', maxResults: '10',
          q: clean(query, 110), relevanceLanguage: languageOf(language), fields: 'items(id/videoId)' },
        parse: (text) => JSON.parse(text).items.flatMap(({ id }) => VIDEO_ID.test(id?.videoId) ? [id.videoId] : []) })
      return youtube.fetchDetails(ids, options)
    },
  }
  const dev = {
    normalize: foremArticle,
    search({ tag }, options = {}) {
      if (!SLUG.test(tag) || typeof tag !== 'string') throw new SourceError('SOURCE_QUERY', 'DEV search needs a valid tag.', 422)
      return liveCall('dev', 'read', 'articles', { signal: options.signal, params: { tag, per_page: '12', state: 'fresh' },
        headers: { accept: 'application/vnd.forem.api-v1+json' }, parse: (text) => JSON.parse(text).map(foremArticle).filter(Boolean) })
    },
    async fetchDetails(ids, options = {}) {
      const selected = [...new Set(ids.map(String))].filter((id) => /^[1-9]\d{0,14}$/.test(id)).slice(0, 5)
      const details = []
      for (const id of selected) {
        const result = await liveCall('dev', 'read', `articles/${id}`, { signal: options.signal, maxBytes: 256_000,
          headers: { accept: 'application/vnd.forem.api-v1+json' }, parse: (text) => [foremArticle(JSON.parse(text))].filter(Boolean) })
        details.push(...result)
      }
      return details
    },
  }
  const hashFields = 'id title url canonicalUrl publishedAt readTimeInMinutes author { name username }'
  const hashnode = {
    normalize: hashnodeArticle,
    search({ tag }, options = {}) {
      if (!SLUG.test(tag) || typeof tag !== 'string') throw new SourceError('SOURCE_QUERY', 'Hashnode search needs a valid tag.', 422)
      return liveCall('hashnode', 'read', '', { signal: options.signal, headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: `query Scout($slug: String!) { tag(slug: $slug) { posts(first: 10) { edges { node { ${hashFields} } } } } }`, variables: { slug: tag } }),
        parse: (text) => {
          const result = JSON.parse(text)
          if (result.errors?.length) throw new SourceError('SOURCE_GRAPHQL', 'Hashnode rejected the metadata query.')
          return (result.data?.tag?.posts?.edges ?? []).map(({ node }) => hashnodeArticle(node && { ...node, tags: [{ slug: tag }] })).filter(Boolean)
        } })
    },
    async fetchDetails(ids, options = {}) {
      const all = await hashnode.search({ tag: options.tag }, options)
      const selected = new Set(ids)
      return all.filter((entry) => selected.has(entry.externalId))
    },
  }
  const freecodecamp = {
    normalize(item) {
      return resource({ ...item, source: 'freecodecamp', externalId: item.id,
        creatorUrl: item.creatorUrl || freeCodeCampAuthors.get(item.creatorName) })
    },
    async search({ query }, options = {}) {
      const terms = tokens(query)
      const all = await freecodecamp.fetchDetails(null, options)
      return all.filter((entry) => tokens(entry.title).some((term) => terms.includes(term))).slice(0, 12)
    },
    async fetchDetails(ids, options = {}) {
      const all = await liveCall('freecodecamp', 'read', '', { signal: options.signal, maxBytes: 4_000_000,
        headers: { accept: 'application/rss+xml, application/xml, text/xml' },
        parse: (text) => parseFreeCodeCamp(text).map(freecodecamp.normalize).filter(Boolean) })
      return ids ? all.filter((entry) => ids.includes(entry.externalId)) : all
    },
  }

  const adapters = { youtube, dev, hashnode, freecodecamp }
  return {
    adapters,
    async health() {
      const day = new Date(now()).toISOString().slice(0, 10)
      const usage = db ? (await db.query('SELECT source, quota_key, used FROM capx_intel.scout_quota WHERE quota_day = $1::date', [day])).rows
        : [...quotas].flatMap(([key, used]) => {
          const [source, quota_key, date] = key.split(':')
          return date === day ? [{ source, quota_key, used }] : []
        })
      return Object.keys(adapters).map((id) => ({ id, source: id, status: gate(id) ?? last.get(id)?.status ?? 'not_checked',
        checkedAt: last.get(id)?.checkedAt ?? null, code: last.get(id)?.code ?? null,
        quotas: Object.entries(limits[id]).map(([key, limit]) => ({ key, limit,
          used: Number(usage.find((row) => row.source === id && row.quota_key === key)?.used ?? 0) })) }))
    },
    async scout(plan, options = {}) {
      return Promise.all(Object.entries(adapters).map(async ([source, adapter]) => {
        const [query] = plan[source] ?? []
        if (!query) return { source, status: 'no_query', entries: [] }
        try {
          return { source, status: 'ok', entries: await adapter.search(query, options) }
        } catch (error) {
          if (!(error instanceof SourceError)) throw error
          return { source, status: error.code.toLowerCase(), entries: [] }
        }
      }))
    },
  }
}

const TAGS = { 'node.js': 'node', nodejs: 'node', postgresql: 'postgresql', postgres: 'postgresql', 'c++': 'cpp',
  'c#': 'csharp', 'ci/cd': 'devops', ci: 'devops', webhooks: 'webdev', webhook: 'webdev', idempotency: 'webdev',
  refunds: 'webdev', pagination: 'api', 'rate-limiting': 'api', payments: 'webdev', 'rest-apis': 'api' }

export function planResourceQueries({ title, objectives = [], stack = [], language = 'en' }) {
  const topic = clean(title, 65)
  if (!topic) throw new SourceError('SOURCE_QUERY', 'A unit title is required for discovery.', 422)
  const technology = stack.map((entry) => clean(entry, 32)).filter((entry) => /^[\w.+#-]+(?:\s+v?[\d.]+)?$/.test(entry)).slice(0, 2)
  const concept = tokens(technology.concat(topic, ...objectives.slice(0, 2).map((entry) => clean(entry, 100))).join(' '))
  const tags = [...new Set([...concept.map((term) => TAGS[term] ?? term).filter((term) => SLUG.test(term)), 'webdev', 'programming', 'tutorial'])].slice(0, 3)
  const hints = ['worked example', 'common mistakes', 'reference tutorial']
  const queries = hints.map((hint, index) => ({ query: clean([topic, technology[index % Math.max(technology.length, 1)], hint].filter(Boolean).join(' '), 110),
    tag: tags[index], language: languageOf(language) }))
  return Object.fromEntries(Object.keys(API_ROOTS).map((source) => [source, queries.map((query) => ({ ...query }))]))
}

export function evaluateResources(entries, criteria) {
  const preferredLanguage = languageOf(criteria.language ?? 'en').split('-')[0]
  const topic = new Set(tokens([criteria.title, ...criteria.objectives ?? [], ...criteria.stack ?? []].filter(Boolean).join(' ')))
  const currentYear = new Date(criteria.now ?? Date.now()).getUTCFullYear()
  const requiredVersion = clean(criteria.toolVersion, 20)
  const vetted = new Set(criteria.trustedCreatorUrls ?? [])
  const optOuts = new Set(criteria.optOuts ?? [])
  const perLane = { watch: [], read: [] }
  const rejected = []
  const seen = new Set()
  for (const candidate of entries) {
    const evidence = tokens([candidate.title, ...candidate.tags ?? []].join(' '))
    const matches = evidence.filter((term) => topic.has(term))
    let reason
    if (!candidate.id || !safeHttps(candidate.canonicalUrl) || !safeHttps(candidate.creatorUrl) || !candidate.creatorName) reason = 'missing attribution'
    else if (optOuts.has(candidate.canonicalUrl) || optOuts.has(candidate.creatorUrl)) reason = 'source opt-out'
    else if (seen.has(candidate.canonicalUrl)) reason = 'duplicate source'
    else if (languageOf(candidate.language).split('-')[0] !== preferredLanguage || preferredLanguage === 'und') reason = 'language not verified for this unit'
    else if (!candidate.minutes || candidate.minutes > 30) reason = 'duration missing or longer than the review limit'
    else if (!Object.hasOwn(perLane, candidate.lane) || (candidate.lane === 'watch' && !VIDEO_ID.test(candidate.media?.videoId))) reason = 'media availability is unverified'
    else if (!matches.length) reason = 'metadata does not match the unit topic'
    else if (requiredVersion && !candidate.title.includes(requiredVersion)) reason = 'tool version does not appear in metadata'
    if (reason) {
      rejected.push({ resourceId: candidate.id, reason })
      continue
    }
    seen.add(candidate.canonicalUrl)
    const age = candidate.date ? Math.max(0, currentYear - new Date(candidate.date).getUTCFullYear()) : null
    const teachingSignal = /example|guide|tutorial|explain|walk.?through|beginner/i.test(candidate.title)
    const levelFit = criteria.level === 'foundations' ? /beginner|introduction|basics|first/i.test(candidate.title)
      : /production|advanced|internals|case study|design/i.test(candidate.title)
    const points = 20 + Math.min(matches.length, 4) * 10 + (age === null ? 0 : Math.max(0, 15 - age * 3)) +
      (teachingSignal ? 10 : 0) + (levelFit ? 5 : 0) + (vetted.has(candidate.creatorUrl) ? 5 : 0) + (candidate.minutes <= 20 ? 5 : 0)
    perLane[candidate.lane].push({ candidate, points, rationale: [`Metadata matches ${matches.join(', ')}.`,
      candidate.date ? `Source dated ${candidate.date.slice(0, 10)}.` : 'Source date unverified.',
      teachingSignal ? 'Title signals a worked explanation.' : 'Teaching approach requires reviewer confirmation.'] })
  }
  for (const lane of Object.keys(perLane)) perLane[lane] = perLane[lane]
    .sort((a, b) => b.points - a.points || a.candidate.id.localeCompare(b.candidate.id)).slice(0, 3)
  return { ...perLane, rejected }
}

// A course version is already authenticated and selected by the caller. Search terms come strictly from core registry metadata.
export async function discoverUnitResources({ db, scouts, course, unitId, capabilities, language = 'en', signal }) {
  const modules = Array.isArray(course?.modules) ? course.modules : []
  const module = modules.find(({ units }) => units.some(({ id }) => id === unitId))
  const unit = module?.units.find(({ id }) => id === unitId)
  if (!unit) throw new SourceError('UNIT_NOT_FOUND', 'Select a unit in this course version.', 404)
  const ids = new Set(unit.capabilityIds)
  const canonical = capabilities.filter(({ id }) => ids.has(id))
  if (!canonical.length) {
    throw new SourceError('SOURCE_QUERY', 'Discovery requires canonical capability metadata for the unit.', 422)
  }
  const scope = { title: canonical[0].title, objectives: canonical.slice(0, 2).map(({ description }) => description),
    level: module.level, language }
  const statuses = await scouts.scout(planResourceQueries(scope), { signal })
  return db.transaction(async (tx) => {
    const optOutRows = await tx.query('SELECT url FROM capx_intel.source_opt_outs')
    const evaluated = evaluateResources(statuses.flatMap(({ entries }) => entries), { ...scope, optOuts: optOutRows.rows.map(({ url }) => url) })
    const queued = []
    for (const { candidate, points, rationale } of [...evaluated.watch, ...evaluated.read]) {
      const document = { ...candidate, reviewStatus: 'pending' }
      await tx.query(`INSERT INTO capx_intel.resource_catalog (id, document, status) VALUES ($1, $2::jsonb, 'draft')
        ON CONFLICT (id) DO UPDATE SET document = excluded.document, updated_at = now()
        WHERE capx_intel.resource_catalog.status = 'draft' AND capx_intel.resource_catalog.document->>'provenance' LIKE '%:official-metadata'`,
      [candidate.id, JSON.stringify(document)])
      const row = await tx.query(`INSERT INTO capx_intel.resource_evaluations
        (course_id, course_version, unit_id, resource_id, points, rationale)
        SELECT $1, $2, $3, id, $5, $6::jsonb FROM capx_intel.resource_catalog WHERE id = $4 AND status IN ('draft', 'published')
        ON CONFLICT (course_id, course_version, unit_id, resource_id) DO UPDATE
        SET points = excluded.points, rationale = excluded.rationale, evaluated_at = now() RETURNING resource_id`,
      [course.id, course.version, unit.id, candidate.id, points, JSON.stringify(rationale)])
      if (row.rows.length) queued.push({ resourceId: candidate.id, lane: candidate.lane, points, rationale })
    }
    return { unitId, courseId: course.id, courseVersion: course.version, status: 'review_pending', queued,
      sources: statuses.map(({ source, status, entries }) => ({ source, status, metadataCount: entries.length })), rejected: evaluated.rejected }
  })
}
