import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import pg from 'pg';

const base = new URL('../../../../db/migrations/intelligence/', import.meta.url);

export function openDatabase(connectionString) {
  if (!connectionString) throw new Error('Set CAPX_INTEL_PREVIEW_DATABASE_URL to a disposable PostgreSQL database.');
  const address = new URL(connectionString);
  if (!['postgres:', 'postgresql:'].includes(address.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(address.hostname)) {
    throw new Error('The preview may only use a loopback PostgreSQL database.');
  }
  const pool = new pg.Pool({ connectionString, max: 6 });
  return {
    query: (sql, args = []) => pool.query(sql, args),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({ query: (sql, args = []) => client.query(sql, args) });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export async function migratePreview(db) {
  return db.transaction(async tx => {
    await tx.query('SELECT pg_advisory_xact_lock(151012456)');
    await tx.query('CREATE SCHEMA IF NOT EXISTS capx_intel');
    await tx.query('CREATE TABLE IF NOT EXISTS capx_intel.preview_migrations (id text PRIMARY KEY,checksum text NOT NULL)');
    const files = (await readdir(base)).filter(name => /^\d+_[a-z_]+\.sql$/.test(name)).sort();
    const applied = [];
    for (const file of files) {
      const sql = await readFile(new URL(file, base), 'utf8');
      const checksum = createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
      const id = 'intelligence:' + file;
      const existing = (await tx.query('SELECT checksum FROM capx_intel.preview_migrations WHERE id=$1', [id])).rows[0];
      if (existing) {
        if (existing.checksum !== checksum) throw new Error('Migration checksum changed: ' + id);
        continue;
      }
      await tx.query(sql);
      await tx.query('INSERT INTO capx_intel.preview_migrations (id,checksum) VALUES ($1,$2)', [id, checksum]);
      applied.push(id);
    }
    return applied;
  });
}
