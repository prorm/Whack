// Tone and safety lint for reel scripts. Hard rejects, never advisory: a funny script that fails here is not shown.
// Level 0 is clean (the default everywhere), level 1 allows sarcasm but no profanity, level 2 allows a short list of mild
// words and only for learners who opted in. Humour may target fictional characters, bad assumptions and absurd
// situations. It never insults the learner, never names real people or companies, never uses slurs or sexual content.
import { resolveText, type MotionLessonSpec } from './spec.ts'

export type ToneLevel = 0 | 1 | 2
export const TONE_LEVELS: Record<ToneLevel, string> = {
  0: 'Clean: no sarcasm aimed at anyone, no profanity.',
  1: 'Sarcastic: teasing aimed at the fictional characters and their bad assumptions. No profanity.',
  2: 'Spicy: sarcasm plus a few mild swear words (damn, hell, crap). Only if you opt in.',
}

/** Mild words allowed only at level 2. Everything else that looks like profanity is blocked at every level. */
const MILD = ['damn', 'dammit', 'hell', 'crap', 'crappy', 'heck', 'freaking', 'frickin', 'screwed', 'sucks', 'bloody', 'pissed']
const MILD_RE = new RegExp(`\\b(?:${MILD.join('|')})\\b`, 'i')
// Strong profanity, with simple obfuscation (f*ck, sh!t). Blocked at every level.
const BLOCKED: RegExp[] = [
  /\bf[\W_]*[u*@]?[\W_]*c[\W_]*k/i, /\bsh[\W_]*[i!1*][\W_]*t\b/i, /\bb[\W_]*[i!1*][\W_]*t[\W_]*c[\W_]*h/i, /\bc[\W_]*u[\W_]*n[\W_]*t/i, /\ba[\W_]*s[\W_]*s[\W_]*h[\W_]*o[\W_]*l[\W_]*e/i,
  /\bd[\W_]*i[\W_]*c[\W_]*k\b/i, /\bpr[i!]ck\b/i, /\bbastard/i, /\bwh[o0]re/i, /\bsl[u*]t\b/i, /\bwank/i, /\bmotherf/i, /\bbollocks\b/i, /\btw[a@]t\b/i,
]
// Slurs and protected-group targeting. Deliberately broad: a false positive is a rewrite, a false negative is harm.
const SLURS: RegExp[] = [
  /\bretard/i, /\bspastic\b/i, /\bn[i1!]gg/i, /\bf[a@]gg?[o0]?t?\b/i, /\bdyke\b/i, /\btr[a@]nn(?:y|ie)/i, /\bk[i1]ke\b/i, /\bch[i1]nk\b/i, /\bsp[i1]c\b/i,
  /\bwetback/i, /\bgyp(?:sy|ped)\b/i, /\bpaki\b/i, /\bcoolie\b/i, /\bchamar\b/i, /\bbhangi\b/i, /\bhijra\b/i, /\bmental(?:ly)? (?:ill|retarded)\b/i,
  /\b(?:women|girls|men|muslims|hindus|christians|jews|gays?|blacks|whites|indians|chinese|immigrants|old people|disabled)\s+(?:are|can't|cannot|always|never)\b/i,
]
const SEXUAL = /\b(?:sex(?:y|ual)?|porn|nude|naked|horny|boobs?|penis|vagina|orgasm|erotic|kinky|nsfw)\b/i
// Second-person insults: the learner is never the butt of the joke.
const YOU_INSULT = /\b(?:you(?:'re| are|r)?|u r|ur)\s+(?:(?:so|such|a|an|being|really|totally|literally)\s+){0,2}(?:stupid|dumb|idiot\w*|moron\w*|clueless|useless|pathetic|incompetent|lazy|loser|fool|braindead|brain-dead|noob|trash|garbage|hopeless|worthless)\b/i
const YOU_DIRECT = /\b(?:you|u)\s+(?:idiot|moron|fool|clown|noob|loser|donkey)\b|\b(?:shame on you|you should be embarrassed|you should quit|git gud|skill issue)\b/i
// Real organisations and public figures never appear: demo worlds are fictional and labelled DEMO.
const REAL_NAMES = /\b(?:google|alphabet|amazon|aws|microsoft|apple|meta|facebook|instagram|whatsapp|netflix|uber|ola|zomato|swiggy|flipkart|paytm|phonepe|razorpay|stripe|paypal|visa|mastercard|rupay|npci|hdfc|icici|sbi|axis bank|kotak|infosys|tcs|wipro|openai|anthropic|chatgpt|claude|gemini|elon|musk|zuckerberg|bezos|nadella|pichai|modi|trump|biden)\b/i

export interface ToneFinding { where: string; rule: string; text: string }

/** Every human-readable string in the spec, with simulator values filled in. */
export function scriptLines(spec: MotionLessonSpec): { where: string; text: string }[] {
  const lines: { where: string; text: string }[] = [{ where: 'title', text: spec.title }, { where: 'summary', text: spec.summary }]
  const visit = (value: unknown, where: string) => {
    if (typeof value === 'string') lines.push({ where, text: value })
    else if (Array.isArray(value)) value.forEach((item, index) => visit(item, `${where}[${index}]`))
    else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) visit(item, `${where}.${key}`)
  }
  spec.scenes.forEach((scene, index) => {
    lines.push({ where: `scenes[${index}].description`, text: scene.description })
    visit(scene.props, `scenes[${index}].props`)
    scene.captions.forEach((caption, captionIndex) => lines.push({ where: `scenes[${index}].captions[${captionIndex}]`, text: caption.text }))
  })
  return lines.map(({ where, text }) => {
    let resolved = text
    try { resolved = resolveText(text, spec.facts) } catch { /* the validator reports unknown facts */ }
    return { where, text: resolved }
  })
}

/** Lint one spec at a tone level. Any finding is a hard reject. */
export function lintTone(spec: MotionLessonSpec, toneLevel: ToneLevel): ToneFinding[] {
  return lintLines(scriptLines(spec), toneLevel)
}

export function lintLines(lines: { where: string; text: string }[], toneLevel: ToneLevel): ToneFinding[] {
  const findings: ToneFinding[] = []
  for (const { where, text } of lines) {
    const flag = (rule: string) => findings.push({ where, rule, text: text.slice(0, 120) })
    if (BLOCKED.some((pattern) => pattern.test(text))) flag('profanity-blocked')
    if (SLURS.some((pattern) => pattern.test(text))) flag('slur-or-protected-group')
    if (SEXUAL.test(text)) flag('sexual-content')
    if (YOU_INSULT.test(text) || YOU_DIRECT.test(text)) flag('insults-the-learner')
    if (REAL_NAMES.test(text)) flag('real-person-or-company')
    if (MILD_RE.test(text) && toneLevel < 2) flag(toneLevel === 0 ? 'profanity-at-clean' : 'profanity-needs-opt-in')
  }
  return findings
}

/** The minimum tone level a script needs (0, 1 or 2), or null when it fails at every level. */
export function requiredToneLevel(spec: MotionLessonSpec): ToneLevel | null {
  for (const level of [0, 1, 2] as ToneLevel[]) if (!lintTone(spec, level).length) return level
  return null
}
