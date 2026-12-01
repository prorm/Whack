import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants, createWriteStream } from 'node:fs'
import { link, lstat, mkdir, open, realpath, unlink } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { ApiError, notFound } from './errors.mjs'

const maxBytes = 256 * 1024 * 1024
const maxDurationMs = 45 * 60_000
const maxExcerptMs = 4 * 60_000
const digestPattern = /^[a-f0-9]{64}$/
const run = promisify(execFile)
const unavailableVideo = () => new ApiError(410, 'VIDEO_UNAVAILABLE', 'This video is unavailable.')
const publicRoots = ['../../../app/dist', '../../../app/public', '../../../remotion/public'].map(path => resolve(import.meta.dirname, path))

async function storageRoot(configured, create) {
  if (!configured || !isAbsolute(configured)) throw new Error('Set CAPX_STORAGE_DIR to an absolute private directory.')
  const base = resolve(configured)
  const root = join(base, 'tutorials')
  if (publicRoots.some(directory => {
    const path = relative(directory, root)
    return !path || (!path.startsWith('..') && !isAbsolute(path))
  })) throw new Error('Keep original tutorials outside public asset directories.')
  if (create) await mkdir(root, { recursive: true, mode: 0o700 })
  for (const directory of [base, root]) {
    const info = await lstat(directory)
    if (!info.isDirectory() || info.isSymbolicLink() || relative(directory, await realpath(directory))) {
      throw new Error('Use a storage directory without symbolic links or junctions.')
    }
  }
  return root
}

async function inspect(handle) {
  const info = await handle.stat({ bigint: true })
  if (!info.isFile() || info.size < 16n || info.size > BigInt(maxBytes)) throw unavailableVideo()
  const signature = Buffer.alloc(12)
  const { bytesRead } = await handle.read(signature, 0, signature.length, 0)
  if (bytesRead !== signature.length || signature.toString('ascii', 4, 8) !== 'ftyp') throw unavailableVideo()
  const hash = createHash('sha256')
  for await (const chunk of readChunks(handle, 0, Number(info.size))) hash.update(chunk)
  const after = await handle.stat({ bigint: true })
  if (info.size !== after.size || info.mtimeNs !== after.mtimeNs || info.ctimeNs !== after.ctimeNs) throw unavailableVideo()
  return { digest: hash.digest('hex'), size: Number(info.size) }
}

async function* readChunks(handle, start, limit) {
  for (let position = start; position < limit;) {
    const buffer = Buffer.allocUnsafe(Math.min(256 * 1024, limit - position))
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, position)
    if (!bytesRead) throw unavailableVideo()
    position += bytesRead
    yield buffer.subarray(0, bytesRead)
  }
}

async function openRegular(path) {
  const entry = await lstat(path, { bigint: true })
  if (!entry.isFile() || entry.isSymbolicLink() || relative(path, await realpath(path))) throw unavailableVideo()
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const actual = await handle.stat({ bigint: true })
    if (entry.dev !== actual.dev || entry.ino !== actual.ino || !actual.isFile()) throw unavailableVideo()
    return handle
  } catch (error) {
    await handle.close()
    throw error
  }
}

export async function probePrivateVideo(path) {
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-protocol_whitelist', 'file', '-enable_drefs', '0', '-use_absolute_path', '0',
    '-f', 'mov', '-show_entries', 'format=duration:stream=codec_type,codec_name', '-of', 'json', path,
  ], { timeout: 12_000, maxBuffer: 32_768, windowsHide: true })
  const { format, streams } = JSON.parse(stdout)
  const durationMs = Math.floor(Number(format?.duration) * 1000)
  const video = streams?.filter(({ codec_type }) => codec_type === 'video') ?? []
  const audio = streams?.filter(({ codec_type }) => codec_type === 'audio') ?? []
  if (!Number.isSafeInteger(durationMs) || durationMs < 1_000 || durationMs > maxDurationMs ||
      video.length !== 1 || video[0].codec_name !== 'h264' || audio.length > 1 || audio.some(s => s.codec_name !== 'aac') ||
      streams.length !== video.length + audio.length) {
    throw new Error('Use an MP4 with H.264 video and optional AAC audio, between 1 second and 45 minutes.')
  }
  return { durationMs, codec: 'h264', audio: audio.length === 1 }
}

export async function importPrivateVideo(configured, sourceFile) {
  const root = await storageRoot(configured, true)
  const stage = join(root, '.import-' + randomUUID())
  const source = await openRegular(resolve(sourceFile))
  try {
    const { size } = await source.stat()
    if (size < 16 || size > maxBytes) throw new Error('Use a tutorial under 256 MiB.')
    await pipeline(Readable.from(readChunks(source, 0, size)), createWriteStream(stage, { flags: 'wx', mode: 0o600 }))
    const reader = await openRegular(stage)
    let file
    try {
      file = await inspect(reader)
    } finally {
      await reader.close()
    }
    const media = await probePrivateVideo(stage)
    const dest = join(root, file.digest + '.mp4')
    try {
      await link(stage, dest)
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const existing = await openRegular(dest)
      try {
        if ((await inspect(existing)).digest !== file.digest) throw unavailableVideo()
      } finally {
        await existing.close()
      }
    }
    return { ...file, ...media }
  } finally {
    await source.close()
    await unlink(stage).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}

export async function excerptPrivateVideo(configured, source, startMs, endMs) {
  if (!digestPattern.test(source.digest) || !Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) ||
      startMs < 0 || endMs - startMs < 1000 || endMs - startMs > maxExcerptMs || endMs > source.durationMs) throw unavailableVideo()
  const root = await storageRoot(configured, false)
  const original = join(root, source.digest + '.mp4')
  await verifyPrivateVideo(configured, source)
  const output = join(root, '.excerpt-' + randomUUID() + '.mp4')
  try {
    await run('ffmpeg', ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-enable_drefs', '0',
      '-use_absolute_path', '0', '-f', 'mov', '-ss', (startMs / 1000).toFixed(3), '-i', original,
      '-t', ((endMs - startMs) / 1000).toFixed(3), '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1',
      '-map_chapters', '-1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'fast', '-threads', '2',
      '-c:a', 'aac', '-movflags', '+faststart', '-fs', String(maxBytes), output],
    { timeout: 120_000, maxBuffer: 32_768, windowsHide: true })
    const clip = await importPrivateVideo(configured, output)
    if (Math.abs(clip.durationMs - (endMs - startMs)) > 250) throw unavailableVideo()
    return clip
  } finally {
    await unlink(output).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}

export async function verifyPrivateVideo(configured, asset) {
  if (!configured || !digestPattern.test(asset.digest)) throw unavailableVideo()
  let reader
  try {
    const root = await storageRoot(configured, false)
    reader = await openRegular(join(root, asset.digest + '.mp4'))
    const observed = await inspect(reader)
    if (observed.digest !== asset.digest || observed.size !== asset.size) throw unavailableVideo()
  } catch {
    throw unavailableVideo()
  } finally {
    await reader?.close()
  }
}

export function parseVideoRange(value, size) {
  const match = typeof value === 'string' && /^bytes=(\d{0,16})-(\d{0,16})$/.exec(value)
  if (!match || (!match[1] && !match[2])) return null
  const first = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const last = match[1] && match[2] ? Number(match[2]) : size - 1
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first >= size || last < first) return null
  return { start: first, end: Math.min(last, size - 1) }
}

export function privateVideoResponse(configured, asset) {
  return async (request, response) => {
    if (!configured || !digestPattern.test(asset.digest)) throw notFound()
    let handle
    try {
      const root = await storageRoot(configured, false)
      handle = await openRegular(join(root, asset.digest + '.mp4'))
      const file = await inspect(handle)
      if (file.digest !== asset.digest || file.size !== asset.size) throw unavailableVideo()
      const { size } = file
      const wanted = request.headers.range
      const range = wanted == null ? null : parseVideoRange(wanted, size)
      const headers = { 'Accept-Ranges': 'bytes', 'Content-Type': 'video/mp4', 'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' }
      if (wanted != null && !range) {
        response.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}`, 'Content-Length': 0 })
        response.end()
        return
      }
      const { start, end } = range ?? { start: 0, end: size - 1 }
      if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
      response.writeHead(range ? 206 : 200, { ...headers, 'Content-Length': end - start + 1 })
      if (request.method === 'HEAD') response.end()
      else await pipeline(Readable.from(readChunks(handle, start, end + 1)), response)
    } catch (error) {
      if (response.headersSent) {
        response.destroy()
        return
      }
      if (error instanceof ApiError) throw error
      throw unavailableVideo()
    } finally {
      await handle?.close()
    }
  }
}
