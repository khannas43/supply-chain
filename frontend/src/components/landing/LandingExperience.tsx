import { Component, lazy, Suspense, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import SignInCard from './SignInCard'
import { LANDING_GLOBE, webglAvailable } from './settings'
import './landing.css'

const WorldParticleSystem = lazy(() => import('./WorldParticleSystem'))

class GlobeBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(_error: Error, _info: ErrorInfo) { /* sign-in stays usable without the globe */ }
  render() { return this.state.failed ? null : this.props.children }
}

export default function LandingExperience({
  onSubmit,
  error,
}: {
  onSubmit: (username: string, password: string) => Promise<void>
  error: string | null
}) {
  const [isMobile] = useState(() => window.innerWidth < 768)
  const [reducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [canGlobe] = useState(() => LANDING_GLOBE && webglAvailable())

  const progress = useRef(1)
  const globePlacementProgress = useRef(0)
  const globeTargetY = useRef(0)
  const sceneVisibility = useRef(1)

  const globeProps = useMemo(() => ({
    progress,
    globePlacementProgress,
    globeTargetY,
    sceneVisibility,
    isMobile,
    reducedMotion,
  }), [isMobile, reducedMotion])

  return (
    <div className="login-page landing-page">
      {canGlobe && (
        <div className="landing-globe" data-globe-motion={reducedMotion ? 'static' : 'live'} aria-hidden="true">
          <GlobeBoundary>
            <Suspense fallback={null}>
              <WorldParticleSystem {...globeProps} />
            </Suspense>
          </GlobeBoundary>
        </div>
      )}
      <main className="landing-stage">
        <h1 className="landing-heading">Supply Chain Risk</h1>
        <p className="landing-lead">Sign in to access commodity supplier risk and landed cost.</p>
        <SignInCard onSubmit={onSubmit} error={error} />
      </main>
    </div>
  )
}
