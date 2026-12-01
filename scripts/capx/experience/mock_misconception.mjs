// Mock producer for the future Live AI Workplace contract:
//   misconception_detected {learnerId, conceptId, misconceptionId, evidenceRef, sourceAttemptId}
// Fixture and demo databases only. The consumer is idempotent per sourceAttemptId, so re-running is safe.
//   node scripts/capx/experience/mock_misconception.mjs <learner email> <conceptId> [misconceptionId] [sourceAttemptId]
import { randomUUID } from 'node:crypto'
import { loadEnvironment } from '../platform/config.mjs'
import { openDatabase } from '../platform/db.mjs'
import { consumeMisconception } from './reels.mjs'

loadEnvironment()
const [email, conceptId, misconceptionId = null, sourceAttemptId = `mock:${randomUUID()}`] = process.argv.slice(2)
if (process.env.CAPX_DEMO_MODE !== '1' || process.env.NODE_ENV === 'production') throw new Error('The mock producer runs only against a demo or fixture database (CAPX_DEMO_MODE=1).')
if (!email || !conceptId) throw new Error('Usage: mock_misconception.mjs <learner email> <conceptId> [misconceptionId] [sourceAttemptId]')
const db = openDatabase(process.env.DATABASE_URL)
try {
  const { rows: [user] } = await db.query("SELECT id FROM capx_core.users WHERE email = $1 AND role = 'learner' AND demo", [email.toLowerCase()])
  if (!user) throw new Error('No demo learner has that email.')
  const result = await db.transaction((tx) => consumeMisconception(tx, { learnerId: user.id, conceptId, misconceptionId, evidenceRef: 'mock:live-ai-workplace', sourceAttemptId }, { producer: 'mock' }))
  console.log(JSON.stringify({ sourceAttemptId, ...result }))
} finally {
  await db.close()
}
