import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import VersionNotice from './versionNotice.jsx'
import { initAuthKeyboard } from './authKeyboard.js'
import { initFormKeyboard } from './formKeyboard.js'
import { initCapacitorShell } from './capacitorShell.js'
import { applyStoredTextSize } from './textSize.js'

applyStoredTextSize()
void initAuthKeyboard()
void initFormKeyboard()
void initCapacitorShell()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
    <VersionNotice />
  </StrictMode>,
)
