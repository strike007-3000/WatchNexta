import { MotionConfig } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/bricolage-grotesque/standard.css'
import '@fontsource-variable/instrument-sans'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './index.css'
import displayFont from '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-standard-normal.woff2?url'
import App from './App'
import { ProfileGate } from './components/Profiles'

// Start the headline font now rather than when the first headline renders, so it swaps in sooner.
document.head.append(Object.assign(document.createElement('link'), { rel: 'preload', as: 'font', type: 'font/woff2', href: displayFont, crossOrigin: 'anonymous' }))

createRoot(document.getElementById('root')!).render(<StrictMode><MotionConfig reducedMotion="user"><ProfileGate>{me => <App me={me} />}</ProfileGate></MotionConfig></StrictMode>)
