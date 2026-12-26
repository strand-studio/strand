import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import './styles/brand.css'
import './styles/controls.css'
import './styles/dark.css'
import { BrowserRouter } from 'react-router'
import { readStoredLanguage } from './i18n/languages'
import { activateLanguage } from './i18n/runtime'

void activateLanguage(readStoredLanguage()).finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </React.StrictMode>
  )
})
