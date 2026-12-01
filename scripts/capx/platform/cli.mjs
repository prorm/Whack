import { randomUUID } from 'node:crypto'
import { normalizeEmail, passwordHash, validEmail } from './auth.mjs'
import { loadEnvironment } from './config.mjs'
import { openDatabase, migrate } from './db.mjs'
import { createPlatform } from './index.mjs'
import { adminScopes, seedDemo } from './seed.mjs'

loadEnvironment()
const action = process.argv[2]
if (!['migrate', 'seed', 'create-user'].includes(action)) throw new Error('Choose migrate, seed or create-user.')
const url = process.env.DATABASE_URL
if (!url) throw new Error('Set DATABASE_URL before running this command.')
const db = openDatabase(url)
try {
  if (action === 'migrate') {
    const applied = await migrate(db)
    console.log(applied.length ? `Applied ${applied.join(', ')}` : 'Database migrations are up to date.')
  } else if (action === 'seed') {
    if (process.env.CAPX_DEMO_MODE !== '1' || process.env.NODE_ENV === 'production') throw new Error('Demo seeding requires local demo mode.')
    const target = new URL(url)
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)) throw new Error('Demo seeding requires a loopback database.')
    const users = await seedDemo(db, process.env.CAPX_DEMO_PASSWORD)
    const platform = await createPlatform({ db })
    await platform.intelligence?.seedDemo?.({ principal: { userId: users.admin, role: 'admin', orgIds: [], scopes: adminScopes, demo: true } })
    console.log(`Demo identities ready: ${Object.keys(users).join(', ')}.`)
  } else {
    const email = normalizeEmail(process.env.CAPX_ACCOUNT_EMAIL)
    const name = process.env.CAPX_ACCOUNT_NAME?.trim()
    const role = process.env.CAPX_ACCOUNT_ROLE ?? 'learner'
    if (!validEmail(email) || !name || name.length > 120 || !['learner', 'admin'].includes(role)) throw new Error('Set a valid email, name and learner or admin role.')
    const hash = await passwordHash(process.env.CAPX_ACCOUNT_PASSWORD)
    const record = await db.query(`INSERT INTO capx_core.users(id,email,display_name,password_hash,role,scopes)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (email) DO NOTHING`,
    [randomUUID(), email, name, hash, role, role === 'admin' ? adminScopes : []])
    if (!record.rowCount) throw new Error('The account already exists.')
    console.log('Account created.')
  }
} finally {
  await db.close()
}
