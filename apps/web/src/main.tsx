import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { wakeUpServer } from './lib/api'
import { startThemeSync } from './lib/theme'
import './index.css'

wakeUpServer()
// "Automático" follows the phone even on screens that don't show the theme option
startThemeSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
