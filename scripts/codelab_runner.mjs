// Starts one sandboxed CodeLab job (see codelab_sandbox.mjs) and returns its JSON result, or null if the job did not
// finish inside the limits (4 s wall clock, 64 MB heap, 200 kB of output).
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const SANDBOX = resolve(import.meta.dirname, 'codelab_sandbox.mjs')
const HARNESS = resolve(import.meta.dirname, '../app/src/os/codelab.ts')
export const SANDBOX_LIMITS = { timeMs: 4000, heapMb: 64, outputBytes: 200_000 }

export function runSandboxed(job) {
  return new Promise((done) => {
    const child = spawn(process.execPath, ['--permission', '--disallow-code-generation-from-strings', `--allow-fs-read=${SANDBOX}`, `--allow-fs-read=${HARNESS}`,
      `--max-old-space-size=${SANDBOX_LIMITS.heapMb}`, SANDBOX], {
      stdio: ['pipe', 'pipe', 'ignore'], timeout: SANDBOX_LIMITS.timeMs, windowsHide: true,
      env: process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {},
    })
    let out = ''
    child.stdout.on('data', (d) => { out += d; if (out.length > SANDBOX_LIMITS.outputBytes) child.kill() })
    child.on('error', () => done(null))
    child.on('close', () => { try { done(JSON.parse(out)) } catch { done(null) } })
    child.stdin.end(JSON.stringify(job))
  })
}
