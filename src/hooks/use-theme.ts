/**
 * Theme hook — dark/light mode toggle persisted in localStorage.
 *
 * Dark is the default. The `dark` class on `document.documentElement`
 * drives all CSS variable overrides. The initial theme is read from
 * localStorage (key: `klui-theme`) and applied before first paint via
 * an inline script in the root route.
 */

import { useCallback, useEffect, useState } from 'react'

const STORAGE_KEY = 'klui-theme'

type Theme = 'dark' | 'light'

function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'dark'
  const stored = window.localStorage.getItem(STORAGE_KEY)
  if (stored === 'light' || stored === 'dark') return stored
  return 'dark'
}

function applyTheme(theme: Theme): void {
  const root = document.documentElement
  if (theme === 'dark') {
    root.classList.add('dark')
  } else {
    root.classList.remove('dark')
  }
}

/**
 * Returns the current theme and a toggle function.
 * Persists to localStorage and updates `document.documentElement.classList`.
 */
export function useTheme(): { theme: Theme; toggleTheme: () => void } {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)

  useEffect(() => {
    applyTheme(theme)
    window.localStorage.setItem(STORAGE_KEY, theme)
  }, [theme])

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
  }, [])

  return { theme, toggleTheme }
}

/**
 * Inline script string for injection into `<head>` to prevent FOUC.
 * Reads localStorage and applies the `dark` class before first paint.
 */
export const themeInitScript = `(function(){try{var t=localStorage.getItem('${STORAGE_KEY}');if(t==='light'){document.documentElement.classList.remove('dark')}}catch(e){}})()`
