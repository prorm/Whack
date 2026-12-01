// Scripted rehearsal approvals for the closed-loop rehearsal database ONLY. Each decision is stored with
// actor_kind = 'rehearsal' and the learner UI labels it "scripted rehearsal approval, not a human review".
// Refuses any database whose name does not contain "rehearsal", so the owner's demo and release databases keep
// their reels pending for a real human decision.
//   node scripts/capx/experience/rehearsal_approve.mjs <lessonId>...
import { loadEnvironment } from '../platform/config.mjs'
import { migrate, openDatabase } from '../platform/db.mjs'
import { decideVariant, ensureGoldenCatalog } from './reels.mjs'

loadEnvironment()
const url = process.env.DATABASE_URL ?? ''
const target = new URL(url)
if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
  || !/^\/capx_reel_rehearsal(?:_[a-z0-9_]+)?$/u.test(target.pathname)
  || process.env.CAPX_DEMO_MODE !== '1' || process.env.CAPX_FIXTURE_MODE !== '1') {
  throw new Error('Use a local CAPX fixture database named capx_reel_rehearsal.')
}
const db = openDatabase(url)
try {
  await migrate(db)
  await ensureGoldenCatalog(db)
  const { rows: [admin] } = await db.query("SELECT id FROM capx_core.users WHERE role = 'admin' AND demo ORDER BY created_at LIMIT 1")
  if (!admin) throw new Error('Seed the rehearsal database first (capx:seed).')
  for (const lessonId of process.argv.slice(2)) {
    const { rows: [row] } = await db.query("SELECT artifact_hash FROM capx_core.reel_variants WHERE lesson_id = $1 AND status <> 'retired'", [lessonId])
    if (!row) { console.log(`${lessonId}: not catalogued`); continue }
    const result = await decideVariant(db, { artifactHash: row.artifact_hash, reviewerId: admin.id, decision: 'approved', actorKind: 'rehearsal',
      reason: 'Scripted closed-loop rehearsal approval. Not a human review; the owner reviews at H1/H3.' })
    console.log(`${lessonId}: ${result.status} (${result.actorKind})`)
  }
} finally {
  await db.close()
}
