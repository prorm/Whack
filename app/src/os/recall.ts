import { DAY } from '../flux/memory.ts'

// FSRS-6 default weights and equations. A single-choice check supplies Good or Again.
// https://github.com/open-spaced-repetition/awesome-fsrs/wiki/The-Algorithm/5bf70e459e45152d40988c670fa7c4625b5e8577
const weights = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796,
  1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542] as const
const factor = 0.9 ** (-1 / weights[20]) - 1
const initialDifficulty = (grade: number) => weights[4] - Math.expm1(weights[5] * (grade - 1))

export type RecallCard = { stability: number; difficulty: number; lastAt: number; dueAt: number }

export function recall(previous: RecallCard | undefined, correct: boolean, now: number): RecallCard {
  const grade = correct ? 3 : 1
  let stability: number = weights[grade - 1]
  let difficulty = initialDifficulty(grade)
  if (previous) {
    const elapsed = Math.max(0, (now - previous.lastAt) / DAY)
    const old = previous.stability
    const retrievability = (1 + factor * elapsed / old) ** -weights[20]
    const damped = previous.difficulty - weights[6] * (grade - 3) * (10 - previous.difficulty) / 9
    difficulty = weights[7] * initialDifficulty(4) + (1 - weights[7]) * damped
    if (elapsed < 1) {
      const growth = Math.exp(weights[17] * (grade - 3 + weights[18])) * old ** -weights[19]
      stability = old * (correct ? Math.max(1, growth) : growth)
    } else if (correct) {
      const growth = Math.exp(weights[8]) * (11 - previous.difficulty) * old ** -weights[9] *
        Math.expm1(weights[10] * (1 - retrievability))
      stability = old * (1 + growth)
    } else {
      const lapse = weights[11] * previous.difficulty ** -weights[12] * ((old + 1) ** weights[13] - 1) *
        Math.exp(weights[14] * (1 - retrievability))
      stability = Math.min(old, lapse)
    }
  }
  stability = Math.max(0.001, stability)
  difficulty = Math.max(1, Math.min(10, difficulty))
  // The forgetting curve reaches the 90% target at S days. Round to whole review days.
  const interval = correct ? Math.max(1, Math.round(stability)) : 1
  return { stability, difficulty, lastAt: now, dueAt: now + interval * DAY }
}
