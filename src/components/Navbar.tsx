/**
 * Navbar — minimal monochrome top bar with logo, optional center content
 * (week navigation), theme toggle, and user avatar dropdown.
 *
 * The center section is injected via `children` so desktop and mobile
 * layouts can place different content between the brand and the controls.
 */

import { useState, useRef, useEffect, type ReactNode } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Moon, Sun, ChevronDown, Settings, LogOut } from 'lucide-react'
import { useTheme } from '~/hooks/use-theme'
import { Avatar } from '~/components/Avatar'
import { KluiLogo } from '~/components/KluiLogo'
import { authClient } from '~/lib/auth-client'
import { getConfig } from '~/lib/api-client'
import { buildEndSessionUrl } from '~/lib/klui-auth'
import type { UserDTO } from '~/types/todo'

interface NavbarProps {
  /** Current user, or null when unauthenticated. */
  user: UserDTO | null
  /** Center content (e.g. week navigation on desktop). */
  children?: ReactNode
}

export function Navbar({ user, children }: NavbarProps) {
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!dropdownOpen) return
    const handleClick = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [dropdownOpen])

  const handleSignOut = async () => {
    await authClient.signOut()
    // Drop all cached queries so the next user never sees stale data.
    queryClient.clear()

    // Fetch config explicitly — the useQuery cache may not have resolved
    // yet when the user clicks sign-out.
    let kluiAuthEnabled = false
    let kluiAuthIssuer: string | null = null
    try {
      const config = await queryClient.fetchQuery({
        queryKey: ['config'],
        queryFn: getConfig,
        staleTime: 10_000,
      })
      kluiAuthEnabled = config.kluiAuthEnabled
      kluiAuthIssuer = config.kluiAuthIssuer
    } catch {
      // Config fetch failed — fall through to local redirect.
    }

    // When Klui Auth SSO is enabled, also terminate the SSO session.
    if (kluiAuthEnabled && kluiAuthIssuer) {
      const postLogoutRedirect = `${window.location.origin}/login`
      window.location.href = buildEndSessionUrl(
        kluiAuthIssuer,
        postLogoutRedirect,
      )
      return
    }

    navigate({ to: '/login' })
  }

  return (
    <header className="sticky top-0 z-40 shrink-0 border-b border-[var(--color-border)] bg-[var(--color-bg)]/80 backdrop-blur-md">
      <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
        {/* Left: logo */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <Link
            to="/"
            className="flex items-center gap-2 hover:opacity-80 transition-opacity shrink-0"
          >
            <KluiLogo height={22} showSuffix />
          </Link>
        </div>

        {/* Center: injected content (week nav on desktop) */}
        {children && (
          <div className="flex items-center justify-center flex-1 min-w-0">
            {children}
          </div>
        )}

        {/* Right: theme toggle + user menu */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-lg p-2 text-[var(--color-fg-muted)] hover:text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          {user && (
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setDropdownOpen((o) => !o)}
                className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-[var(--color-surface-raised)] transition-colors"
                aria-expanded={dropdownOpen}
                aria-haspopup="menu"
              >
                <Avatar
                  userId={user.id}
                  name={user.name}
                  email={user.email}
                  image={user.image}
                  size={28}
                />
                <ChevronDown
                  size={14}
                  className={`text-[var(--color-muted)] transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {dropdownOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-1 w-52 rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-surface)] py-1.5 shadow-xl"
                >
                  <div className="border-b border-[var(--color-border)] px-4 py-2.5 mb-1">
                    <p className="text-sm font-medium text-[var(--color-fg)] truncate">
                      {user.name}
                    </p>
                    <p className="text-xs text-[var(--color-muted)] truncate">
                      {user.email}
                    </p>
                  </div>
                  <Link
                    to="/settings"
                    onClick={() => setDropdownOpen(false)}
                    role="menuitem"
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
                  >
                    <Settings size={15} />
                    Settings & API Keys
                  </Link>
                  <div className="my-1 border-t border-[var(--color-border)]" />
                  <button
                    type="button"
                    onClick={handleSignOut}
                    role="menuitem"
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
                  >
                    <LogOut size={15} />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
