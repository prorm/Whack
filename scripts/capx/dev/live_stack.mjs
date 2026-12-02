// One command for the live hiring demo: Postgres, migrations, DEMO accounts, the CAPX pipeline server and the site, wired
// together through the loopback-only demo bridge. Any job post typed into "For employers" then runs through the real
// pipeline in front of you (AI curriculum, resource discovery, review gates, publish).
//
//   CAPX_ENV_FILE=D:/path/live.env npm run demo:live --prefix app            # live AI and live sources, as the env file says
//   CAPX_ENV_FILE=D:/path/live.env npm run demo:live --prefix app -- --fixture   # labelled fixture output, $0
//   CAPX_ENV_FILE=D:/keys/capx.env CAPX_ENV_OVERLAY=D:/path/local.env npm run demo:live --prefix app   # keys + local infra
//
// The env file is yours and stays outside the repo. It needs DATABASE_URL (matching CAPX_POSTGRES_PORT and
// CAPX_POSTGRES_PASSWORD), SESSION_SECRET, CAPX_DEMO_MODE=1, CAPX_DEMO_PASSWORD, APP_ORIGIN=http://127.0.0.1:<pipeline port>,
// and for live runs the AI and source keys (see .env.example). Nothing here prints a secret.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseEnv } from 'node:util'

const root = resolve(import.meta.dirname, '../../..')
const envFile = process.env.CAPX_ENV_FILE
if (!envFile || !existsSync(envFile)) {
  console.error('Set CAPX_ENV_FILE to your live env file (outside the repo). See the header of scripts/capx/dev/live_stack.mjs.')
  process.exit(1)
}
// Optional overlay: local infrastructure settings (database, ports, storage, DEMO accounts) layered over a base env file that
// holds the AI and source keys, so the keys never need copying into a second file.
const overlayFile = process.env.CAPX_ENV_OVERLAY
if (overlayFile && !existsSync(overlayFile)) { console.error(`CAPX_ENV_OVERLAY points to a missing file: ${overlayFile}`); process.exit(1) }
const overlay = overlayFile ? parseEnv(readFileSync(overlayFile, 'utf8')) : {}
const env = { ...parseEnv(readFileSync(envFile, 'utf8')), ...overlay }
const fixture = process.argv.includes('--fixture')
const pipelinePort = Number(new URL(env.APP_ORIGIN ?? 'http://127.0.0.1:4189').port || 4189)
const sitePort = Number(process.env.SITE_PORT ?? 4173)
for (const key of ['DATABASE_URL', 'SESSION_SECRET', 'CAPX_DEMO_PASSWORD', 'CAPX_POSTGRES_PASSWORD']) {
  if (!env[key]) { console.error(`${envFile} is missing ${key}.`); process.exit(1) }
}
if (env.CAPX_DEMO_MODE !== '1') { console.error(`${envFile} needs CAPX_DEMO_MODE=1 for the DEMO accounts the bridge signs in as.`); process.exit(1) }

const run = (label, cmd, args, extra = {}) => {
  console.log(`▶ ${label}`)
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ...extra } })
  if (r.status !== 0) { console.error(`✗ ${label} failed.`); process.exit(r.status ?? 1) }
}
const pipelineEnv = { CAPX_ENV_FILE: envFile, ...overlay, ...(fixture ? { CAPX_AI_MODE: 'fixture', CAPX_SOURCES_LIVE: '0', CAPX_FIXTURE_MODE: '1' } : {}) }

run('Postgres (docker compose, project capx-live)', 'docker', ['compose', '-p', 'capx-live', '--env-file', envFile, ...(overlayFile ? ['--env-file', overlayFile] : []), 'up', '-d', '--wait', 'postgres'])
run('Migrate', 'node', ['scripts/capx/platform/cli.mjs', 'migrate'], pipelineEnv)
run('Seed the DEMO accounts', 'node', ['scripts/capx/platform/cli.mjs', 'seed'], pipelineEnv)

const children = []
const start = (label, extra) => {
  const child = spawn('node', ['scripts/capable_server.mjs', '--host', '127.0.0.1', '--port', String(extra.port)], {
    cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: Object.fromEntries(Object.entries({ ...process.env, ...extra.env }).filter(([k]) => !(extra.unset ?? []).includes(k))),
  })
  const tag = (line) => line && console.log(`[${label}] ${line}`)
  child.stdout.on('data', (d) => String(d).split('\n').forEach(tag))
  child.stderr.on('data', (d) => String(d).split('\n').filter((l) => !/ExperimentalWarning|--trace-warnings/.test(l)).forEach(tag))
  child.on('exit', (code) => { console.log(`[${label}] exited (${code})`); for (const c of children) c.kill(); process.exit(code ?? 0) })
  children.push(child)
}
start('pipeline', { port: pipelinePort, env: pipelineEnv })
// The site keeps its own proof API (no database) and reaches the pipeline only through the demo bridge.
start('site', { port: sitePort, unset: ['CAPX_ENV_FILE'], env: { DATABASE_URL: '', CAPX_TEST_DATABASE_URL: '', CAPX_DEMO_UPSTREAM: `http://127.0.0.1:${pipelinePort}`, CAPX_DEMO_PASSWORD: env.CAPX_DEMO_PASSWORD } })
console.log(`\nLive demo: http://localhost:${sitePort}/?demo  →  For employers → paste any job post.  Pipeline ${fixture ? '(FIXTURE, $0)' : '(live)'} on ${pipelinePort}. Ctrl+C stops both.\n`)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { for (const c of children) c.kill(); process.exit(0) })
