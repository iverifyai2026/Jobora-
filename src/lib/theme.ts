import { useEffect, useState } from 'react'

export type ColorTheme = 'light' | 'dark'

/** Local daytime window: light from 07:00 until 19:00, dark otherwise. */
export const DAY_START_HOUR = 7
export const NIGHT_START_HOUR = 19

export function themeForDate(date: Date): ColorTheme {
  const hour = date.getHours()
  return hour >= DAY_START_HOUR && hour < NIGHT_START_HOUR ? 'light' : 'dark'
}

const THEME_COLORS: Record<ColorTheme, string> = {
  light: '#f1f4ec',
  dark: '#07090a',
}

/**
 * Follow the visitor's local clock: light theme during the day, dark at
 * night, re-checked every half minute and whenever the tab regains focus.
 */
export function useDayNightTheme(): ColorTheme {
  const [theme, setTheme] = useState<ColorTheme>(() => themeForDate(new Date()))

  useEffect(() => {
    const sync = () => setTheme(themeForDate(new Date()))
    const timer = window.setInterval(sync, 30_000)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') sync()
    }

    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLORS[theme])
  }, [theme])

  return theme
}
