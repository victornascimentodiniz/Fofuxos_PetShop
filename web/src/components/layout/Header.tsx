
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import {
  Menu,
  CalendarDays,
  UserRound,
  LogOut,
  LoaderCircle,
} from 'lucide-react'

import {
  useLocation,
  useNavigate,
} from 'react-router-dom'

import { navigation } from '../../constants/navigation'

import { useAuth } from '../../hooks/useAuth'

import { roleLabels } from '../../types/auth'

import './logout-confirm.css'

interface HeaderProps {
  onMenuClick: () => void
}

export default function Header({
  onMenuClick,
}: HeaderProps) {
  const location = useLocation()
  const navigate = useNavigate()

  const { user, logout } = useAuth()

  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState('')
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false)
  const cancelLogoutRef = useRef<HTMLButtonElement>(null)
  const logoutTriggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!confirmLogoutOpen) return

    cancelLogoutRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !leaving) {
        event.preventDefault()
        setConfirmLogoutOpen(false)
        setError('')
        logoutTriggerRef.current?.focus()
      }
      if (event.key === 'Tab') {
        const cancelButton = cancelLogoutRef.current
        const confirmButton = document.getElementById('fx-logout-confirm-button')
        if (!cancelButton || !confirmButton) return
        if (event.shiftKey && document.activeElement === cancelButton) {
          event.preventDefault()
          confirmButton.focus()
        } else if (!event.shiftKey && document.activeElement === confirmButton) {
          event.preventDefault()
          cancelButton.focus()
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [confirmLogoutOpen, leaving])

  function closeLogoutConfirmation() {
    if (leaving) return
    setConfirmLogoutOpen(false)
    setError('')
    logoutTriggerRef.current?.focus()
  }

  const currentPage = navigation
    .flatMap((group) => group.items)
    .find((item) => item.path === location.pathname)

  const formattedDate = new Intl.DateTimeFormat(
    'pt-BR',
    {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }
  ).format(new Date())

  async function handleLogout() {
    if (leaving) return

    setLeaving(true)
    setError('')

    try {
      await logout()

      setConfirmLogoutOpen(false)
      navigate('/login', { replace: true })
    } catch {
      setError(
        'Não foi possível sair. Tente novamente.'
      )
    } finally {
      setLeaving(false)
    }
  }

  return (
    <>
    <header className="sticky top-0 z-30 border-b border-gray-200 bg-white">

      <div className="flex h-20 items-center justify-between gap-4 px-4 md:px-7">

        <div className="flex items-center gap-3">

          <button
            type="button"
            onClick={onMenuClick}
            className="rounded-lg p-2 text-gray-600 hover:bg-gray-100 lg:hidden"
            aria-label="Abrir menu"
          >
            <Menu size={24} />
          </button>

          <div>

            <p className="text-xs text-gray-400">
              Fofuxos Gestão
            </p>

            <p className="mt-1 text-sm font-semibold text-brand-dark">
              {currentPage?.label ??
                'Página administrativa'}
            </p>

          </div>

        </div>

        <div className="flex items-center gap-3 md:gap-5">

          <div className="hidden items-center gap-2 text-sm text-gray-500 xl:flex">

            <CalendarDays size={17} />

            <span>{formattedDate}</span>

          </div>

          <div className="hidden h-9 w-px bg-gray-200 xl:block" />

          <div className="flex items-center gap-3">

            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-primary-light text-brand-primary">

              <UserRound size={20} />

            </div>

            <div className="hidden sm:block">

              <p className="text-sm font-semibold text-brand-dark">
                {user?.name ?? 'Usuário'}
              </p>

              <p className="text-xs text-gray-400">
                {user ? roleLabels[user.role] : ''}
              </p>

            </div>

          </div>

          <div className="h-9 w-px bg-gray-200" />

          <button
            ref={logoutTriggerRef}
            type="button"
            onClick={() => {
              setError('')
              setConfirmLogoutOpen(true)
            }}
            disabled={leaving}
            title="Sair do sistema"
            aria-label="Sair do sistema"
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-red-500 transition-colors hover:bg-red-50 disabled:opacity-60"
          >

            {leaving ? (
              <LoaderCircle
                size={20}
                className="animate-spin"
              />
            ) : (
              <LogOut size={20} />
            )}

            <span className="hidden md:inline">
              {leaving ? 'Saindo...' : 'Sair'}
            </span>

          </button>

        </div>

      </div>

    </header>

    {confirmLogoutOpen && createPortal(
      <div
        className="fx-logout-overlay"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            closeLogoutConfirmation()
          }
        }}
      >
        <div
          className="fx-logout-dialog"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="fx-logout-title"
          aria-describedby="fx-logout-description"
        >
          <div className="fx-logout-icon" aria-hidden="true">
            <LogOut size={24} />
          </div>

          <h2 id="fx-logout-title">Sair do Fofuxos?</h2>
          <p id="fx-logout-description">
            Tem certeza de que deseja sair do sistema?
            Você precisará entrar novamente para continuar.
          </p>

          {error && (
            <p className="fx-logout-error" role="alert">{error}</p>
          )}

          <div className="fx-logout-actions">
            <button
              ref={cancelLogoutRef}
              className="fx-logout-cancel"
              type="button"
              disabled={leaving}
              onClick={closeLogoutConfirmation}
            >
              Cancelar
            </button>
            <button
              id="fx-logout-confirm-button"
              className="fx-logout-confirm"
              type="button"
              disabled={leaving}
              onClick={() => void handleLogout()}
            >
              {leaving
                ? <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />
                : <LogOut size={18} aria-hidden="true" />}
              <span>{leaving ? 'Saindo...' : 'Sim, sair'}</span>
            </button>
          </div>
        </div>
      </div>,
      document.body
    )}
    </>
  )
}
