import { useEffect } from 'react'
import type { ReactNode } from 'react'
import MapScreen from './MapScreen'
import AdminPage from './pages/AdminPage'
import AuthCallbackPage from './pages/AuthCallbackPage'
import AuthPage from './pages/AuthPage'
import DashboardPage from './pages/DashboardPage'
import PasswordResetPage from './pages/PasswordResetPage'
import SitePage from './pages/SitePage'
import { useAuth } from './lib/auth'
import { useRouter } from './lib/router'
import { applyPageMeta } from './lib/seo'

function RouteLoading({ label }: { label: string }) {
  return (
    <div className="route-loading" role="status">
      <span className="auth-spinner auth-spinner-lg" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

function RedirectTo({ to }: { to: string }) {
  const { navigate } = useRouter()
  useEffect(() => {
    navigate(to, { replace: true })
  }, [to, navigate])
  return <RouteLoading label="Taking you back…" />
}

/** Only a signed-in visitor reaches the account pages. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { session, ready } = useAuth()
  const { navigate } = useRouter()

  useEffect(() => {
    if (ready && !session) navigate('/login?next=onboarding', { replace: true })
  }, [ready, session, navigate])

  if (!ready || !session) return <RouteLoading label="Checking your session…" />
  return <>{children}</>
}

export default function App() {
  const { path } = useRouter()
  const { session, ready } = useAuth()

  // Each page has its own title, description and canonical address. The Worker
  // sends them with the first HTML; this keeps them right after a click.
  useEffect(() => {
    applyPageMeta(path)
  }, [path])

  if (path === '/login' || path === '/signup') {
    if (!ready) return <RouteLoading label="Loading Jobora…" />
    if (session) return <RedirectTo to="/home" />
    return <AuthPage mode={path === '/signup' ? 'signup' : 'signin'} />
  }

  if (path === '/forgot-password') return <PasswordResetPage mode="request" />
  if (path === '/reset-password') return <PasswordResetPage mode="update" />
  if (path === '/auth/callback') return <AuthCallbackPage />

  // Old addresses redirect to the page that replaced them. A full page load is
  // answered by the Worker with a 301 before the app runs.
  if (path === '/about') return <RedirectTo to="/aboutus" />
  if (path === '/how-it-works') return <RedirectTo to="/howitworks" />
  if (path === '/map' || path === '/index.html') return <RedirectTo to="/home" />
  if (path === '/list') return <RedirectTo to="/lists" />

  if (path === '/howitworks') return <SitePage slug="how-it-works" />
  if (path === '/aboutus') return <SitePage slug="about" />
  if (path === '/blog') return <SitePage slug="blog" />
  if (path === '/pricing') return <SitePage slug="pricing" />
  if (path === '/privacy') return <SitePage slug="privacy" />
  if (path === '/terms') return <SitePage slug="terms" />

  // Old links to the post-sign-up page land on the dashboard.
  if (path === '/onboarding') return <RedirectTo to="/dashboard" />

  if (path === '/dashboard') {
    return (
      <RequireAuth>
        <DashboardPage />
      </RequireAuth>
    )
  }

  // The article editor. The page checks the account, and the database checks it
  // again on every write.
  if (path === '/admin' || path === '/admin/articles') {
    return (
      <RequireAuth>
        <AdminPage />
      </RequireAuth>
    )
  }

  // /home is the map, and /lists is the same map with the job list open.
  return <MapScreen />
}
