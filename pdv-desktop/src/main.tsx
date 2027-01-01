import React from 'react'
import {createRoot} from 'react-dom/client'
import App from './App'
import { DiagnosticBoundary,startDiagnostics } from './diagnostics'
startDiagnostics()
import './style.css'
import './fofuxos-theme-audit.css'
createRoot(document.getElementById('root')!).render(<React.StrictMode><DiagnosticBoundary><App/></DiagnosticBoundary></React.StrictMode>)
