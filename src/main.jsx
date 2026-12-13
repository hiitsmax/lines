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
import { hydrate } from './storage.js'
// The data come from Lines' local server (or, in demo mode, from src/data.js) before the app and model.js load.
const root = document.getElementById('root')
hydrate().then(() => import('./App.jsx')).then(({ default: App }) => createRoot(root).render(<App />), e => {
  root.textContent = `Lines' server does not answer (${e.message}). Start it with npm run server, or try npm run demo`
})
