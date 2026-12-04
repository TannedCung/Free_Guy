import { Suspense, lazy } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const TurntableHarness = lazy(() => import('../world3d_nahang/TurntableHarness'))
const StyleGateHarness = lazy(() => import('../world3d_nahang/StyleGateHarness'))
const WorldRendererSwitch = lazy(() => import('../components/WorldRendererSwitch'))

export default function Map3DPage() {
  const [params] = useSearchParams()
  const { user } = useAuth()
  const stage = params.get('stage')
  const isCapture = params.get('capture') === '1'
  const rawCharId = params.get('characterId')
  const parsedCharId = rawCharId ? Number(rawCharId) : NaN
  const initialCharacterId = Number.isFinite(parsedCharId) && parsedCharId > 0 ? parsedCharId : null
  const initialOpenDropWizard = params.get('drop') === '1'

  return (
    <Suspense fallback={<div className="w-screen h-screen bg-[#1c2d35]" />}>
      {import.meta.env.DEV && stage === 'turntable' ? (
        <TurntableHarness />
      ) : import.meta.env.DEV && stage === 'style_gate' ? (
        <StyleGateHarness />
      ) : (
        <div className="relative w-screen h-screen overflow-hidden">
          <WorldRendererSwitch
            className="w-full h-full"
            hideRendererToggle={isCapture}
            initialCharacterId={initialCharacterId}
            initialOpenDropWizard={initialOpenDropWizard}
            isAuthenticated={Boolean(user)}
            defaultExplorerName={user?.username || 'Valley Explorer'}
          />
          {!isCapture && (
            <Link
              to={user ? '/dashboard' : '/'}
              className="fixed bottom-14 left-3 z-20 rounded-lg border border-[#e6dfd0]/25 bg-[#1d2b32]/94 px-2.5 py-1 text-[10.5px] font-semibold text-[#ece5d5] shadow-md transition hover:bg-[#2c424d] hover:text-white"
            >
              ← {user ? 'Dashboard' : 'Home'}
            </Link>
          )}
        </div>
      )}
    </Suspense>
  )
}
