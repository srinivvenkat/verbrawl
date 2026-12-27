import { createRoot } from 'react-dom/client'
import { APP_NAME } from './engine/config'
import { App } from './ui/App'
import { setUpInstall } from './ui/install'
import '@fontsource/lilita-one/latin-400.css'
import '@fontsource/figtree/latin-400.css'
import '@fontsource/figtree/latin-600.css'
import '@fontsource/figtree/latin-800.css'
import './ui/style.css'

document.title = APP_NAME
setUpInstall()
createRoot(document.getElementById('root')!).render(<App />)
