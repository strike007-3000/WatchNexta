import { MotionConfig } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/bricolage-grotesque/standard.css'
import '@fontsource-variable/instrument-sans'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './index.css'
import App from './App'
import { ProfileGate } from './components/Profiles'

createRoot(document.getElementById('root')!).render(<StrictMode><MotionConfig reducedMotion="user"><ProfileGate>{me => <App me={me} />}</ProfileGate></MotionConfig></StrictMode>)
