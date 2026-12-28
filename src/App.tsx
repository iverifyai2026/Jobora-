import { useEffect } from 'react'
import type { ReactNode } from 'react'
import MapScreen from './MapScreen'
import AdminPage from './pages/AdminPage'
import AuthCallbackPage from './pages/AuthCallbackPage'
import AuthPage from './pages/AuthPage'
import BlogPostPage from './pages/BlogPostPage'
import CityJobsPage from './pages/CityJobsPage'
import DashboardPage from './pages/DashboardPage'
import FilterJobsPage from './pages/FilterJobsPage'
import JobPage from './pages/JobPage'
import JobsHomePage from './pages/JobsHomePage'
import NotFoundPage from './pages/NotFoundPage'
import PasswordResetPage from './pages/PasswordResetPage'
import SitePage from './pages/SitePage'
import ToolPage, { ToolsIndexPage } from './pages/ToolsPage'
import { useAuth } from './lib/auth'
import { cityPageForPath } from './lib/cityPages'
import { filterPageForPath } from './lib/filterPages'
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

  // Free work tools: the index and one page per tool.
  if (path === '/tools') return <ToolsIndexPage />
  if (path.startsWith('/tools/')) return <ToolPage slug={path.slice('/tools/'.length)} />

  // One page per job: /job/<id>. The ID keeps its case, so read it from the
  // raw address rather than the lower-cased route path.
  if (path.startsWith('/job/')) {
    const raw = window.location.pathname.replace(/\/+$/, '')
    let jobId = ''
    try {
      jobId = decodeURIComponent(raw.slice('/job/'.length))
    } catch {
      jobId = ''
    }
    return <JobPage id={jobId} />
  }

  // One page per blog post, one page per job category, work type and country,
  // and one page per city. The Worker answers the same addresses with their own
  // title, description and text in the HTML.
  if (path.startsWith('/blog/')) return <BlogPostPage id={path.slice('/blog/'.length)} />
  const filterPage = filterPageForPath(path)
  if (filterPage) return <FilterJobsPage page={filterPage} />
  const city = cityPageForPath(path)
  if (city) return <CityJobsPage city={city} />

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

  // The root is the job list: remote roles first, then roles with a salary.
  // The map keeps its own address, /home.
  if (path === '/') return <JobsHomePage />

  // /home is the map, and /lists is the same map with the job list open.
  if (path === '/home' || path === '/lists') return <MapScreen />

  // Any other address is a missing page: the helpful 404 page.
  return <NotFoundPage />
}
