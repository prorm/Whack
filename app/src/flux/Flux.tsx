// FLUX views the product routes to: story episodes, revision reels and the Field Scars studio and review queue.
import { SolarEpisode } from './Episode'
import { PayEpisode } from './PayLab'
import { BlueprintEpisode } from './BlueprintEpisode'
import type { Blueprint } from './blueprint'
import EV from './blueprints/ev_charger.json'
import { Queue } from './Queue'
import { Reels } from './Reels'
import { Studio } from './Studio'
import { Chrome } from '../Chrome'
import './flux.css'

const VIEWS = { solar: SolarEpisode, pay: PayEpisode, reels: Reels, studio: Studio, queue: Queue, ev: () => <BlueprintEpisode bp={EV as unknown as Blueprint} /> }
export function Flux({ view }: { view: keyof typeof VIEWS }) {
  const View = VIEWS[view]
  if (view === 'reels') return <div className="fx-root fx-revise" lang="en">
    <Chrome />
    <main id="sp-main" className="fx-revise-main" tabIndex={-1}>
      <h1 className="fx-revise-title">Revise</h1>
      <View />
    </main>
  </div>
  // Field Scar studio and review queue live inside the product shell, like every other page
  if (view === 'studio' || view === 'queue') return <div className="fx-root" lang="en">
    <Chrome />
    <main id="sp-main" tabIndex={-1}><View /></main>
    <div className="fx-grain" aria-hidden="true" />
  </div>
  return <div className="fx-root"><View /><div className="fx-grain" aria-hidden="true" /></div>
}
