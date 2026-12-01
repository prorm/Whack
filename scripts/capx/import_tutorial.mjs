import { open } from 'node:fs/promises'
import { loadEnvironment } from './platform/config.mjs'
import { openDatabase } from './platform/db.mjs'
import { importTutorial } from './intelligence/topic-clips.mjs'

loadEnvironment()
const [file, metadataPath] = process.argv.slice(2)
if (!file || !metadataPath || !process.env.DATABASE_URL || !process.env.CAPX_STORAGE_DIR) {
  throw new Error('Set DATABASE_URL and CAPX_STORAGE_DIR, then pass the authorized MP4 and its private JSON manifest.')
}
const source = await open(metadataPath)
let metadata
try {
  const file = await source.stat()
  if (!file.isFile() || file.size > 256_000) throw new Error('Use a local JSON manifest under 256 KB.')
  const buffer = Buffer.alloc(file.size)
  const { bytesRead } = await source.read(buffer, 0, buffer.length, 0)
  metadata = JSON.parse(buffer.toString('utf8', 0, bytesRead))
} finally {
  await source.close()
}
const db = openDatabase(process.env.DATABASE_URL)
try {
  console.log(JSON.stringify(await importTutorial({ db, storage: process.env.CAPX_STORAGE_DIR, file, metadata })))
} finally {
  await db.close()
}
