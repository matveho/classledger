import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './style.css'
import type { LedgerApi } from '../../shared/model'
declare global {
  interface Window {
    ledger: LedgerApi
  }
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
