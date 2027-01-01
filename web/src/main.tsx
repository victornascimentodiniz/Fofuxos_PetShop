import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/fofuxos-dark.css'
import './styles/fofuxos-polish.css'
import './styles/fofuxos-design-system.css'
import './styles/fofuxos-dark-global.css'
import './styles/fofuxos-modals-dark-20-28.css'
import './styles/fofuxos-permissions-20-29.css'
import './styles/fofuxos-modal-layout-20-30.css'

// Restaura a preferência antes da montagem do React.
try {
  document.documentElement.classList.toggle('dark', localStorage.getItem('fofuxos-theme') === 'dark')
} catch {
  // Caso o armazenamento do navegador esteja indisponível, usa o tema claro.
}
import App from './App.tsx'
import DiagnosticBoundary from './DiagnosticBoundary'
import { startDiagnostics } from './services/diagnostics'
startDiagnostics()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DiagnosticBoundary><App /></DiagnosticBoundary>
  </StrictMode>,
)
