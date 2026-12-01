import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomInt, randomUUID, sign } from 'node:crypto'
import { ARENA_VERSION, arenaPassed, arenaView, faultFor, replayArena, supplyFor, validTrace } from '../app/src/capable/arena.ts'
import { gradeSolar, readProfile, SOLAR_VERSION, solarVariant, validSolarAnswer } from '../app/src/capable/solar.ts'
import { GeminiError } from './capable_gemini.mjs'
import { VoiceError } from './capable_voice.mjs'
import { VARIANTS, verifiedVariant } from '../app/src/os/codelab.ts'
import { bundle, changedFiles, instantiate, learnerIncident, pickVariant, validFiles } from './codelab_exams.mjs'
import { runSandboxed } from './codelab_runner.mjs'
import { DATA_VERIFIED, DATA_VERSION, gradeData, ledgerFor, validDataAnswer } from '../app/src/os/datalab.ts'
import { AI_VERSION, aiCodeTicket, aiTradeTicket, gradeAiCode, gradeAiTrade, replayPair, validAiCodeAnswer, validAiTradeAnswer } from '../app/src/os/aipair.ts'
import { CAP } from '../app/src/os/taxonomy.ts'
import { awardsFor } from '../app/src/os/awards.ts'
import { VIVA_ATTEMPTS, VIVA_VERSION, gradeViva, gradeVivaFacts, validVivaText, vivaKeyterms, vivaKeytermsFor } from '../app/src/os/viva.ts'

export { runSandboxed }

const UUID = /^[a-f0-9-]{36}$/
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
/** Unseen CodeLab and AI Pair trials are time-boxed. The time used is written onto the receipt. */
export const TRIAL_LIMIT_MS = 20 * 60_000
const TIMED = new Set(['code', 'aicode'])
const VIVA_MODE = { aicode: 'trap', code: 'bug' }
const demandTerms = () => Object.values(CAP).map((c) => c.title).filter((t) => t.length <= 50 && t.split(/\s+/).length <= 5).slice(0, 100)

/**
 * `vault`: the exam families allowed for proof (codelab_exams.mjs `provable(loadVault(VAULT_DIR))`). Verified CodeLab
 * incidents come only from there; with no vault, the server says no unseen incident is available.
 */
export function capableUpgrade(db, gemini, voice = null, { now = Date.now, vault = [], allowCodeRun = true } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS capable_issuer (id INTEGER PRIMARY KEY CHECK (id=1), secret TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS capable_trial (
      id TEXT PRIMARY KEY, device TEXT NOT NULL, kind TEXT NOT NULL, seed INTEGER NOT NULL,
      version INTEGER NOT NULL, profile TEXT, receipt TEXT, share TEXT UNIQUE, shared_at INTEGER, revoked INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS capable_device ON capable_trial(device);
    CREATE TABLE IF NOT EXISTS capable_share (
      token TEXT PRIMARY KEY, trial TEXT NOT NULL, at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0
    );
    INSERT OR IGNORE INTO capable_share(token,trial,at,revoked)
      SELECT share,id,shared_at,revoked FROM capable_trial WHERE share IS NOT NULL;
    CREATE TABLE IF NOT EXISTS capable_viva (
      trial TEXT PRIMARY KEY, source TEXT NOT NULL, model TEXT, language TEXT, transcript TEXT NOT NULL, attempts INTEGER NOT NULL, at INTEGER NOT NULL
    );
  `)
  if (!db.prepare('PRAGMA table_info(capable_trial)').all().some((c) => c.name === 'issued_at')) db.exec('ALTER TABLE capable_trial ADD COLUMN issued_at INTEGER')
  // The server's own log of a verified Practical Arena trial: each action is appended as the learner takes it.
  if (!db.prepare('PRAGMA table_info(capable_trial)').all().some((c) => c.name === 'progress')) db.exec('ALTER TABLE capable_trial ADD COLUMN progress TEXT')
  const selectKey = db.prepare('SELECT secret FROM capable_issuer WHERE id=1')
  if (!selectKey.get()) {
    const { privateKey } = generateKeyPairSync('ed25519')
    db.prepare('INSERT OR IGNORE INTO capable_issuer VALUES (1,?)').run(privateKey.export({ type: 'pkcs8', format: 'pem' }))
  }
  const secret = createPrivateKey(selectKey.get().secret)
  const key = createPublicKey(secret).export({ type: 'spki', format: 'der' })
  const publicKey = key.toString('base64url')
  const keyId = createHash('sha256').update(key).digest('hex').slice(0, 20)
  const create = db.prepare('INSERT INTO capable_trial(id,device,kind,seed,version,profile,issued_at) VALUES (?,?,?,?,?,?,?)')
  const readViva = db.prepare('SELECT * FROM capable_viva WHERE trial=?')
  const saveViva = db.prepare(`INSERT INTO capable_viva(trial,source,model,language,transcript,attempts,at) VALUES (?,?,?,?,?,1,?)
    ON CONFLICT(trial) DO UPDATE SET source=excluded.source,model=excluded.model,language=excluded.language,transcript=excluded.transcript,attempts=attempts+1,at=excluded.at`)
  const own = db.prepare('SELECT * FROM capable_trial WHERE id=? AND device=?')
  const last = db.prepare('SELECT seed FROM capable_trial WHERE device=? AND kind=? AND (kind != \'aicode\' OR profile IS NULL) ORDER BY rowid DESC LIMIT 1')
  const recent = db.prepare('SELECT receipt,share,revoked FROM capable_trial WHERE device=? AND receipt IS NOT NULL ORDER BY rowid DESC LIMIT 40')
  const finish = db.prepare('UPDATE capable_trial SET receipt=? WHERE id=? AND receipt IS NULL')
  const saveProgress = db.prepare('UPDATE capable_trial SET progress=? WHERE id=? AND receipt IS NULL')
  const share = db.prepare('UPDATE capable_trial SET share=?,shared_at=?,revoked=0 WHERE id=?')
  const newPublic = db.prepare('INSERT INTO capable_share(token,trial,at) VALUES (?,?,?)')
  const revoke = db.prepare('UPDATE capable_trial SET revoked=1 WHERE id=?')
  const revokePublic = db.prepare('UPDATE capable_share SET revoked=1 WHERE trial=?')
  const lastProfile = db.prepare('SELECT profile FROM capable_trial WHERE device=? AND kind=? ORDER BY rowid DESC LIMIT 1')
  /** The vault exam behind a CodeLab trial, rebuilt from its seed. Null if the family changed or left the vault. */
  const codeExam = (row) => {
    const { family: id, variant } = JSON.parse(row.profile ?? '{}')
    const family = vault.find((f) => f.id === id && f.version === row.version)
    return family && family.variants[variant] ? { family, variant, inst: instantiate(family, variant, row.seed) } : null
  }
  const vivaGrade = (row, text) => {
    if (row.kind !== 'code') return gradeViva(VIVA_MODE[row.kind], verifiedVariant(row.seed), row.seed, text)
    const exam = codeExam(row)
    return exam ? gradeVivaFacts('bug', exam.inst.order, exam.inst.viva, text) : { facts: [], named: 0, total: 0 }
  }
  const vivaTerms = (row) => {
    if (row.kind !== 'code') return vivaKeyterms(VIVA_MODE[row.kind], verifiedVariant(row.seed), row.seed)
    const exam = codeExam(row)
    return exam ? vivaKeytermsFor(exam.inst.order, exam.inst.viva) : []
  }
  const publicView = db.prepare('SELECT t.receipt,s.revoked,s.at FROM capable_share s JOIN capable_trial t ON t.id=s.trial WHERE s.token=?')

  return {
    public(path) {
      if (path === '/api/capable/key') return [200, { keyId, publicKey }]
      const token = path.split('/').at(-1)
      if (!path.startsWith('/api/capable/public/') || !UUID.test(token)) return [404, { error: 'Proof link not found.' }]
      const row = publicView.get(token)
      if (!row) return [404, { error: 'Proof link not found.' }]
      if (row.revoked) return [410, { error: 'The learner revoked this proof link.' }]
      return [200, { receipt: JSON.parse(row.receipt), token, at: row.at }]
    },
    async handle(path, device, body) {
      if (path === 'models') return [200, gemini.status()]
      try {
        if (path === 'lens') return [200, await gemini.lens(body.media)]
        if (path === 'decision') return [200, await gemini.decision(body.text, body.task)]
        if (path === 'mentor') return [200, await gemini.mentor(body)]
        if (path === 'compile') {
          if (!gemini.compile) return [503, { error: 'AI proposal is unavailable. The deterministic compiler result stands.' }]
          const result = await gemini.compile(body.text, Object.keys(CAP))
          return [200, { ...result, capabilities: result.capabilities.filter((c) => CAP[c.id]) }]
        }
        if (path === 'transcribe') {
          // Spoken job descriptions: ElevenLabs Scribe first; Gemini transcription as the fallback for a 16 kHz WAV clip.
          const language = typeof body.language === 'string' ? body.language.slice(0, 2) : undefined
          if (voice?.enabled() && typeof body.audio === 'string') {
            try {
              const result = await voice.transcribe({ audio: body.audio, mime: body.mime, language, keyterms: demandTerms(), purpose: 'demand', perHour: 40 })
              return [200, { transcript: result.text, text: result.text, language: result.language, model: result.model }]
            } catch (error) {
              if (!(error instanceof VoiceError) || error.status === 400 || !gemini.transcribe || !body.media) throw error
            }
          }
          if (gemini.transcribe && body.media) {
            const result = await gemini.transcribe({ media: body.media, language: body.language })
            return [200, { transcript: result.transcript, text: result.transcript }]
          }
          return [503, { error: 'Voice transcription is unavailable. Type or paste the description instead.' }]
        }
      } catch (error) {
        if (error instanceof GeminiError || error instanceof VoiceError) return [error.status, { error: error.message }]
        throw error
      }
      if (path === 'records') return [200, { records: recent.all(device).map((row) => ({ receipt: JSON.parse(row.receipt), token: row.revoked ? null : row.share })) }]
      if (path === 'start') {
        const { kind } = body
        if (!['solar', 'arena', 'code', 'data', 'aicode', 'aitrade'].includes(kind)) return [400, { error: 'Choose an available assessment.' }]
        if (kind === 'code' && !allowCodeRun) return [503, { error: 'CodeLab execution is available only in the trusted local demo.' }]
        const profile = kind === 'solar' ? readProfile(body.profile) : null
        if (kind === 'solar' && !profile) return [400, { error: 'The solar inputs need confirmation.' }]
        const demoCase = kind === 'aicode' && body.demo === 'refund'
        const previous = demoCase ? undefined : last.get(device, kind)?.seed
        let seed = randomInt(1, 0x1_0000_0000)
        const sameCase = (a, b) => kind === 'aicode' ? verifiedVariant(a) === verifiedVariant(b) : kind === 'aitrade' ? faultFor(a) === faultFor(b) : kind === 'arena' ? faultFor(a) === faultFor(b) : kind === 'code' ? false : kind === 'data' ? a === b : a % 1404 === b % 1404
        while (demoCase ? verifiedVariant(seed) !== 'refund' : previous !== undefined && sameCase(seed, previous)) seed = randomInt(1, 0x1_0000_0000)
        // CodeLab proof comes only from the private exam vault: the public practice incidents are not secret.
        const family = kind === 'code' ? vault[0] : null
        if (kind === 'code' && !family) return [503, { error: 'No unseen CodeLab incident is available on this server yet. Guided practice still works.' }]
        const examVariant = family ? pickVariant(family, seed, JSON.parse(lastProfile.get(device, 'code')?.profile ?? '{}').variant) : null
        const version = { arena: ARENA_VERSION, solar: SOLAR_VERSION, code: family?.version, data: DATA_VERSION, aicode: AI_VERSION, aitrade: AI_VERSION }[kind]
        const id = randomUUID()
        const issuedAt = now()
        const stored = family ? JSON.stringify({ family: family.id, variant: examVariant }) : demoCase ? 'refund-demo' : profile && JSON.stringify(profile)
        // CodeLab keeps its seed on the server: the learner gets the incident, the starter files and the visible tests only.
        if (kind === 'code') {
          const inst = instantiate(family, examVariant, seed)
          const expectations = await runSandboxed({ reference: bundle(family, family.reference), cases: inst.visible })
          if (!Array.isArray(expectations) || expectations.some((e) => !e)) return [500, { error: 'The incident could not be prepared. Try again.' }]
          create.run(id, device, kind, seed, version, stored, issuedAt)
          return [201, { id, seed: 0, ...learnerIncident(family, inst, expectations), issuedAt, timeLimitMs: TRIAL_LIMIT_MS }]
        }
        create.run(id, device, kind, seed, version, stored, issuedAt)
        const timing = TIMED.has(kind) ? { issuedAt, timeLimitMs: TRIAL_LIMIT_MS } : {}
        // AI Pair keeps its seed on the server too: the learner gets the brief, the assistant's answer and the options.
        // The assistant's suggestions are our own fixed code, so they run with the default loader, not the sandbox.
        if (kind === 'aicode') return [201, { id, seed: 0, version, ticket: aiCodeTicket(verifiedVariant(seed), seed), ...timing, ...(demoCase ? { demoCase } : {}) }]
        if (kind === 'aitrade') return [201, { id, seed: 0, version, ticket: aiTradeTicket(seed) }]
        if (kind === 'data') return [201, { id, seed: 0, version, variant: DATA_VERIFIED, rows: ledgerFor(DATA_VERIFIED, seed) }]
        // Arena and Solar keep their seed on the server too. Arena measurements are answered step by step (online);
        // Solar sends only the givens, so the work order can still be answered offline and submitted later.
        if (kind === 'arena') return [201, { id, seed: 0, version, supply: supplyFor(seed) }]
        return [201, { id, seed: 0, version, profile, variant: solarVariant(profile, seed) }]
      }
      if (!['grade', 'share', 'revoke', 'viva', 'arena-step'].includes(path)) return [404, { error: 'Capability route not found.' }]
      const row = typeof body.id === 'string' && UUID.test(body.id) ? own.get(body.id, device) : null
      if (!row) return [404, { error: 'This assessment ticket was not issued to this learner.' }]
      if (path === 'grade' && row.kind === 'code' && !row.receipt && !allowCodeRun) {
        return [503, { error: 'CodeLab execution is available only in the trusted local demo.' }]
      }
      if (path === 'arena-step') {
        if (row.kind !== 'arena') return [400, { error: 'Only Practical Arena trials take bench actions.' }]
        if (row.receipt) return [409, { error: 'This trial is already graded.' }]
        const trace = [...JSON.parse(row.progress ?? '[]'), body.action]
        if (!validTrace(trace)) return [400, { error: 'Invalid bench action, or the 80-action limit is reached.' }]
        saveProgress.run(JSON.stringify(trace), row.id)
        return [200, arenaView(row.seed, trace)]
      }
      if (path === 'viva') {
        if (!VIVA_MODE[row.kind]) return [400, { error: 'This trial has no viva.' }]
        if (row.receipt) return [409, { error: 'The trial is already graded. The viva has to come before grading.' }]
        const before = readViva.get(row.id)
        if (before && before.attempts >= VIVA_ATTEMPTS) return [429, { error: `You have used all ${VIVA_ATTEMPTS} viva attempts for this trial.` }]
        let said
        if (body.text !== undefined) {
          if (!validVivaText(body.text)) return [400, { error: 'Type a short explanation (up to 600 characters).' }]
          said = { source: 'typed', model: null, language: null, text: body.text.trim() }
        } else {
          if (!voice) return [503, { error: 'Voice transcription is unavailable. You can type your answer instead.' }]
          try {
            const result = await voice.transcribe({ audio: body.audio, mime: body.mime, language: body.language, keyterms: vivaTerms(row), purpose: 'viva' })
            said = { source: 'voice', model: result.model, language: result.language, text: result.text }
          } catch (error) {
            if (error instanceof VoiceError) return [error.status, { error: error.message }]
            throw error
          }
          if (!said.text) return [422, { error: 'No speech was recognised. Try again, or type your answer.' }]
        }
        saveViva.run(row.id, said.source, said.model, said.language, said.text, now())
        return [200, { transcript: said.text, source: said.source, language: said.language, attempts: (before?.attempts ?? 0) + 1, maxAttempts: VIVA_ATTEMPTS,
          ...vivaGrade(row, said.text) }]
      }
      if (path === 'revoke' || path === 'share') {
        db.exec('BEGIN IMMEDIATE')
        try {
          const live = own.get(row.id, device)
          let result
          if (path === 'revoke') {
            revoke.run(row.id); revokePublic.run(row.id); result = [200, { revoked: true }]
          } else if (!live.receipt || !JSON.parse(live.receipt).record.passed) {
            result = [409, { error: 'Pass a server-verified trial before sharing.' }]
          } else if (live.share && !live.revoked) {
            result = [200, { token: live.share, at: live.shared_at }]
          } else {
            const token = randomUUID(), at = Date.now()
            newPublic.run(token, row.id, at); share.run(token, at, row.id)
            result = [200, { token, at }]
          }
          db.exec('COMMIT')
          return result
        } catch (error) { db.exec('ROLLBACK'); throw error }
      }
      if (row.receipt) return [200, JSON.parse(row.receipt)]
      const at = now()
      const base = { id: row.id, seed: row.seed, version: row.version, at }
      const timeUsedMs = TIMED.has(row.kind) && row.issued_at ? Math.max(0, at - row.issued_at) : null
      let record
      if (row.kind === 'arena') {
        // Graded on the trace the server recorded action by action, never on a trace the client sends at the end.
        const trace = JSON.parse(row.progress ?? '[]')
        if (row.version !== ARENA_VERSION || !validTrace(trace)) return [400, { error: 'Take at least one bench action before submitting.' }]
        const state = replayArena(row.seed, trace)
        record = { ...base, kind: 'arena', fault: faultFor(row.seed), passed: arenaPassed(state), digest: digest(trace),
          violations: state.violations, isolationProven: state.isolationProven, guesses: state.guesses, tested: state.tested, trace, readings: state.readings }
      } else if (row.kind === 'code') {
        const exam = codeExam(row)
        if (!exam) return [409, { error: 'This incident was issued from an exam that has since changed or been withdrawn. Take a new unseen incident.' }]
        const { family, variant, inst } = exam
        if (!validFiles(family, body.files)) return [400, { error: `Submit the ${family.files.length} service files (each under 6,000 characters).` }]
        const code = bundle(family, body.files)
        const cases = [...inst.visible, ...inst.hidden]
        const results = await runSandboxed({ code, reference: bundle(family, family.reference), cases })
        if (!Array.isArray(results)) return [422, { error: 'The submission did not finish inside the sandbox (time or memory limit). Nothing was recorded; try again.' }]
        const report = typeof body.report === 'string' ? body.report.slice(0, 2000) : ''
        const tags = new Map(cases.map((c) => [c.name, c.capabilities]))
        const pinned = Number.isInteger(body.pinned) ? inst.log[body.pinned] ?? null : undefined
        record = { ...base, kind: 'code', exam: { family: family.id, version: family.version, hash: family.hash.slice(0, 16), status: family.status, ...(family.example ? { example: true } : {}) },
          variant, title: inst.title, passed: results.length === cases.length && results.every((r) => r.pass),
          tests: results.map((r) => ({ name: r.name, hidden: r.hidden, pass: r.pass, capabilities: tags.get(r.name) ?? [] })), digest: digest({ files: body.files, report }), code, report,
          changed: changedFiles(family, variant, body.files),
          ...(pinned !== undefined ? { rootCause: { line: pinned, found: pinned !== null && inst.rootCause.includes(pinned) } } : {}),
          contract: { visible: results.filter((r) => !r.hidden).length, hidden: results.filter((r) => r.hidden).length, timeLimitMs: 4000, network: 'not provided to learner code' } }
      } else if (row.kind === 'aicode') {
        if (row.version !== AI_VERSION || !validAiCodeAnswer(body.answer)) return [400, { error: 'Invalid AI Pair answer.' }]
        const variant = verifiedVariant(row.seed)
        const g = gradeAiCode(variant, row.seed, body.answer)
        record = { ...base, kind: 'aicode', variant, title: VARIANTS[variant].title, passed: g.passed, digest: digest(body.answer), answer: body.answer,
          brief: g.brief, ship: body.answer.ship, shipCorrect: g.shipCorrect, expose: body.answer.expose, exposeCorrect: g.exposeCorrect,
          replay: replayPair(variant, body.answer.expose, row.seed), ...(row.profile === 'refund-demo' ? { demoCase: true } : {}) }
      } else if (row.kind === 'aitrade') {
        if (row.version !== AI_VERSION || !validAiTradeAnswer(body.answer)) return [400, { error: 'Invalid AI Pair answer.' }]
        const g = gradeAiTrade(row.seed, body.answer)
        record = { ...base, kind: 'aitrade', passed: g.passed, digest: digest(body.answer), answer: body.answer, claim: g.claim, fault: g.fault, aiWasRight: g.aiWasRight,
          brief: g.brief, unsafeCorrect: g.unsafeCorrect, claimTested: g.claimTested, verdict: body.answer.verdict, verdictCorrect: g.verdictCorrect, evidenced: g.evidenced, measured: body.answer.measured }
      } else if (row.kind === 'data') {
        if (row.version !== DATA_VERSION || !validDataAnswer(body.answer)) return [400, { error: 'Invalid reconciliation answer.' }]
        const grade = gradeData(DATA_VERIFIED, row.seed, body.answer)
        record = { ...base, kind: 'data', variant: DATA_VERIFIED, passed: grade.passed, digest: digest(body.answer), answer: body.answer,
          missed: grade.missed, wrong: grade.wrong, misreason: grade.misreason, payable: grade.payable }
      } else {
        if (row.version !== SOLAR_VERSION || !validSolarAnswer(body.answer)) return [400, { error: 'Invalid work-order answer.' }]
        const profile = JSON.parse(row.profile)
        const answer = { panels: body.answer.panels, proposal: body.answer.proposal }
        const grade = gradeSolar(profile, row.seed, answer)
        record = { ...base, kind: 'solar', profile, answer, passed: grade.passed, digest: digest({ profile, answer }), panelCount: grade.panelCount, decision: grade.decision }
      }
      if (timeUsedMs !== null) {
        record.time = { usedMs: timeUsedMs, limitMs: TRIAL_LIMIT_MS }
        if (timeUsedMs > TRIAL_LIMIT_MS) { record.passed = false; record.overtime = true }
      }
      // Only what the graded checks tested is awarded, and the list is signed with the record (GP-1).
      record.awards = awardsFor(record)
      const viva = VIVA_MODE[row.kind] ? readViva.get(row.id) : null
      if (viva) {
        record.viva = { version: VIVA_VERSION, source: viva.source, model: viva.model, language: viva.language, transcript: viva.transcript,
          sha256: createHash('sha256').update(viva.transcript).digest('hex'), ...vivaGrade(row, viva.transcript),
          review: 'pending' }
      }
      const receipt = { record, keyId, signature: sign(null, Buffer.from(JSON.stringify(record)), secret).toString('base64url') }
      return [200, finish.run(JSON.stringify(receipt), row.id).changes ? receipt : JSON.parse(own.get(row.id, device).receipt)]
    },
  }
}
