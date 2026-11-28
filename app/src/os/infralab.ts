// InfraLab preview: containerise the payments service. PRACTICE ONLY.
// The checks below are deterministic rules over the Dockerfile text, so practice feedback is reproducible. They are not
// a validated assessment: nothing here issues a receipt or evidence, and `containers` stays "awaiting validation"
// until InfraLab has a server-graded, validated trial (proof.kind stays 'pending' in taxonomy.ts).

export const INFRA_STARTER = `FROM node:latest
ENV GATEWAY_SECRET=sk_live_51HpaymentsDemoKey
WORKDIR /app
COPY . .
RUN npm install
EXPOSE 8080
CMD ["node", "server.js"]
`

export type InfraCheckId = 'pinned' | 'secrets' | 'cache' | 'user' | 'stages'
export interface InfraCheck { id: InfraCheckId; label: string; pass: boolean; hint: string }
export interface Instruction { op: string; args: string; line: number }

/** Split a Dockerfile into instructions: comments dropped, backslash continuations joined. */
export function parseDockerfile(text: string): Instruction[] {
  const out: Instruction[] = []
  let buffer = '', start = 0
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim()
    if (!buffer && (!line || line.startsWith('#'))) return
    if (!buffer) start = index + 1
    if (line.endsWith('\\')) { buffer += line.slice(0, -1) + ' '; return }
    buffer += line
    const match = /^(\w+)\s*(.*)$/s.exec(buffer.trim())
    if (match) out.push({ op: match[1]!.toUpperCase(), args: match[2]!.trim(), line: start })
    buffer = ''
  })
  return out
}

const SECRET_NAME = /(SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY)/i

export function checkDockerfile(text: string): InfraCheck[] {
  const ins = parseDockerfile(text)
  const froms = ins.filter((i) => i.op === 'FROM')
  const image = (args: string) => args.replace(/--platform=\S+\s+/i, '').split(/\s+/)[0] ?? ''
  const pinned = froms.length > 0 && froms.every((f) => {
    const ref = image(f.args)
    if (froms.some((g) => new RegExp(`\\sAS\\s+${ref.replace(/[^\w-]/g, '')}$`, 'i').test(g.args))) return true // FROM an earlier stage
    if (ref.includes('@sha256:')) return true
    const tag = ref.split('/').at(-1)!.split(':')[1]
    return Boolean(tag) && tag !== 'latest' && /\d/.test(tag!)
  })
  const secretEnv = ins.some((i) => (i.op === 'ENV' || i.op === 'ARG') && i.args.split(/\s+/).some((pair) => {
    const [name, value] = pair.split('=')
    return SECRET_NAME.test(name ?? '') && Boolean(value)
  }))
  const secrets = !secretEnv && !/sk_live_|-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)
  const lastStage = ins.slice(ins.map((i) => i.op).lastIndexOf('FROM'))
  const copyAll = lastStage.findIndex((i) => i.op === 'COPY' && /(^|\s)\.\s+\S+$/.test(i.args) && !/--from=/i.test(i.args))
  const builder = froms.length > 1 ? ins.slice(ins.indexOf(froms[0]!), ins.indexOf(froms[1]!)) : lastStage
  const firstAll = builder.findIndex((i) => i.op === 'COPY' && /(^|\s)\.\s+\S+$/.test(i.args))
  const manifest = builder.findIndex((i) => i.op === 'COPY' && /package(-lock)?(\*)?\.json/.test(i.args))
  const install = builder.findIndex((i) => i.op === 'RUN' && /\bnpm\s+ci\b/.test(i.args))
  const cache = manifest >= 0 && install > manifest && (firstAll < 0 || firstAll > install)
  const users = lastStage.filter((i) => i.op === 'USER')
  const user = users.length > 0 && !/^(root|0)(:|$)/i.test(users.at(-1)!.args.trim())
  const stages = froms.length >= 2 && lastStage.some((i) => i.op === 'COPY' && /--from=\S+/i.test(i.args)) && copyAll < 0
  return [
    { id: 'pinned', label: 'Base images are pinned to a version', pass: pinned, hint: '`node:latest` changes under you. Pin a version such as `node:22.11-alpine` (or a digest).' },
    { id: 'secrets', label: 'No secrets baked into the image', pass: secrets, hint: 'Anyone who pulls the image can read ENV and ARG values. Pass the gateway secret at run time instead.' },
    { id: 'cache', label: 'Dependencies install from the lockfile, before the source is copied', pass: cache, hint: 'Copy `package*.json`, run `npm ci`, then copy the rest, so a code change does not reinstall everything.' },
    { id: 'user', label: 'The service does not run as root', pass: user, hint: 'Add `USER node` (or another non-root user) in the final stage.' },
    { id: 'stages', label: 'The final image carries only what it runs', pass: stages, hint: 'Build in one stage, then `COPY --from=build` just the app into a small runtime stage.' },
  ]
}
