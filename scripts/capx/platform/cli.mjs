import { loadEnvironment } from './config.mjs'
import { openDatabase, migrate } from './db.mjs'
import { seedDemo } from './seed.mjs'

loadEnvironment()
const action = process.argv[2]
if (!['migrate', 'seed'].includes(action)) throw new Error('Choose migrate or seed.')
const url = process.env.DATABASE_URL
if (!url) throw new Error('Set DATABASE_URL before running this command.')
const db = openDatabase(url)
try {
  if (action === 'migrate') {
    const applied = await migrate(db)
    console.log(applied.length ? `Applied ${applied.join(', ')}` : 'Database migrations are up to date.')
  } else {
    if (process.env.CAPX_DEMO_MODE !== '1' || process.env.NODE_ENV === 'production') throw new Error('Demo seeding requires local demo mode.')
    const users = await seedDemo(db, process.env.CAPX_DEMO_PASSWORD)
    console.log(`Demo identities ready: ${Object.keys(users).join(', ')}.`)
  }
} finally {
  await db.close()
}
