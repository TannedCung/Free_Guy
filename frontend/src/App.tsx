import { Suspense, lazy } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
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

function App() {
  return (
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
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
