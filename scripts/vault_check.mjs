// Runs the foundry gates over every exam family in a vault: `node scripts/vault_check.mjs [dir]` (defaults to VAULT_DIR).
// Exit code 1 if any family fails a gate. Nothing here prints answers, only gate names.
import { resolve } from 'node:path'
import { gateFamily, loadVault } from './codelab_exams.mjs'
import { runSandboxed } from './codelab_runner.mjs'

const dir = process.argv[2] ?? process.env.VAULT_DIR
if (!dir) { console.error('Set VAULT_DIR or pass the vault folder.'); process.exit(2) }
const families = loadVault(resolve(dir))
if (!families.length) { console.error(`No exam families under ${resolve(dir)}/codelab.`); process.exit(2) }
let failed = false
for (const family of families) {
  const failures = await gateFamily(family, runSandboxed)
  console.log(`${failures.length ? 'FAIL' : 'PASS'} ${family.id} v${family.version} (${family.status}${family.example ? ', public example' : ''}) · ${Object.keys(family.variants).length} variants · ${family.hidden.length} hidden checks · hash ${family.hash.slice(0, 12)}`)
  for (const f of failures) console.log(`  - ${f}`)
  failed ||= failures.length > 0
}
process.exit(failed ? 1 : 0)
