import { stat } from 'node:fs/promises'

const entry = new URL('../intelligence/index.mjs', import.meta.url)
const services = ['getRole', 'getPublishedCourse', 'listRoles', 'listPublishedCourses', 'getPendingGates', 'decideGate', 'getUnitCheckpoint']
export const intelligenceRoutes = [
  ['GET', '/roles'], ['GET', '/roles/:id'], ['GET', '/courses'], ['GET', '/courses/:id'],
  ['GET', '/employer/roles/:id/diff'], ['GET', '/employer/roles/:id/assessment-preview'],
  ['POST', '/employer/roles'], ...['compile', 'confirm', 'update', 'generate'].map((action) => ['POST', `/employer/roles/:id/${action}`]),
  ...['pipelines', 'runs', 'resources', 'budget', 'gates', 'source-health'].map((section) => ['GET', `/admin/${section}`]),
  ['POST', '/admin/pipelines/:id/action'], ['POST', '/admin/resources/:id/action'],
  ['POST', '/admin/gates/:id/decision'], ['POST', '/admin/settings'], ['POST', '/coach/ask'],
]

export async function discoverIntelligence() {
  let info
  try { info = await stat(entry) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  if (!info.isFile()) throw new Error('Intelligence entry is not a file.')
  const module = await import(entry.href)
  if (typeof module.registerIntelligence !== 'function') throw new Error('Intelligence must export registerIntelligence(ctx).')
  return module.registerIntelligence
}

export async function installIntelligence(register, ctx) {
  const result = await register(ctx)
  const exposed = result?.intelligenceServices ?? result
  if (services.some((name) => typeof exposed?.[name] !== 'function')) {
    throw new Error('Intelligence did not return the required server services.')
  }
  return exposed
}
