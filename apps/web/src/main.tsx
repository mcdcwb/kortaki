import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { wakeUpServer } from './lib/api'
import './index.css'

wakeUpServer()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
