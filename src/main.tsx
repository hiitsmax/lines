import { createRoot } from 'react-dom/client'
import '@fontsource/barlow/400.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import '@fontsource/barlow-condensed/500.css'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/selawik/300.css'
import '@fontsource/selawik/600.css'
import '@fontsource/selawik/700.css'
import '@fontsource/big-shoulders-display/600'
import '@fontsource/big-shoulders-display/700'
import '@fontsource/big-shoulders-display/800'
import '@fontsource-variable/inter-tight'
import '@fontsource-variable/bricolage-grotesque'
import './styles.css'
import './mobile.css'
import { hydrate, reader } from './storage.ts'
// The data come from Lines' local server (or, in demo mode, from src/data.ts) before the app and model.ts load.
const root = document.getElementById('root')!
hydrate().then(() => import('./App.tsx')).then(({ default: App }) => createRoot(root).render(<App />), e => {
  if (reader) { root.textContent = 'Lines non è raggiungibile. Controlla che il Mac sia acceso e Tailscale connesso, poi ricarica.'; return }
  root.textContent = `Lines' server does not answer (${e.message}). Start it with npm run server, or try npm run demo`
})
