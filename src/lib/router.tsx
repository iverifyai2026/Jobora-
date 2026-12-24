import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

type RouterValue = {
  /** Pathname only, normalised ("/", "/login"). */
  path: string
  search: URLSearchParams
  navigate: (to: string, options?: { replace?: boolean }) => void
}

const RouterContext = createContext<RouterValue | null>(null)

function normalisePath(): string {
  return (window.location.pathname.replace(/\/+$/, '') || '/').toLowerCase()
}

/**
 * A very small history router. Jobora is a single-page app with a map and a
 * handful of auth routes, so this keeps deep links such as /signup working
 * (the Worker serves index.html for every path) without a routing dependency.
 */
export function RouterProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState(() => ({
    path: normalisePath(),
    search: new URLSearchParams(window.location.search),
  }))

  useEffect(() => {
    const onPopState = () => {
      setRoute({ path: normalisePath(), search: new URLSearchParams(window.location.search) })
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    const url = new URL(to, window.location.origin)
    if (options?.replace) window.history.replaceState({}, '', url)
    else window.history.pushState({}, '', url)
    setRoute({ path: normalisePath(), search: new URLSearchParams(url.search) })
    window.scrollTo({ top: 0 })
  }, [])

  const value = useMemo<RouterValue>(
    () => ({ path: route.path, search: route.search, navigate }),
    [route.path, route.search, navigate],
  )

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>
}

export function useRouter(): RouterValue {
  const value = useContext(RouterContext)
  if (!value) throw new Error('useRouter must be used inside RouterProvider')
  return value
}
