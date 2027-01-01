import '@fontsource-variable/gemunu-libre/index.css'
import '@fontsource-variable/hanken-grotesk/index.css'
import '@fontsource-variable/noto-sans-sinhala/index.css'
import '@fontsource-variable/noto-sans-tamil/index.css'
import './styles/app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { applyTheme, readPref } from './lib/prefs'

applyTheme(readPref('theme', ['auto', 'light', 'dark'], 'auto'))()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
