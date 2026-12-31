import { lazy, StrictMode, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import 'bootstrap-icons/font/bootstrap-icons.css'
import App from './App'
import './styles.css'

const Admin = lazy(() => import('./Admin'))

function Raiz() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const f = () => setHash(location.hash)
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  return hash === '#/admin' ? <Suspense fallback={<p>Cargando…</p>}><Admin /></Suspense> : <App />
}

createRoot(document.getElementById('root')!).render(<StrictMode><Raiz /></StrictMode>)
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js')
