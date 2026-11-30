// Runs one CodeLab job in an isolated child process. The parent starts it with Node's permission model (no file
// writes, no child processes, no workers, read access to this file and the harness only), a small heap, string code
// generation disabled for the whole process, and a hard wall-clock kill. Code is compiled in a fresh vm context without
// `process`, `require` or `import`. This is defence in depth for local use, not a hardened multi-tenant sandbox: the
// production runner adds OS isolation (see docs/PLAN.md §5.3).
//
// Job: { reference, cases, code? }. The reference (from the private exam vault) runs first to produce each case's
// expected result; with `code`, the learner's code is then graded against those expectations. Without `code`, the
// expectations themselves are returned (used to show the learner the visible tests).
import vm from 'node:vm'
import { behaviourOf, runSuite } from '../app/src/os/codelab.ts'

let input = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => { input += chunk; if (input.length > 200_000) process.exit(3) })
process.stdin.on('end', () => {
  const { code, reference, cases } = JSON.parse(input)
  const load = (source) => {
    const context = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } })
    vm.runInContext(`"use strict";\n${source}\n;this.__handler = typeof handleWebhook === 'function' ? handleWebhook : null`, context, { timeout: 500 })
    return context.__handler
  }
  const expectations = cases.map((c) => behaviourOf(reference, c.events, load))
  if (code === undefined) { process.stdout.write(JSON.stringify(expectations)); return }
  if (expectations.some((e) => e === null)) { process.stdout.write(JSON.stringify(null)); return }
  process.stdout.write(JSON.stringify(runSuite(code, cases.map((c, i) => ({ ...c, expect: expectations[i] })), load)))
})
