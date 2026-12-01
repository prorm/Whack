// Builds a complete, deterministic A2 outline from the synthetic A2.1/A2.2 fixtures, exactly as the orchestrator
// assembles live parts. No model is involved; tests use it to exercise selection, promotion and the learner course.
import { SYNTHETIC } from '../../../scripts/capx/intelligence/ai/fixtures.mjs'
import { STAGE_CONTRACTS, assembleOutline, planCurriculum } from '../../../scripts/capx/intelligence/ai/stages.mjs'

export function syntheticParts({ role, course, assessments }) {
  const strategy = SYNTHETIC['A2.1'](STAGE_CONTRACTS['A2.1'].buildInput({ role, course, assessments }))
  const plan = planCurriculum({ role, course, assessments })
  const batches = plan.batches.map((batch) => SYNTHETIC['A2.2'](STAGE_CONTRACTS['A2.2'].buildInput({ role, batch, strategy })))
  return { strategy, batches, plan }
}

export function syntheticOutline(context, edit = (outline) => outline) {
  const { strategy, batches } = syntheticParts(context)
  return edit(assembleOutline({ ...context, strategy, batches }))
}

/** Runs the staged A2 contracts through an AI client (fixture or injected live transport) and assembles the result. */
export async function compileOutline(client, context, courseId = 'course-test') {
  const strategy = await client.invoke({ stage: 'A2.1', context, courseId })
  if (strategy.status !== 'succeeded') return { strategy, batches: [], outline: null }
  const plan = planCurriculum(context)
  const batches = []
  for (const batch of plan.batches) batches.push(await client.invoke({ stage: 'A2.2', context: { role: context.role, batch, strategy: strategy.output }, courseId }))
  const outline = batches.every((item) => item.status === 'succeeded') ? assembleOutline({ ...context, strategy: strategy.output, batches: batches.map((item) => item.output) }) : null
  return { strategy, batches, outline }
}
