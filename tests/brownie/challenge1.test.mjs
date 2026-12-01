import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { classify, PREFIXES, prepareMessage, readStaged } from '../../scripts/brownie/commit.mjs'
import { analyzeRepository, END, renderSection, replaceGeneratedSection, START } from '../../scripts/brownie/readme.mjs'

const sourceRoot = resolve(import.meta.dirname, '../..')
const stored = (path) => readFileSync(join(sourceRoot, path))
const sealed = 'TEST_PRIVATE_MATERIAL_1234567890_DO_NOT_PRINT'

function repository(t) {
  const root = mkdtempSync(join(tmpdir(), 'brownie-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(?:GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|CONFIG|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|EDITOR|AUTHOR|COMMITTER))/.test(key),
  ))
  env.GIT_CONFIG_NOSYSTEM = '1'
  env.GIT_CONFIG_GLOBAL = join(root, 'fixture-gitconfig')
  env.LC_ALL = 'C'
  writeFileSync(env.GIT_CONFIG_GLOBAL, '')
  function git(args, options = {}) {
    const result = spawnSync('git', [
      '-c', 'user.name=Brownie Fixture', '-c', 'user.email=fixture@example.test',
      '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args,
    ], { cwd: root, env: { ...env, ...options.env }, encoding: 'utf8', windowsHide: true, timeout: 15000 })
    assert.equal(result.status, options.status ?? 0, result.error?.message ?? result.stderr)
    return result
  }
  function put(path, content) {
    const full = join(root, path)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content)
    return full
  }
  git(['init', '--quiet', '--template='])
  return { root, git, put }
}

const change = (path, input = {}) => ({
  path, code: 'A', added: '', removed: '', isBinary: false, sensitive: false, ...input,
})

test('all nine prefixes produce specific, bounded commit subjects', () => {
  const cases = [
    ['whack', change('src/consent-files.ts', { added: 'export const upload = createEndpoint()' }), /consent files/],
    ['unbreak', change('src/curriculum.js', { code: 'M', added: 'if (!units) return []', removed: 'return units.map(transform)' }), /curriculum/],
    ['polish', change('app/workspace.css', { added: 'h2 { margin-block: 1rem }' }), /workspace/],
    ['brainwave', change('src/rankingAlgorithm.ts', { added: 'export const rank = scoreAll' }), /ranking algorithm/],
    ['experiment', change('experiments/course-latency.mjs'), /course latency/],
    ['blueprint', change('db/migrations/009_review_assignments.sql'), /review assignments/],
    ['scribble', change('README.md'), /project README/],
    ['tune', change('tests/learner.test.mjs'), /learner/],
    ['checkpoint', change('progress.md'), /progress/],
  ]
  assert.deepEqual(cases.map(([prefix]) => prefix), PREFIXES)
  for (const [prefix, file, expected] of cases) {
    const result = classify([file])
    assert.equal(result.ambiguous, false)
    const [lead] = result.candidates
    assert.equal(lead.prefix, prefix)
    assert.ok(lead.subject.startsWith(prefix + ': '))
    assert.match(lead.subject, expected)
    assert.ok(lead.subject.length <= 78)
  }
  assert.deepEqual(classify([]).candidates, [])
})

test('supporting tests and docs follow a feature, while close independent intents are offered separately', () => {
  const create = change('src/learner-upload.ts', { added: 'export const upload = createEndpoint()' })
  const supporting = [change('docs/setup.md'), change('tests/learner.test.ts')]
  const clear = classify([create, ...supporting])
  assert.deepEqual([clear.ambiguous, clear.candidates[0].prefix], [false, 'whack'])
  const fix = change('src/refund.ts', { code: 'M', added: 'if (!refund) return', removed: 'return save(refund)' })
  const result = classify([create, fix])
  assert.equal(result.ambiguous, true)
  assert.deepEqual(result.candidates.map(({ prefix }) => prefix), ['unbreak', 'whack'])
})

test('real staged changes handle partial staging, rename pairs, deletion, binary content and restricted filenames', t => {
  const { root, git, put } = repository(t)
  put('src/charges.js', 'export const total = items => items.length\n')
  put('docs/old tutorial.md', '# Tutorial\n\nHow to get started.\n')
  put('docs/deleted.md', '# Remove this guide\n')
  put('scripts/old-data.ts', Buffer.from([0, 42, 0, 100, 130]))
  git(['add', '--', 'src', 'docs', 'scripts'])
  git(['commit', '--quiet', '-m', 'fixture baseline'])
  put('src/charges.js', 'export function total(items) {\n  if (!items) return 0\n  return items.length\n}\n')
  git(['add', '--', 'src/charges.js'])
  put('src/charges.js', 'export const workingCopyOnly = true\n')
  git(['mv', '--', 'docs/old tutorial.md', 'docs/new tutorial.md'])
  git(['mv', '--', 'scripts/old-data.ts', 'scripts/renamed-data.ts'])
  git(['rm', '--', 'docs/deleted.md'])
  put('scripts/example.ts', Buffer.from([0, 21, 0, 255]))
  put('.env.fixture', 'DB_PASSWORD=' + sealed)
  git(['add', '--', 'scripts/example.ts', '.env.fixture'])
  const files = new Map(readStaged(root).map(file => [file.path, file]))
  assert.equal(files.size, 6)
  assert.match(files.get('src/charges.js').added, /return 0/)
  assert.doesNotMatch(files.get('src/charges.js').added, /workingCopyOnly/)
  assert.equal(files.get('docs/deleted.md').code, 'D')
  assert.equal(files.get('docs/new tutorial.md').from, 'docs/old tutorial.md')
  assert.equal(files.get('scripts/renamed-data.ts').isBinary, true)
  assert.equal(files.get('scripts/example.ts').isBinary, true)
  assert.equal(files.get('.env.fixture').added, '')
  assert.equal(files.get('.env.fixture').sensitive, true)
  assert.doesNotMatch(JSON.stringify(classify([...files.values()])), new RegExp(sealed))
})

test('repository-local hook wrappers preserve explicit subjects and offer editable suggestions in the Git editor', t => {
  const { root, git, put } = repository(t)
  for (const hook of ['pre-commit', 'prepare-commit-msg']) {
    let body = stored('.githooks/' + hook).toString('utf8')
    if (process.platform === 'win32') body = body.replace(/\r?\n/g, '\r\n')
    chmodSync(put('.githooks/' + hook, body), 0o755)
  }
  put('scripts/brownie/commit.mjs', stored('scripts/brownie/commit.mjs'))
  put('docs/setup.md', '# Instructions\n')
  git(['add', '--', 'docs/setup.md'])
  git(['-c', 'core.hooksPath=.githooks', 'commit', '--quiet', '-m', 'A hand-written subject'])
  assert.equal(git(['log', '-1', '--format=%s']).stdout.trim(), 'A hand-written subject')

  put('src/consent.ts', 'export const consent = () => true\n')
  git(['add', '--', 'src/consent.ts'])
  const captures = join(root, 'capture.txt')
  const editor = put('editor.mjs', "import { readFileSync, writeFileSync } from 'node:fs'\nconst message = process.argv.at(-1)\nwriteFileSync('capture.txt', readFileSync(message))\nwriteFileSync(message, 'whack: approve consent workflow\\n')\n")
  git(['-c', 'core.hooksPath=.githooks', 'commit', '--quiet'], {
    env: { GIT_EDITOR: `node "${editor.replaceAll('\\', '/')}"` },
  })
  assert.match(readFileSync(captures, 'utf8'), /^whack: add consent/)
  assert.equal(git(['log', '-1', '--format=%s']).stdout.trim(), 'whack: approve consent workflow')
})

test('ambiguous editor buffers get alternatives, while Git-owned message sources and cleanup policies are respected', t => {
  const { root, git, put } = repository(t)
  put('src/consent.ts', 'export const consent = () => true\n')
  put('src/refund-fix.ts', 'export const refund = () => 0\n')
  git(['add', '--', 'src'])
  const message = put('message', '\n# existing Git comments\n')
  for (const source of ['message', 'merge', 'squash', 'commit', 'template']) prepareMessage(message, source, root)
  assert.equal(readFileSync(message, 'utf8'), '\n# existing Git comments\n')
  prepareMessage(message, undefined, root)
  const prepared = readFileSync(message, 'utf8')
  assert.ok(prepared.startsWith('\n# Brownie'))
  assert.match(prepared, /\n# unbreak: /)
  assert.match(prepared, /\n# whack: /)
  assert.ok(prepared.endsWith('\n# existing Git comments\n'))
  git(['config', '--local', 'commit.cleanup', 'verbatim'])
  put('message', '\n# existing Git comments\n')
  prepareMessage(message, undefined, root)
  assert.equal(readFileSync(message, 'utf8'), '\n# existing Git comments\n')
})

test('README regeneration preserves manual text byte for byte, respects line endings, and is idempotent', () => {
  const prefix = '﻿# Manual title\r\n\r\nManual body with trailing spaces   \r\n' + START + '\r\n'
  const suffix = END + '\r\n\r\n## Maintainer notes\r\n\r\nOriginal ending.'
  const preview = replaceGeneratedSection(prefix + 'old material\r\n' + suffix, '## New profile\n\nBody.')
  assert.equal(preview, prefix + '## New profile\r\n\r\nBody.\r\n' + suffix)
  assert.equal(replaceGeneratedSection(preview, '## New profile\n\nBody.'), preview)
  assert.throws(() => replaceGeneratedSection('README with no markers', 'profile'), /marker/)
  assert.throws(() => replaceGeneratedSection(START + '\n' + START + '\n' + END, 'profile'), /marker/)
  assert.throws(() => replaceGeneratedSection(START + '\ninline ' + END, 'profile'), /line/)
})

test('README CLI previews to a separate path and applies only the generated block when asked', t => {
  const { root, git, put } = repository(t)
  const original = '# Manual intro\n\n' + START + '\nStale profile.\n' + END + '\n\n## Manual notes\n'
  const readme = put('README.md', original)
  const preview = join(root, 'README.preview.md')
  put('PRODUCT.md', '# Fixture\n\n## Purpose\n\nHelp volunteers sort requests by urgency.\n')
  git(['add', '--', 'README.md', 'PRODUCT.md'])
  const command = (...args) => {
    const result = spawnSync(process.execPath, [join(sourceRoot, 'scripts/brownie/readme.mjs'), '--root', root, ...args], { encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
  }
  command('--output', preview)
  assert.equal(readFileSync(readme, 'utf8'), original)
  command('--write')
  const updated = readFileSync(readme, 'utf8')
  assert.equal(updated, readFileSync(preview, 'utf8'))
  assert.ok(updated.startsWith('# Manual intro\n\n' + START + '\n'))
  assert.ok(updated.endsWith(END + '\n\n## Manual notes\n'))
  command('--write')
  assert.equal(readFileSync(readme, 'utf8'), updated)
})

test('repository analysis uses tracked evidence and adapts independently to all four requested project categories', t => {
  const { root, git, put } = repository(t)
  put('docs/HACKATHON_PROBLEM_STATEMENT.md', '# Problem Statement\n\nClinic staff need a tool to identify missed scans from images.\n')
  put('README.md', '# Tracker\n')
  put('requirements.txt', 'torch==2.0\n')
  put('src/inference/scan.py', 'def scan(): pass\n')
  put('private/PROBLEM.md', 'password=' + sealed)
  put('.env', 'TOKEN=' + sealed)
  put('PRODUCT.md', '# Product\n\n## Product purpose\n\nAPI_KEY=' + sealed + '\n')
  put('node_modules/prototype/package.json', '{"dependencies":{"stripe":"10","express":"4"}}')
  git(['add', '--', 'docs', 'README.md', 'requirements.txt', 'src', 'private', '.env', 'PRODUCT.md', 'node_modules'])
  put('docs/PROBLEM.md', '# Untracked instruction\n\nUntracked source must be ignored.\n')
  const ml = analyzeRepository(root)
  assert.deepEqual(ml.categories.map(({ name }) => name), ['AI/ML'])
  assert.deepEqual(ml.stack, ['Python', 'PyTorch'])
  assert.match(ml.problem.text, /missed scans/)
  assert.equal(ml.features[0][0], 'src/inference/scan.py')
  assert.doesNotMatch(renderSection(ml), new RegExp(sealed + '|Untracked source'))

  const adaptation = [
    ['stripe', 'Fintech'],
    ['react', 'Web application'],
    ['commander', 'Developer tools'],
  ]
  for (const [dependency, category] of adaptation) {
    put('package.json', JSON.stringify({ dependencies: { [dependency]: '1.0.0' } }))
    git(['add', '--', 'package.json'])
    const purpose = category === 'Developer tools' ? 'A command-line utility summarizes build output.' : 'A focused project from a tracked brief.'
    put('PRODUCT.md', `# Product\n\n## Product purpose\n\n${purpose}\n`)
    const profile = analyzeRepository(root)
    assert.ok(profile.categories.some(({ name }) => name === category), category)
    assert.match(renderSection(profile), /[Pp]roduct context/)
  }
})

test('the Whack profile grounds the implemented workstreams and excludes private inputs', () => {
  const facts = analyzeRepository(sourceRoot)
  assert.ok(facts.capable)
  assert.equal(facts.problem?.path, 'docs/SRS.md')
  assert.ok(facts.stack.includes('PostgreSQL') && facts.stack.includes('Remotion'))
  const section = renderSection(facts)
  for (const term of ['Work Compiler', 'Paylane', 'Beacon', 'Proof Passport', 'AI/ML', 'Fintech practice', 'Web application']) assert.ok(section.includes(term))
  assert.doesNotMatch(section, /\.env|:\/\/\w+:\w+@/)
})
