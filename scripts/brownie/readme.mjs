import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { closeSync, lstatSync, openSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

export const START = '<!-- brownie:readme:start -->'
export const END = '<!-- brownie:readme:end -->'

const maxSourceBytes = 512 * 1024
const sourceDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const excluded = /(?:^|\/)(?:\.env(?:[./]|$)|\.git(?:\/|$)|node_modules\/|dist\/|outputs?\/|private\/|vault(?:[./]|$)|\.data\/|(?:credentials?|secrets?|keys?)(?:[./_-]|$))|\.(?:pem|key|pfx|p12|sqlite|db)$/i
const possibleSecret = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:[A-Z0-9_]*(?:API_KEY|TOKEN|PASSWORD|SECRET|CREDENTIAL)[A-Z0-9_]*\s*[:=]|(?:password|passphrase|secret|api[-_ ]?key|token)\s*[:=]\s*\S|(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/|github_pat_|gh[pousr]_|(?:sk|pk)[-_][A-Za-z0-9]{16}|AIza[A-Za-z0-9_-]{20}|(?:AKIA|ASIA)[A-Z0-9]{16}|Bearer\s+\S+|\S{32,})/i

function trackedFiles(root) {
  const result = spawnSync('git', ['ls-files', '-z', '--cached'], {
    cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 5000, windowsHide: true,
  })
  if (result.status !== 0) throw new Error('A Git checkout is required to analyze tracked repository files.')
  return new Set(result.stdout.split('\0').filter(path => path && !excluded.test(path)))
}

function readAt(root, path) {
  try {
    const fullPath = resolve(root, path)
    const real = relative(root, realpathSync(fullPath))
    const info = lstatSync(fullPath)
    if (isAbsolute(real) || real === '..' || real.startsWith('..' + sep) || !info.isFile() || info.size > maxSourceBytes) return ''
    return sourceDecoder.decode(readFileSync(fullPath))
  } catch {
    return ''
  }
}

function plainProse(text) {
  const plain = text.replace(/<!--[\s\S]*?-->/g, '').replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/<[^>]+>/g, ' ').replace(/https?:\/\/\S+/g, ' ')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/__([^_\n]+)__/g, '$1').replace(/`([^`\n]+)`/g, '$1')
    .replace(/^The failure is not [^.!?]+? but ([^:]+):\s*([a-z])/i, (_, problem, next) => `The problem is ${problem}. ${next.toUpperCase()}`)
    .replace(/\s+/g, ' ').trim()
  if (!plain || possibleSecret.test(plain) || /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(plain)) return ''
  const firstSentence = plain.match(/^.{25,260}?[.!?](?=\s|$)/)?.[0] ?? plain
  const capped = firstSentence.length > 260 ? firstSentence.slice(0, 261).replace(/\s\S*$/, '') + '…' : firstSentence
  return capped.replace(/([\\`*_[\]~<>&])/g, '\\$1')
}

function sectionProse(text, names, allowIntro = false) {
  let active = allowIntro
  let fenced = false
  const paragraph = []
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      if (active && paragraph.length) break
      fenced = !fenced
      continue
    }
    if (fenced) continue
    const heading = /^#{1,6}\s+(?:\d+(?:\.\d+)*\.?\s+)?(.+?)\s*#*$/.exec(line.trim())
    if (heading) {
      if (paragraph.length) break
      if (line.startsWith('# ') && allowIntro) continue
      active = names.test(heading[1])
      continue
    }
    if (!active) continue
    if (line.trim() && !/^\s*(?:<!--|[>|!]|[-*]\s)/.test(line)) paragraph.push(line.trim())
    else if (paragraph.length) break
  }
  return plainProse(paragraph.join(' '))
}

function factsFrom(read, paths, fallback, names = /^(?:problem(?: statement)?|challenge|purpose|overview)$/i) {
  for (const path of paths) {
    const source = read(path)
    if (!source) continue
    const selected = sectionProse(source, names) || (fallback ? sectionProse(source, names, true) : '')
    if (selected) return { text: selected, path }
  }
  return null
}

const technologies = [
  ['React', ['react']], ['TypeScript', ['typescript']], ['Vite', ['vite']], ['Node.js', ['express', 'fastify', 'koa', 'node']],
  ['Next.js', ['next']], ['Vue', ['vue']], ['Svelte', ['svelte']],
  ['PostgreSQL', ['pg', 'psycopg', 'psycopg2']], ['Remotion', ['remotion']], ['Three.js', ['three']],
  ['FSRS', ['ts-fsrs']], ['Python', ['python']], ['FastAPI', ['fastapi']], ['Django', ['django']],
  ['PyTorch', ['torch', 'pytorch']], ['TensorFlow', ['tensorflow']], ['scikit-learn', ['scikit-learn']],
  ['OpenAI SDK', ['openai']], ['Anthropic SDK', ['@anthropic-ai/sdk', 'anthropic']],
  ['Stripe', ['stripe', '@stripe/stripe-js']], ['Docker Compose', ['docker-compose']],
]

const capableFeatures = [
  ['scripts/capx/intelligence/compiler.mjs', 'The Work Compiler maps employer profiles into a capability graph and flags unvalidated requirements.'],
  ['scripts/capx/intelligence/pipeline.mjs', 'Employers, mentors, and administrators review and publish versioned, role-based courses.'],
  ['app/src/capx/experience/Learner.tsx', 'Career GPS connects learners to published role requirements, practice, and evidence gaps.'],
  ['scripts/capx/experience/workplace.mjs', 'The Paylane workplace simulation teaches payment safeguards through a regression test and a practice report.'],
  ['scripts/capx/platform/evidence.mjs', 'The Proof Passport projects capability evidence and manages consent and revocable receipt shares.'],
  ['scripts/capx/experience/beacon-practice.mjs', 'The Beacon pilot provides observability practice. Its practice results are separate from approved unseen professional assessments.'],
  ['scripts/capx/intelligence/topic-clips.mjs', 'Topic Clips associates reviewed tutorial intervals with learning objectives.'],
  ['app/src/capx/motion/lessons.ts', 'Authored motion lessons turn deterministic payment simulations into explainers and revision reels.'],
]

const genericFeatures = [
  [/(?:^|\/)(?:api|routes|controllers)\//i, 'Server routes and application APIs'],
  [/(?:^|\/)(?:models|training|inference|predictors)\//i, 'Model or inference components'],
  [/(?:^|\/)(?:payments|billing|ledger|transactions?)\//i, 'Payments or ledger modules'],
  [/(?:^|\/)(?:pages|views|components)\//i, 'Web pages and reusable UI components'],
  [/(?:^|\/)(?:cli|bin|commands)\//i, 'Command-line tooling'],
  [/(?:^|\/)(?:tests?|__tests__)\//i, 'Automated tests'],
]

function dependencyNames(files, read) {
  const names = new Set()
  const manifests = [...files].filter(path => /(?:^|\/)package\.json$/i.test(path)).sort().slice(0, 32)
  if (manifests.length) names.add('node')
  for (const manifest of manifests) {
    try {
      const parsed = JSON.parse(read(manifest))
      for (const group of [parsed.dependencies, parsed.devDependencies, parsed.peerDependencies]) {
        for (const name of Object.keys(group ?? {})) names.add(name.toLowerCase())
      }
    } catch {
      // A partial or malformed manifest does not supply technology evidence.
    }
  }
  const python = [...files].filter(path => /(?:^|\/)(?:requirements(?:[-_]\w+)?\.txt|pyproject\.toml)$/i.test(path)).sort().slice(0, 16)
  for (const manifest of python) {
    names.add('python')
    for (const name of read(manifest).toLowerCase().matchAll(/(?:^|[\n"' ])([a-z][\w.-]*)(?=\s*(?:[<>=~!^["'\n]|$))/g)) names.add(name[1])
  }
  if ([...files].some(path => /^(?:docker-)?compose\.ya?ml$/i.test(path))) names.add('docker-compose')
  return names
}

function categoriesFor({ files, names, prose, capable }) {
  const paths = [...files].join('\n')
  return [
    { name: 'Education and workforce development', present: capable, detail: 'Employer requirements connect curriculum, practice, and skill evidence.' },
    { name: 'Web application', present: capable || ['react', 'vue', 'svelte', 'next', 'vite', 'django', 'express', 'fastapi'].some(name => names.has(name)),
      detail: capable ? 'React dashboards connect learner, employer, mentor, and administrator workflows.' : 'The web layer provides the user-facing interface or HTTP API.' },
    { name: 'AI/ML', present: capable || ['openai', '@anthropic-ai/sdk', 'anthropic', 'torch', 'pytorch', 'tensorflow', 'scikit-learn'].some(name => names.has(name)) || /\b(?:machine learning|language models?|model inference|AI[- ]assisted)\b/i.test(prose),
      detail: capable ? 'AI-assisted curriculum and resource proposals go through human review. Approved assessments are graded by code.' : 'The tracked inputs describe model training, inference, or model-assisted workflows.' },
    { name: capable ? 'Fintech practice' : 'Fintech', present: capable || names.has('stripe') || names.has('@stripe/stripe-js') || /\b(?:fintech|payments?|ledger|banking)\b/i.test(prose) || /(?:^|[\/\n])(?:payments|billing|ledger)\//i.test(paths),
      detail: capable ? 'The fictional Paylane simulation covers idempotency, retries, and refunds.' : 'The repository addresses payment, transaction, or ledger workflows.' },
    { name: capable ? 'Developer tools and observability practice' : 'Developer tools', present: capable || /\b(?:developer tool|command[- ]line|cli|observability|devops)\b/i.test(prose) || /(?:^|[\/\n])(?:cli|bin|commands)\//i.test(paths),
      detail: capable ? 'The Beacon practice pilot uses observability exercises and reviewed learning media.' : 'The repository includes tooling for development or operations workflows.' },
  ].filter(item => item.present)
}

export function analyzeRepository(directory = process.cwd()) {
  const root = realpathSync(directory)
  const files = trackedFiles(root)
  const read = path => files.has(path) ? readAt(root, path) : ''
  const problemPaths = [...files].filter(path => /^[\w/ .-]+$/.test(path)
    && /(?:^|\/)(?:hackathon[-_ ](?:brief|problem(?:[-_ ]statement)?|statement)|problem(?:[-_ ]statement)?|challenge[-_ ](?:brief|statement))\.md$/i.test(path)).sort().slice(0, 12)
  const purpose = factsFrom(read, ['PRODUCT.md', 'docs/PRODUCT.md'], true, /^(?:product purpose|purpose|project overview)$/i)
    ?? factsFrom(read, problemPaths, true)
  const problem = factsFrom(read, problemPaths, true)
    ?? factsFrom(read, ['docs/SRS.md', 'SRS.md'], false, /^problem statement$/i)
    ?? factsFrom(read, ['README.md'], false, /^(?:problem(?: statement)?|challenge)$/i)
  const names = dependencyNames(files, read)
  const stack = technologies.filter(([, keys]) => keys.some(key => names.has(key))).map(([name]) => name)
  const capable = files.has('scripts/capx/platform/evidence.mjs') && files.has('scripts/capx/intelligence/compiler.mjs')
  const categories = categoriesFor({ files, names, prose: [purpose?.text, problem?.text].filter(Boolean).join(' '), capable })
  const features = capable
    ? capableFeatures.filter(([path]) => files.has(path))
    : genericFeatures.flatMap(([pattern, text]) => {
      const path = [...files].sort().find(item => pattern.test(item) && /^[\w/.-]+$/.test(item) && /\.(?:[cm]?[jt]sx?|py|go|rs|java)$/.test(item))
      return path ? [[path, text + '.']] : []
    })
  return { purpose, problem, stack, categories, features, capable, hasVerification: files.has('reports/astra-v2/FINAL_REPORT.md') }
}

export function renderSection(facts) {
  const link = path => path.split('/').map(encodeURIComponent).join('/')
  const lines = ['## Project profile', '']
  if (facts.purpose) lines.push(`${facts.purpose.text} [Product context](${link(facts.purpose.path)})`, '')
  if (facts.problem) lines.push('### Problem addressed', '', `${facts.problem.text} [Problem statement](${link(facts.problem.path)})`, '')
  lines.push('### Categories', '')
  for (const { name, detail } of facts.categories) lines.push(`- **${name}.** ${detail}`)
  if (!facts.categories.length) lines.push('- The tracked inputs do not establish a project category.')
  lines.push('', '### Technology', '', facts.stack.length ? facts.stack.join(' · ') : 'The tracked manifests do not establish a technology stack.', '')
  if (facts.features.length) {
    lines.push('### Implemented entry points', '')
    for (const [path, text] of facts.features) lines.push(`- ${text} [Source](${path})`)
    lines.push('')
  }
  if (facts.capable && facts.hasVerification) {
    lines.push('See the [Astra V2 pilot report](reports/astra-v2/FINAL_REPORT.md) for verified demo scope and limitations.', '')
  }
  lines.push('## Brownie Challenge 1 developer tooling', '',
    'To opt in, run these commands from the root of this clone:', '', '```sh',
    'git config --local core.hooksPath .githooks', 'git commit', '```', '',
    'Review or edit the suggested subject in your Git editor, then save it to approve. For a mixed change, choose or write a subject above the alternatives. Git retains an explicitly supplied commit message.', '',
    'The hook uses `whack` for features, `unbreak` for fixes, `polish` for presentation, `brainwave` for new algorithms, `experiment` for exploratory work, `blueprint` for architecture, `scribble` for docs, `tune` for performance or tooling, and `checkpoint` for progress snapshots.', '',
    'Preview a refreshed README with `node scripts/brownie/readme.mjs --output README.preview.md`. To apply the generated section locally, run `node scripts/brownie/readme.mjs --write`. Run `node --test tests/brownie/challenge1.test.mjs` to verify the tooling.', '',
    'On relevant branch pushes, CI uploads the generated README and diff. A changed section can open a reviewable PR on a branch enabled for publishing in the workflow, when repository policy permits Actions to create PRs. The review branch is specific to the source commit. Other branches and blocked publication use the artifact.',
  )
  return lines.join('\n')
}

export function replaceGeneratedSection(readme, section) {
  const start = readme.indexOf(START), end = readme.indexOf(END)
  if (start < 0 || end < start || readme.indexOf(START, start + START.length) >= 0 || readme.indexOf(END, end + END.length) >= 0) {
    throw new Error('README needs exactly one ordered Brownie marker pair.')
  }
  const newline = /^\r?\n/.exec(readme.slice(start + START.length))?.[0]
  const lineStart = (at) => at === 0 || readme[at - 1] === '\n'
  const after = readme.slice(end + END.length)
  if (!newline || !lineStart(start) || !lineStart(end) || (after && !/^\r?\n/.test(after))) {
    throw new Error('Brownie markers must each occupy their own line.')
  }
  const contentStart = start + START.length + newline.length
  if (contentStart > end || section.includes(START) || section.includes(END)) throw new Error('Invalid Brownie generated section.')
  return readme.slice(0, contentStart) + section.trimEnd().replace(/\r?\n/g, newline) + newline + readme.slice(end)
}

function writeReadme(root, original, generated) {
  const path = resolve(root, 'README.md')
  const temporary = `${path}.brownie-${randomUUID()}.tmp`
  const file = openSync(temporary, 'wx', lstatSync(path).mode)
  try {
    try { writeFileSync(file, generated) } finally { closeSync(file) }
    if (readAt(root, 'README.md') !== original) throw new Error('README changed during generation. Run the preview again.')
    renameSync(temporary, path)
  } catch (error) {
    unlinkSync(temporary)
    throw error
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { root: { type: 'string' }, output: { type: 'string' }, write: { type: 'boolean' } } })
    if (values.write && values.output) throw new Error('Choose either --output or --write.')
    const root = realpathSync(values.root ?? process.cwd())
    const readme = readAt(root, 'README.md')
    if (!readme) throw new Error('A regular UTF-8 README.md is required.')
    const result = replaceGeneratedSection(readme, renderSection(analyzeRepository(root)))
    if (values.write) {
      if (result !== readme) writeReadme(root, readme, result)
    } else if (values.output) {
      const output = resolve(values.output)
      if (relative(root, output).toLowerCase() === 'readme.md') throw new Error('Use --write to update the repository README.')
      writeFileSync(output, result)
    } else {
      process.stdout.write(result)
    }
  } catch (error) {
    process.stderr.write(`Brownie README: ${error.message}\n`)
    process.exitCode = 1
  }
}
