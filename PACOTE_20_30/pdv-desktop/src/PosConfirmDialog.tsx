import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, ShieldCheck, X } from 'lucide-react'

type Props = {
  open: boolean
  title: string
  description: string
  summary?: string
  warning?: string
  confirmText?: string
  cancelText?: string
  intent?: 'payment' | 'warning' | 'success'
  busy?: boolean
  dark?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Confirmação visual local. Nunca dispara uma operação sem o clique do operador. */
export default function PosConfirmDialog({ open, title, description, summary, warning, confirmText = 'Confirmar', cancelText = 'Voltar', intent = 'payment', busy = false, dark, onConfirm, onCancel }: Props) {
  const titleId = useId()
  const textId = useId()
  const focusRef = useRef<HTMLButtonElement>(null)
  const darkMode = dark ?? (typeof document !== 'undefined' && !!document.querySelector('.stitch-workspace.stitch-dark'))

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const timeoutId = window.setTimeout(() => focusRef.current?.focus(), 0)
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) { event.preventDefault(); onCancel() }
    }
    window.addEventListener('keydown', onKey)
    return () => { window.clearTimeout(timeoutId); window.removeEventListener('keydown', onKey); previous?.focus() }
  }, [open, busy, onCancel])

  if (!open) return null
  return createPortal(
    <div className={'fofuxos-confirm-overlay' + (darkMode ? ' fofuxos-confirm-dark' : '')} onMouseDown={event => { if (event.target === event.currentTarget && !busy) onCancel() }}>
      <section className={'fofuxos-confirm-card fofuxos-confirm-' + intent} role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={textId}>
        <div className="fofuxos-confirm-heading">
          <span className="fofuxos-confirm-symbol">{intent === 'warning' ? <AlertTriangle size={25}/> : intent === 'success' ? <CheckCircle2 size={25}/> : <ShieldCheck size={25}/>}</span>
          <button type="button" className="fofuxos-confirm-x" aria-label="Fechar confirmação" disabled={busy} onClick={onCancel}><X size={19}/></button>
        </div>
        <h2 id={titleId}>{title}</h2>
        {summary && <div className="fofuxos-confirm-summary">{summary}</div>}
        <p id={textId}>{description}</p>
        {warning && <div className="fofuxos-confirm-advisory"><AlertTriangle size={17}/><span>{warning}</span></div>}
        <div className="fofuxos-confirm-actions">
          <button type="button" className="fofuxos-confirm-cancel" disabled={busy} onClick={onCancel}>{cancelText}</button>
          <button type="button" ref={focusRef} className="fofuxos-confirm-approve" disabled={busy} onClick={onConfirm}>{busy ? 'Processando...' : confirmText}</button>
        </div>
      </section>
    </div>, document.body
  )
}
