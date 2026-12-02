import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const url = new URL(location.href)
// A demo flag anywhere in the address (`/?demo#/home` or `#/home?demo`) turns on the presenter's demo mode for this
// device, so it survives clicking around the top bar. "Reset Paylane progress" in the Demo menu is unaffected.
if (url.searchParams.has('demo') || new URLSearchParams(url.hash.split('?')[1]).has('demo')) {
  try { localStorage.setItem('capable:demo', '1') } catch { /* private mode */ }
}
if (new URLSearchParams(url.hash.split('?')[1]).get('demo') === 'aarav') url.searchParams.set('demo', 'aarav')
if (url.searchParams.get('demo') === 'aarav') {
  if (!url.hash || url.hash === '#/') url.hash = '/demand?moment=1'
  history.replaceState(history.state, '', url)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
