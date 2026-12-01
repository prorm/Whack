// Data contract for the viral payments reels. A spec is pure data: lines to speak, shots keyed to spoken words, and the
// fresh-number transfer question for the end card. Nothing here imports React or Three, so Node scripts can load it.
export type Speaker = "ravi" | "narrator" | "intern";
export type ReelStyle = "beep_scold" | "crime_beep" | "beep_horror" | "horror_whiplash" | "crime_whiplash" | "ai_cube_beep";
export type SfxKind = "boom" | "klaxon" | "scratch" | "clang" | "ding" | "whoosh";
export type Mood = "alarm" | "proof" | "neutral" | "horror" | "crime";
export type Vec3 = [number, number, number];
export type Tone = "crimson" | "emerald" | "amber" | "cyan" | "white";

/**
 * One spoken line. Markup inside `text`:
 *   [[BEEP:word]]        the word is spoken (so cadence stays natural), then muted and covered by a 1000 Hz tone
 *   [[SAY:shown|spoken]] caption shows `shown`, the voice says `spoken` (₹640 → "six forty")
 *   `code`               caption renders the token in the mono font
 */
export interface Line { speaker: Speaker; text: string }

/** Where an element appears inside its shot: a phrase spoken during the shot, or seconds after the shot starts. */
export interface When { cue?: string; at?: number }

interface ActorBase extends When { pos: Vec3; to?: Vec3; moveDur?: number; rotY?: number; scale?: number }
export type Actor =
  | (ActorBase & { kind: "ravi"; mood?: "rage" | "calm"; action?: "rant" | "point" | "slam" | "shake" | "slap" | "cross"; mug?: boolean; paddle?: string })
  | (ActorBase & { kind: "intern"; mood?: "typing" | "panic" | "happy"; blindfold?: boolean; laptop?: boolean })
  | (ActorBase & { kind: "bot"; mood?: "smug" | "troll" | "shatter"; shatterAt?: When; medal?: string; label?: string })
  | (ActorBase & { kind: "packet"; label: string; color?: Tone; sign?: string; shady?: boolean; hitAt?: When; walk?: boolean })
  | (ActorBase & { kind: "person"; color?: string; cups?: number; zapAt?: When; cuffed?: When })
  | (ActorBase & { kind: "skeleton"; sign: string })
  | (ActorBase & { kind: "db"; label?: string; gate?: string; gateAt?: When; blockColor?: Tone })
  | (ActorBase & { kind: "rack"; explodeAt?: When })
  | (ActorBase & { kind: "vault"; label?: string; fire?: boolean; coinsAt?: When })
  | (ActorBase & { kind: "crowd"; count: number; smashAt?: When })
  | (ActorBase & { kind: "bus"; label: string; driveFrom: number; driveTo: number; driveAt?: When })
  | (ActorBase & { kind: "turret"; label: string; fireAt?: When; target?: Vec3 })
  | (ActorBase & { kind: "bank"; label: string })
  | (ActorBase & { kind: "keys"; label: string })
  | (ActorBase & { kind: "card3d"; label: string; color?: Tone; flyAt?: When })
  | (ActorBase & { kind: "guard"; label: string })
  | (ActorBase & { kind: "confetti"; burstAt?: When })
  | (ActorBase & { kind: "sirens" })
  | (ActorBase & { kind: "model"; label: string; mood?: "ok" | "memorize" | "leak" });

export type Slot = "top" | "mid" | "center";
export type Overlay =
  | (When & { type: "stamp"; text: string; sub?: string; tone: Tone; slot?: Slot; tilt?: number; sfx?: SfxKind })
  | (When & { type: "code"; title: string; lines: string[]; tone?: Tone; mark?: { line: number; tone: Tone; cue?: string; at?: number }[]; slot?: Slot })
  | (When & { type: "ledger"; title: string; rows: { label: string; value: string; tone?: Tone; cue?: string; at?: number }[]; slot?: Slot })
  | (When & { type: "bars"; title: string; values: number[]; cap?: number; max?: number; labels?: string[]; unit?: string; tone?: Tone; overflowLabel?: string; jitter?: boolean; slot?: Slot })
  | (When & { type: "chat"; name: string; bubbles: { text: string; cue?: string; at?: number }[]; status?: string })
  | (When & { type: "chip"; text: string; tone?: Tone; slot?: Slot });

export interface Camera { pos?: Vec3; to?: Vec3; look?: Vec3; lookTo?: Vec3; fov?: number; shake?: number; orbit?: number }

export interface Shot {
  /** First spoken words of the shot. The first shot always starts at 0. */
  cue: string;
  mood?: Mood;
  camera?: Camera;
  actors: Actor[];
  overlays?: Overlay[];
  /** Played as the shot starts. */
  sfx?: SfxKind;
  /** Whip-pan into this shot (fast lateral smear + white flash). */
  whip?: boolean;
}

export interface Transfer { question: string; options: string[]; answerIndex: number; explanation: string }

export type Course = "payments" | "ml";

export interface ViralReelSpec {
  id: string;
  /** Which course the cut belongs to (default payments). Shown in the HUD and the manifest. */
  course?: Course;
  /** Present on a model-drafted reel from the studio: what was asked, of which reel, and which model wrote it. */
  draft?: { baseId: string; mode: "explain" | "change"; part: number | null; request: string; model: string; checks: string[]; notes: string };
  title: string;
  /** Topic id from the brief. */
  conceptId: string;
  /** Concept in app/src/capx/motion/concepts.ts this cut revises, or null when the registry has no such concept yet. */
  registryConcept: string | null;
  misconceptions: string[];
  /** The same misconceptions as registry ids, where the registry names them. */
  registryMisconceptions: string[];
  style: ReelStyle;
  /** 1 = sarcastic. Beeped words are muted and covered: nothing profane is audible or shown. */
  toneLevel: 1;
  lines: Line[];
  shots: Shot[];
  transfer: Transfer;
}

/** One word as it is shown and timed. */
export interface Word { word: string; spoken: string; startSec: number; endSec: number; isBeep: boolean; isCode: boolean; speaker: Speaker; line: number }

/** What generate_reel_audio.mjs writes next to the audio, and what the composition reads. */
export interface ReelAudioMeta {
  id: string;
  mode: "elevenlabs" | "edge" | "sapi" | "placeholder" | "estimate";
  durationSec: number;
  speechEndSec: number;
  hasAudio: boolean;
  voices: Record<string, string>;
  characters: number;
  usd: number;
  generatedAt: string;
}

export interface ReelData { meta: ReelAudioMeta; words: Word[]; rms: number[] }
