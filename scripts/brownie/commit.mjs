import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const PREFIXES = Object.freeze([
  'whack', 'unbreak', 'polish', 'brainwave', 'experiment', 'blueprint', 'scribble', 'tune', 'checkpoint',
])

const gitDiff = ['--literal-pathspecs', 'diff', '--cached', '--no-color', '--no-ext-diff', '--no-textconv', '-M']
const textFile = /\.(?:[cm]?[jt]sx?|py|rs|go|java|sql|css|scss|html|md|toml|ya?ml|json|sh)$/i
const privatePath = /(^|\/)(?:\.env(?:[./]|$)|(?:private|secrets?|credentials?|tokens?|keys?)(?:[./_-]|$))|\.(?:pem|key|pfx|p12|sqlite|db)$|(?:github_pat_|gh[pousr]_|AIza|AKIA[0-9])/i
const testPath = /(^|\/)(?:tests?|__tests__|specs?)(\/|$)|\.(?:test|spec)\.[^.]+$/i
const docsPath = /(^|\/)docs\/|\.(?:md|mdx|rst|adoc)$/i
const changeTerms = {
  correction: /\b(?:fix(?:es|ed)?|regression|off[-_ ]by[-_ ]one|edge[-_ ]case)\b/i,
  guard: /\bif\s*\([^\n]*(?:!\w+|===\s*(?:null|undefined)|==\s*null|\.length\s*[<=>]|[<>=]\s*0)\b/,
  optimization: /\b(?:cache(?:d)?|memoiz\w*|latency|batch(?:ing)?|debounc\w*|throttl\w*|throughput|profil\w*|optim[iz]\w*|paralleliz\w*)\b/i,
  algorithm: /\b(?:algorithm|solver|heuristic|inference|classifier|ranking)\b/i,
}

function git(args, root, maxBuffer = 2 * 1024 * 1024) {
  const result = spawnSync('git', args, {
    cwd: root, encoding: 'utf8', maxBuffer, timeout: 1800, windowsHide: true,
  })
  return result.status === 0 ? result.stdout : null
}

function stagedPaths(value) {
  const fields = value.split('\0')
  const files = []
  for (let i = 0; i < fields.length - 1;) {
    const code = fields[i++].charAt(0)
    if (!/^[ACDMRTUXB]$/.test(code) || !fields[i]) break
    const from = fields[i++]
    const renamed = code === 'R' || code === 'C'
    const path = renamed ? fields[i++] : from
    if (path) files.push({ code, path, ...(renamed ? { from } : {}) })
  }
  return files
}

function binaryPaths(value) {
  const fields = value.split('\0')
  const binary = new Set()
  for (let i = 0; i < fields.length - 1;) {
    const match = /^([^\t]*)\t([^\t]*)\t([\s\S]*)$/.exec(fields[i++])
    if (!match) break
    let path = match[3]
    if (!path) {
      path = fields[i + 1]
      i += 2
    }
    if (match[1] === '-' && match[2] === '-') binary.add(path)
  }
  return binary
}

function changedLines(patch) {
  const added = [], removed = []
  let hunk = false
  for (const line of patch.split(/\r?\n/)) {
    if (line.startsWith('diff --git ')) hunk = false
    if (line.startsWith('@@ ')) hunk = true
    if (hunk && line.startsWith('+') && added.length < 60) added.push(line.slice(1, 181))
    if (hunk && line.startsWith('-') && removed.length < 60) removed.push(line.slice(1, 181))
  }
  return { added: added.join('\n'), removed: removed.join('\n') }
}

export function readStaged(root = process.cwd()) {
  const statuses = git([...gitDiff, '--name-status', '-z', '--'], root)
  if (statuses === null) throw new Error('Unable to read the staged Git index.')
  const files = stagedPaths(statuses)
  if (!files.length) return []
  const binary = binaryPaths(git([...gitDiff, '--numstat', '-z', '--'], root) ?? '')
  const started = Date.now()
  let inspected = 0
  return files.map(file => {
    const isBinary = binary.has(file.path)
    const sensitive = privatePath.test(file.path) || privatePath.test(file.from ?? '')
    const change = { ...file, isBinary, sensitive, added: '', removed: '' }
    if (isBinary || sensitive || !textFile.test(file.path) || inspected >= 16 || Date.now() - started > 1500) return change
    inspected++
    const paths = file.from ? [file.from, file.path] : [file.path]
    const patch = git([...gitDiff, '--unified=0', '--', ...paths], root, 128 * 1024)
    return patch === null ? change : { ...change, ...changedLines(patch) }
  })
}

function primaryIntent({ path, code, sensitive, isBinary, added, removed }) {
  const name = path.split('/').at(-1)
  const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_.]/g, ' ')
  if (sensitive) return { prefix: 'checkpoint', weight: 1, supporting: true }
  if (/^(?:progress|checkpoint|handoff|state)\.md$/i.test(name)) return { prefix: 'checkpoint', weight: 3, supporting: true }
  if (docsPath.test(path)) return { prefix: 'scribble', weight: 4, supporting: true }
  if (/(^|\/)(?:experiments?|benchmarks?|prototypes?)(?:[\/._-]|$)/i.test(path)) return { prefix: 'experiment', weight: 7 }
  if (testPath.test(path)) return { prefix: changeTerms.correction.test(added) ? 'unbreak' : 'tune', weight: 3, supporting: true }
  if (/(?:^|\/)(?:migrations?|schemas?|architecture)(?:[\/._-]|$)|^\.github\/workflows\/|^(?:Dockerfile|compose\.ya?ml)$|\b(?:schema|contract)\b/i.test(path)) {
    return { prefix: 'blueprint', weight: 7 }
  }
  if (/\.(?:css|scss|sass|less|svg)$/i.test(path) || (/\.[jt]sx$/i.test(path) && /\b(?:aria-[\w-]+|tabIndex|className)=/.test(added) && !/\b(?:function|const)\s/.test(added))) {
    return { prefix: 'polish', weight: 6 }
  }
  if (isBinary) return { prefix: 'checkpoint', weight: 1, supporting: true }
  if (changeTerms.correction.test(words) || (removed && (changeTerms.correction.test(added) || changeTerms.guard.test(added)))) return { prefix: 'unbreak', weight: 8 }
  if (changeTerms.algorithm.test(words) || (code === 'A' && changeTerms.algorithm.test(added))) return { prefix: 'brainwave', weight: 7 }
  if ((removed && changeTerms.optimization.test(added)) || /^\.(?:githooks|husky)\//.test(path) || /(?:^|[/.])(?:package-lock|eslint|prettier|oxlint|tsconfig)(?:[./_-]|$)/.test(path)) {
    return { prefix: 'tune', weight: 6 }
  }
  if (!added && !removed && code === 'M') return { prefix: 'checkpoint', weight: 2 }
  return { prefix: 'whack', weight: 6 }
}

const filler = new Set(['index', 'main', 'app', 'module', 'component', 'test', 'tests', 'spec', 'src', 'docs', 'assets', 'new', 'old'])

function subjectLabel(change) {
  if (change.sensitive) return 'restricted project files'
  const base = change.path.split('/').at(-1)
  if (/^readme\./i.test(base)) return 'project README'
  const parts = base.replace(/\.[^.]+$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').split(/[-_.\s]+/)
  const label = parts.filter(part => /^[a-z]{2,22}$/i.test(part) && !filler.has(part.toLowerCase())).slice(0, 4).join(' ').toLowerCase()
  return label || (change.isBinary ? 'project assets' : 'repository files')
}

function makeSubject(prefix, files) {
  const targets = [...new Set(files.map(subjectLabel))].slice(0, 2).join(' and ')
  const verbs = {
    whack: files.every(file => file.code === 'D') ? 'remove' : files.every(file => file.code === 'A') ? 'add' : 'update',
    unbreak: 'fix', polish: 'refine', brainwave: 'develop', experiment: 'try',
    blueprint: 'define', scribble: 'document', tune: 'improve', checkpoint: 'record progress on',
  }
  const verb = files.every(file => file.code === 'R') ? 'rename' : verbs[prefix]
  const description = `${verb} ${targets}`
  const limit = 76 - prefix.length
  const short = description.length > limit ? description.slice(0, limit + 1).replace(/\s\S*$/, '') : description
  return `${prefix}: ${short.replace(/ and$/, '')}`
}

export function classify(files) {
  const classified = files.map(file => ({ file, ...primaryIntent(file) }))
  const coreChange = classified.some(item => !item.supporting)
  const groups = new Map()
  for (const item of classified) {
    const group = groups.get(item.prefix) ?? { prefix: item.prefix, score: 0, primary: false, files: [] }
    group.score += coreChange && item.supporting ? 1 : item.weight
    group.primary ||= !item.supporting
    group.files.push(item.file)
    groups.set(item.prefix, group)
  }
  const ranked = [...groups.values()].sort((a, b) =>
    Number(b.primary) - Number(a.primary) || b.score - a.score || PREFIXES.indexOf(a.prefix) - PREFIXES.indexOf(b.prefix),
  )
  const [first, second] = ranked
  const ambiguous = !!second && first.primary === second.primary && second.score >= first.score * 0.7
  return {
    ambiguous,
    count: files.length,
    candidates: ranked.slice(0, 3).map(({ prefix, score, files }) => ({ prefix, score, count: files.length, subject: makeSubject(prefix, files) })),
  }
}

function showSuggestion({ candidates, count, ambiguous }) {
  if (!candidates.length) return
  process.stderr.write(`Brownie · ${count} staged ${count === 1 ? 'file' : 'files'} · ${ambiguous ? 'mixed intent; choose or edit a subject' : 'suggested subject'}\n`)
  for (const item of (ambiguous ? candidates : candidates.slice(0, 1))) {
    process.stderr.write(`  ${item.subject} (${item.count} ${item.count === 1 ? 'file' : 'files'})\n`)
  }
}

export function prepareMessage(path, source, root = process.cwd()) {
  if (!path || source || process.env.GIT_EDITOR === ':') return
  const original = readFileSync(path, 'utf8')
  const configuredComment = git(['config', '--get', 'core.commentString'], root) ?? git(['config', '--get', 'core.commentChar'], root)
  const comment = configuredComment?.trim() && configuredComment.trim() !== 'auto' ? configuredComment.trim() : '#'
  if (original.split(/\r?\n/).some(line => line.trim() && !line.startsWith(comment))) return
  const { candidates, ambiguous } = classify(readStaged(root))
  if (!candidates.length) return
  const newline = original.includes('\r\n') ? '\r\n' : '\n'
  if (ambiguous) {
    const cleanup = git(['config', '--get', 'commit.cleanup'], root)?.trim()
    if (cleanup && cleanup !== 'strip' && cleanup !== 'default') return
    const notes = ['Brownie found multiple intents. Choose or edit a subject above.',
      ...candidates.map(({ subject }) => subject)]
    writeFileSync(path, newline + notes.map(note => `${comment} ${note}`).join(newline) + newline + original)
  } else {
    writeFileSync(path, candidates[0].subject + newline + original)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [mode, path, source] = process.argv.slice(2)
    if (mode === 'prepare-commit-msg') prepareMessage(path, source)
    else if (mode === 'pre-commit' || mode === 'suggest') showSuggestion(classify(readStaged()))
    else throw new Error('Unknown mode.')
  } catch {
    process.stderr.write('Brownie: suggestion unavailable; Git can continue normally.\n')
  }
}
