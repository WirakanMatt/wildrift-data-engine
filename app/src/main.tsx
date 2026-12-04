import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const base = new URL(import.meta.env.BASE_URL, document.baseURI)
  void navigator.serviceWorker.register(new URL('sw.js', base)).catch((error) => {
    console.warn('Offline setup failed', error)
  })
}
