import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import SignInCard from "./SignInCard";
import { LANDING_GLOBE, webglAvailable } from "./settings";
import "./landing.css";

const WorldParticleSystem = lazy(() => import("./WorldParticleSystem"));

class GlobeBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {
    /* Login stays usable without WebGL. */
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const cards = [
  {
    icon: "▥",
    title: "Supplier Intelligence",
    detail: "Evaluate global supplier exposure",
    kind: "supplier",
  },
  {
    icon: "◇",
    title: "Risk Assessment",
    detail: "Understand sourcing vulnerabilities",
    kind: "risk",
  },
  {
    icon: "▱",
    title: "Landed Cost Analysis",
    detail: "Compare sourcing scenarios",
    kind: "cost",
  },
];

export default function LandingExperience({
  onSubmit,
  error,
}: {
  onSubmit: (username: string, password: string) => Promise<void>;
  error: string | null;
}) {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 1000);
  const [reducedMotion] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [canGlobe] = useState(() => LANDING_GLOBE && webglAvailable());
  const progress = useRef(1);
  const globePlacementProgress = useRef(0);
  const globeTargetY = useRef(0);
  const sceneVisibility = useRef(1);
  const globeProps = useMemo(
    () => ({
      progress,
      globePlacementProgress,
      globeTargetY,
      sceneVisibility,
      isMobile,
      reducedMotion,
    }),
    [isMobile, reducedMotion],
  );

  useEffect(() => {
    const updateMobile = () => setIsMobile(window.innerWidth < 1000);
    window.addEventListener("resize", updateMobile);
    return () => window.removeEventListener("resize", updateMobile);
  }, []);

  return (
    <div className="login-page landing-page">
      <div className="landing-ambient" aria-hidden="true" />
      {canGlobe && (
        <div
          className="landing-globe"
          data-globe-motion={reducedMotion ? "static" : "live"}
          aria-hidden="true"
        >
          <GlobeBoundary>
            <Suspense fallback={null}>
              <WorldParticleSystem {...globeProps} />
            </Suspense>
          </GlobeBoundary>
        </div>
      )}
      <header className="landing-topbar">
        <div className="landing-topbrand">
          <span className="landing-topbrand-mark" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
              <path
                d="M16 3l11 6.3v12.4L16 28 5 21.7V9.3L16 3z"
                fill="var(--brand-1)"
              />
              <path
                d="M16 3l11 6.3L16 15.6 5 9.3 16 3z"
                fill="var(--brand-2)"
              />
              <path d="M16 15.6V28L5 21.7V9.3l11 6.3z" fill="var(--brand-3)" />
            </svg>
          </span>
          Supply Chain Risk
        </div>
        <span className="landing-topdescriptor">
          ◎ &nbsp; GLOBAL SUPPLY CHAIN INTELLIGENCE
        </span>
      </header>
      <main className="landing-stage landing-stage--split">
        <section
          className="landing-globe-area"
          aria-label="Platform capabilities"
        >
          <div className="globe-highlights">
            {cards.map((card) => (
              <div
                className={`globe-highlight globe-highlight--${card.kind}`}
                key={card.title}
              >
                <span className="globe-highlight-icon" aria-hidden="true">
                  {card.icon}
                </span>
                <span className="globe-highlight-copy">
                  <strong>{card.title}</strong>
                  <small>{card.detail}</small>
                </span>
              </div>
            ))}
          </div>
        </section>
        <section
          className="landing-signin-area"
          aria-label="Sign in to Supply Chain Risk"
        >
          <SignInCard onSubmit={onSubmit} error={error} />
        </section>
      </main>
    </div>
  );
}
