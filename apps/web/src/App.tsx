import { Component, Suspense, lazy, type ReactNode } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Link } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import LandingPage from './pages/LandingPage'

const LoginPage = lazy(() => import('./pages/LoginPage'))
const RegisterPage = lazy(() => import('./pages/RegisterPage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const CharactersPage = lazy(() => import('./pages/CharactersPage'))
const CreateCharacterPage = lazy(() => import('./pages/CreateCharacterPage'))
const EditCharacterPage = lazy(() => import('./pages/EditCharacterPage'))
const CreateSimulationPage = lazy(() => import('./pages/CreateSimulationPage'))
const SimulatePage = lazy(() => import('./pages/SimulatePage'))
const SimulationSettingsPage = lazy(() => import('./pages/SimulationSettingsPage'))
const InvitesPage = lazy(() => import('./pages/InvitesPage'))
const ExplorePage = lazy(() => import('./pages/ExplorePage'))
const ReplayPage = lazy(() => import('./pages/ReplayPage'))
const DemoPage = lazy(() => import('./pages/DemoPage'))
const Map3DPage = lazy(() => import('./pages/Map3DPage'))

function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen w-full items-center justify-center bg-[#1b2c33] text-sm font-medium text-[#d6cebc]"
    >
      Loading…
    </div>
  )
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth()
  if (isLoading) return null
  if (!user) return <Navigate to="/login" replace />
  return <>{children}</>
}

function NotFoundPage() {
  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center gap-4 bg-[#1b2c33] px-6 text-center text-[#d6cebc]">
      <h1 className="text-2xl font-bold tracking-wide text-[#f2ead8]">404 — Page Not Found</h1>
      <p className="max-w-md text-sm text-[#b9b09d]">
        The simulation route you requested does not exist or has been moved.
      </p>
      <Link
        to="/"
        className="rounded border border-[#4f6d63] bg-[#2a4540] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#f2ead8] hover:bg-[#355650]"
      >
        Back to Home
      </Link>
    </div>
  )
}

interface ErrorBoundaryState {
  hasError: boolean
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen w-full flex-col items-center justify-center gap-4 bg-[#1b2c33] px-6 text-center text-[#d6cebc]">
          <h1 className="text-xl font-bold text-[#f2ead8]">Something went wrong</h1>
          <p className="max-w-md text-sm text-[#b9b09d]">
            An unexpected rendering error occurred. Reload the page to restore your session.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded border border-[#4f6d63] bg-[#2a4540] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#f2ead8] hover:bg-[#355650]"
          >
            Reload Page
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/characters"
              element={
                <ProtectedRoute>
                  <CharactersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/characters/new"
              element={
                <ProtectedRoute>
                  <CreateCharacterPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/characters/:id/edit"
              element={
                <ProtectedRoute>
                  <EditCharacterPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/simulations/new"
              element={
                <ProtectedRoute>
                  <CreateSimulationPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/simulate"
              element={
                <ProtectedRoute>
                  <SimulatePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/simulate/:id"
              element={
                <ProtectedRoute>
                  <SimulatePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/simulate/:id/settings"
              element={
                <ProtectedRoute>
                  <SimulationSettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/invites"
              element={
                <ProtectedRoute>
                  <InvitesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/explore"
              element={
                <ProtectedRoute>
                  <ExplorePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/simulate/:id/replay"
              element={
                <ProtectedRoute>
                  <ReplayPage />
                </ProtectedRoute>
              }
            />
            <Route path="/demo" element={<DemoPage />} />
            <Route path="/demo/:id" element={<DemoPage />} />
            <Route path="/map3d" element={<Map3DPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
    </ErrorBoundary>
  )
}

export default App
