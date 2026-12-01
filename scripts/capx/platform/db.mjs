import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const { Pool } = createRequire(new URL('../../../app/package.json', import.meta.url))('pg')
const migrationRoot = resolve(import.meta.dirname, '../../../db/migrations')

export function openDatabase(connectionString) {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 3000, max: 8, options: '-c timezone=UTC' })
  pool.on('error', () => console.error('CAPABLE X idle database connection interrupted.'))
  const query = async (target, text, params) => {
    const result = await target.query(text, params)
    return { rows: result.rows ?? [], rowCount: result.rowCount ?? 0 }
  }
  return {
    query: (text, params = []) => query(pool, text, params),
    async transaction(use) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const result = await use({ query: (text, params = []) => query(client, text, params) })
        await client.query('COMMIT')
        return result
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {})
        throw error
      } finally {
        client.release()
      }
    },
    close: () => pool.end(),
  }
}

export async function migrate(db, { root = migrationRoot } = {}) {
  return db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(379102, 1)')
    await tx.query('CREATE SCHEMA IF NOT EXISTS capx_core')
    await tx.query(`CREATE TABLE IF NOT EXISTS capx_core.migrations (
      id text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`)
    const applied = new Map((await tx.query('SELECT id, checksum FROM capx_core.migrations')).rows.map((r) => [r.id, r.checksum]))
    const added = []
    for (const namespace of ['platform', 'intelligence']) {
      let files
      try {
        files = await readdir(resolve(root, namespace))
      } catch (error) {
        if (namespace === 'intelligence' && error.code === 'ENOENT') continue
        throw error
      }
      for (const name of files.filter((file) => file.endsWith('.sql')).sort()) {
        if (!/^\d+[_-][a-z0-9_-]+\.sql$/i.test(name)) throw new Error(`Invalid migration name ${namespace}/${name}`)
        const id = `${namespace}/${name}`
        const sql = await readFile(resolve(root, namespace, name), 'utf8')
        const checksum = createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex')
        if (applied.has(id)) {
          if (applied.get(id) !== checksum) throw new Error(`Migration checksum changed for ${id}`)
          continue
        }
        await tx.query(sql)
        await tx.query('INSERT INTO capx_core.migrations (id, checksum) VALUES ($1, $2)', [id, checksum])
        added.push(id)
      }
    }
    return added
  })
}
