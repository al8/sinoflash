import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App.tsx'
import { requestPersistentStorage } from './db/db.ts'
import './index.css'
import { rlog } from './lib/remoteLog.ts'

// Keep the library and history from being evicted by the browser.
void requestPersistentStorage()

// Phone diagnostics (LAN build only): page loads, navigation, visibility and errors.
rlog(`page ${location.pathname} · ${navigator.userAgent}`)
addEventListener('popstate', () => rlog(`page ${location.pathname}`))
document.addEventListener('visibilitychange', () => rlog(`visibility ${document.visibilityState}`))
addEventListener('error', (e) => rlog(`error ${e.message}`))
addEventListener('unhandledrejection', (e) => rlog(`unhandled ${String(e.reason)}`))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
