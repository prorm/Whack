import type { ComponentType } from 'react'
import type { FeatureProps } from './contract'

interface IntelligenceEntry {
  EmployerDashboard: ComponentType<FeatureProps>
  AdminDashboard: ComponentType<FeatureProps>
  EmployerCompiler?: ComponentType<FeatureProps>
}

const entries = import.meta.glob<Partial<IntelligenceEntry>>('../intelligence/entry.tsx')

export async function loadIntelligence(): Promise<IntelligenceEntry | null> {
  const load = entries['../intelligence/entry.tsx']
  if (!load) return null
  const module = await load()
  const component = (value: unknown) => typeof value === 'function' || (!!value && typeof value === 'object' && '$$typeof' in value)
  if (!component(module.EmployerDashboard) || !component(module.AdminDashboard)
    || (module.EmployerCompiler !== undefined && !component(module.EmployerCompiler))) {
    throw new Error('The intelligence UI does not expose the required dashboards.')
  }
  return module as IntelligenceEntry
}
