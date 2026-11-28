// The FLUX Learn course registry. Each bundle is a self-contained course: its lessons, experiment goals,
// narration lines + durations, and training generator. The lesson player and course map read the right bundle
// from here, so a second course needs no route changes — it is addressed by ?course= and unique lesson ids.
import { COURSE, GOALS, LESSONS, LINES, trainSet, type Lesson, type Problem } from './course.ts'
import { COURSE_PAY, GOALS_PAY, LESSONS_PAY, LINES_PAY, trainSetPay } from './course2.ts'
import SOLAR_VO from './vo.json'
import PAY_VO from './vo_pay.json'

export interface CourseBundle {
  id: string
  course: { id: string; title: string; subtitle: string; job: string }
  lessons: Lesson[]
  /** Experiment (play-step) goals, keyed by the goal id a play step names. */
  goals: Record<string, (s: Record<string, number>) => boolean>
  /** Narration text and recorded/estimated durations, keyed by line id. */
  lines: Record<string, string>
  durations: Record<string, number>
  /** Per-word timings for karaoke captions, keyed by line id (present once ElevenLabs TTS has run). */
  words?: Record<string, { w: string; t0: number; t1: number }[]>
  /** Seeded fresh training problems for a train step's generator. */
  train: (gen: string, seed: number, count: number) => Problem[]
  /** Solar has a guided job ticket and a project; payments proves itself in CodeLab. */
  hasProject: boolean
}

const durs = (vo: unknown) => (vo as { durations: Record<string, number> }).durations
const wordsOf = (vo: unknown) => (vo as { words?: CourseBundle['words'] }).words

export const COURSES: CourseBundle[] = [
  { id: COURSE.id, course: COURSE, lessons: LESSONS, goals: GOALS, lines: LINES, durations: durs(SOLAR_VO), words: wordsOf(SOLAR_VO), train: trainSet as CourseBundle['train'], hasProject: true },
  { id: COURSE_PAY.id, course: COURSE_PAY, lessons: LESSONS_PAY, goals: GOALS_PAY, lines: LINES_PAY, durations: durs(PAY_VO), words: wordsOf(PAY_VO), train: trainSetPay as CourseBundle['train'], hasProject: false },
]

export const DEFAULT_COURSE = COURSES[0]
export const courseById = (id: string | null | undefined): CourseBundle => COURSES.find((c) => c.id === id) ?? DEFAULT_COURSE
export const allLessons: Lesson[] = COURSES.flatMap((c) => c.lessons)
export const lessonOf = (id: string): Lesson | undefined => allLessons.find((l) => l.id === id)
export const bundleOfLesson = (id: string): CourseBundle => COURSES.find((c) => c.lessons.some((l) => l.id === id)) ?? DEFAULT_COURSE
