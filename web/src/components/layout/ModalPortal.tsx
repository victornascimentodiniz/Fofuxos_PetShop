import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface ModalPortalProps {
  children: ReactNode
  scope?: string
  priority?: 'normal' | 'child'
}

/** Escape the workspace's animated and isolated stacking context.
 * Preserve page theme/selectors without creating a new stacking context.
 */
export default function ModalPortal({ children, scope = '', priority = 'normal' }: ModalPortalProps) {
  return createPortal(
    <div className={`fx-modal-host fofuxos-workspace ${scope}`} data-priority={priority}>
      {children}
    </div>,
    document.body,
  )
}
