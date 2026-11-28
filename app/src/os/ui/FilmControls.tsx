import { useEffect } from 'react'
import { demoActive, filmMoment, MOMENTS, momentRoute } from '../aarav'
import { jumpMoment } from '../store'

export function FilmControls() {
  const active = demoActive()
  const moment = filmMoment()
  function jump(n: number, reset = false) {
    jumpMoment(n, reset)
    location.hash = '/' + momentRoute(n) + '?demo=aarav&moment=' + n
  }
  useEffect(() => {
    if (!active) return
    function key(event: KeyboardEvent) {
      if (event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select'))) return
      if (/^[1-5]$/.test(event.key)) jump(Number(event.key))
      else if (event.key.toLowerCase() === 'r') jump(1, true)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [active])
  if (!active) return null
  return <nav className="os-film os-chips" aria-label="Aarav film moments"><strong>DEMO</strong>
    {MOMENTS.map((title, i) => <button key={title} className="os-pick" aria-pressed={moment === i + 1} onClick={() => jump(i + 1)}>{i + 1} · {title}</button>)}
    <button className="os-pick" onClick={() => jump(1, true)}>R · Reset</button></nav>
}