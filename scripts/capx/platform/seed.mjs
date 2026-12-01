import { randomUUID } from 'node:crypto'
import { passwordHash } from './auth.mjs'

export const adminScopes = ['platform:admin', 'intelligence:admin']

const demoUsers = [
  ['demo-ananya@capable.test', 'Ananya (DEMO)', 'learner', []],
  ['demo-employer@capable.test', 'Paylane employer (DEMO)', 'employer', []],
  ['demo-mentor@capable.test', 'Paylane mentor (DEMO)', 'mentor', ['review:assigned']],
  ['demo-admin@capable.test', 'CAPABLE administrator (DEMO)', 'admin', adminScopes],
]

export async function seedDemo(db, password) {
  const hashes = await Promise.all(demoUsers.map(() => passwordHash(password)))
  return db.transaction(async (tx) => {
    const users = {}
    for (const [index, [email, name, role, scopes]] of demoUsers.entries()) {
      await tx.query(`INSERT INTO capx_core.users (id, email, display_name, password_hash, role, scopes, demo)
        VALUES ($1, $2, $3, $4, $5, $6, true) ON CONFLICT (email) DO NOTHING`, [randomUUID(), email, name, hashes[index], role, scopes])
      const { rows: [user] } = await tx.query('SELECT id FROM capx_core.users WHERE email = $1 AND role = $2 AND demo AND disabled_at IS NULL', [email, role])
      if (!user) throw new Error(`Demo seed cannot reuse a conflicting ${role} account.`)
      users[role] = user.id
    }
    await tx.query(`UPDATE capx_core.users SET scopes = array_append(scopes, 'intelligence:admin'), role_version = role_version + 1
      WHERE id = $1 AND 'platform:admin' = ANY(scopes) AND NOT ('intelligence:admin' = ANY(scopes))`, [users.admin])
    for (const [id, name] of [['demo-paylane', 'Paylane'], ['demo-kiranacart', 'KiranaCart'], ['demo-metroledger', 'Metro Ledger'], ['demo-beacon', 'Beacon Cloud']]) {
      await tx.query('INSERT INTO capx_core.organizations (id, name, demo) VALUES ($1, $2, true) ON CONFLICT (id) DO NOTHING', [id, name])
      if (!(await tx.query('SELECT 1 FROM capx_core.organizations WHERE id = $1 AND demo', [id])).rowCount) throw new Error(`Demo seed cannot reuse organization ${id}.`)
    }
    await tx.query('INSERT INTO capx_core.memberships (user_id, org_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [users.employer, 'demo-paylane'])
    await tx.query('INSERT INTO capx_core.memberships (user_id, org_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [users.employer, 'demo-beacon'])
    await tx.query('INSERT INTO capx_core.mentor_assignments (mentor_id, learner_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [users.mentor, users.learner])
    await tx.query('INSERT INTO capx_core.mentor_role_assignments (mentor_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [users.mentor, 'role-paylane-backend'])
    await tx.query('INSERT INTO capx_core.mentor_role_assignments (mentor_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [users.mentor, 'role-beacon-observability'])
    return users
  })
}
