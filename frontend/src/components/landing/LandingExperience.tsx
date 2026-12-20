import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
} from 'react'

import { motion } from 'framer-motion'

import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

import {
  ArrowUpRight,
  Globe2,
  ShieldCheck,
  Network,
  Activity,
} from 'lucide-react'

import SignInCard from './SignInCard'

import './landing.css'

const WorldParticleSystem = lazy(
  () => import('./WorldParticleSystem')
)

gsap.registerPlugin(ScrollTrigger)

// ============================================================
// TYPES
// ============================================================

interface LandingExperienceProps {
  onSignIn: (username?: string) => void
  error?: string | null
  demoAccounts?: Array<{
    username: string
    role: string
    roleId: string
  }>
}

// ============================================================
// PLATFORM FEATURES
// ============================================================

const features = [
  {
    number: '01',
    icon: Globe2,
    title: 'Global Risk Intelligence',
    description:
      'Monitor geopolitical, environmental and operational risks across global supply networks.',
  },
  {
    number: '02',
    icon: Network,
    title: 'Supply Chain Visibility',
    description:
      'Understand the interconnected relationships between suppliers, regions and logistics networks.',
  },
  {
    number: '03',
    icon: Activity,
    title: 'Predictive Risk Monitoring',
    description:
      'Identify potential disruptions and anticipate emerging threats.',
  },
]

// ============================================================
// LANDING EXPERIENCE
// ============================================================

export default function LandingExperience({
  onSignIn,
  error,
  demoAccounts,
}: LandingExperienceProps) {
  const experienceRef =
    useRef<HTMLDivElement>(null)

  const sectionHeadingRef =
    useRef<HTMLDivElement>(null)

  const intelligenceLabelsRef =
    useRef<HTMLDivElement>(null)

  const intelligenceLabelRefs =
    useRef<(HTMLDivElement | null)[]>([])

  const [intelligenceConnections, setIntelligenceConnections] =
    useState<{
      width: number
      height: number
      paths: string[]
    } | null>(null)

  const progress = useRef(0)

  const globePlacementProgress = useRef(0)

  const globeTargetY = useRef(0)

  const sceneVisibility = useRef(1)

  useEffect(() => {
    const container = intelligenceLabelsRef.current
    const labels = intelligenceLabelRefs.current.filter(
      (label): label is HTMLDivElement => label !== null
    )

    if (!container || labels.length !== 3) return

    const updateConnections = () => {
      const containerRect = container.getBoundingClientRect()
      const rects = labels.map((label) =>
        label.getBoundingClientRect()
      )
      const centers = rects.map((rect) => ({
        x: rect.left + rect.width / 2 - containerRect.left,
        y: rect.top + rect.height / 2 - containerRect.top,
      }))
      const centerOfCards = centers.reduce(
        (center, point) => ({
          x: center.x + point.x / centers.length,
          y: center.y + point.y / centers.length,
        }),
        { x: 0, y: 0 }
      )
      const curveOffset = Math.min(
        28,
        Math.max(16, containerRect.width * 0.025)
      )

      const paths = rects.map((fromRect, index) => {
        const toRect = rects[(index + 1) % rects.length]
        const from = centers[index]
        const to = centers[(index + 1) % centers.length]
        const dx = to.x - from.x
        const dy = to.y - from.y
        const startScale = 1 / Math.max(
          Math.abs(dx) / (fromRect.width / 2),
          Math.abs(dy) / (fromRect.height / 2)
        )
        const endScale = 1 / Math.max(
          Math.abs(dx) / (toRect.width / 2),
          Math.abs(dy) / (toRect.height / 2)
        )
        const start = {
          x: from.x + dx * startScale,
          y: from.y + dy * startScale,
        }
        const end = {
          x: to.x - dx * endScale,
          y: to.y - dy * endScale,
        }
        const pathDx = end.x - start.x
        const pathDy = end.y - start.y

        const midpoint = {
          x: (start.x + end.x) / 2,
          y: (start.y + end.y) / 2,
        }
        const outwardX = midpoint.x - centerOfCards.x
        const outwardY = midpoint.y - centerOfCards.y
        const outwardLength = Math.hypot(outwardX, outwardY) || 1
        const curveX = outwardX / outwardLength * curveOffset
        const curveY = outwardY / outwardLength * curveOffset

        return `M ${start.x} ${start.y} C ${
          start.x + pathDx / 3 + curveX
        } ${
          start.y + pathDy / 3 + curveY
        }, ${
          start.x + pathDx * 2 / 3 + curveX
        } ${
          start.y + pathDy * 2 / 3 + curveY
        }, ${end.x} ${end.y}`
      })

      setIntelligenceConnections({
        width: containerRect.width,
        height: containerRect.height,
        paths,
      })
    }

    updateConnections()

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateConnections)
      return () => {
        window.removeEventListener('resize', updateConnections)
      }
    }

    const resizeObserver = new ResizeObserver(updateConnections)
    resizeObserver.observe(container)
    labels.forEach((label) => resizeObserver.observe(label))

    return () => resizeObserver.disconnect()
  }, [])

  // ==========================================================
  // RESPONSIVE STATE
  // ==========================================================

  const [isMobile, setIsMobile] = useState(
    () => window.innerWidth < 768
  )

  const [reducedMotion, setReducedMotion] = useState(
    () =>
      window.matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches
  )

  const [signInInteractive, setSignInInteractive] =
    useState(
      () =>
        window.innerWidth < 768 ||
        window.matchMedia(
          '(prefers-reduced-motion: reduce)'
        ).matches
    )

  // ==========================================================
  // RESPONSIVE LISTENERS
  // ==========================================================

  useEffect(() => {
    const onResize = () => {
      setIsMobile(window.innerWidth < 768)
    }

    const motionQuery = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    )

    const onMotionChange = () => {
      setReducedMotion(motionQuery.matches)
    }

    window.addEventListener(
      'resize',
      onResize
    )

    motionQuery.addEventListener(
      'change',
      onMotionChange
    )

    return () => {
      window.removeEventListener(
        'resize',
        onResize
      )

      motionQuery.removeEventListener(
        'change',
        onMotionChange
      )
    }
  }, [])

  // ==========================================================
  // CINEMATIC SCROLL EXPERIENCE
  // ==========================================================

  useEffect(() => {
    const element = experienceRef.current

    if (!element) return

    if (isMobile || reducedMotion) {
      progress.current = 1
      setSignInInteractive(true)
      return
    }

    progress.current = 0
    setSignInInteractive(false)

    const context = gsap.context(() => {
      // Main map-to-globe progress

      const scrollTrigger = ScrollTrigger.create({
        trigger: element,

        start: 'top top',
        end: 'bottom bottom',

        scrub: 1.2,

        onUpdate: (self) => {
          progress.current = self.progress

          setSignInInteractive(
            self.progress >= 0.72
          )
        },
      })

      progress.current = scrollTrigger.progress

      setSignInInteractive(
        scrollTrigger.progress >= 0.72
      )

      // Hero heading fade-out

      gsap.to('.scr-hero-content', {
        opacity: 0,
        y: -65,

        ease: 'none',

        scrollTrigger: {
          trigger: element,

          start: 'top top',
          end: '+=60%',

          scrub: true,
        },
      })

      // Sign-in card entrance

      gsap.fromTo(
        '.scr-login-container',
        {
          opacity: 0,
          y: 55,
        },
        {
          opacity: 1,
          y: 0,

          ease: 'none',

          scrollTrigger: {
            trigger: element,

            start: '45% top',
            end: '75% top',

            scrub: true,
          },
        }
      )

      // Opening intelligence indicators fade out

      gsap.to('.scr-hero-intelligence', {
        opacity: 0,
        y: -25,

        ease: 'none',

        scrollTrigger: {
          trigger: element,

          start: 'top top',
          end: '+=45%',

          scrub: true,
        },
      })

      // Digital landscape fades during scroll

      gsap.to('.scr-digital-landscape', {
        opacity: 0,

        ease: 'none',

        scrollTrigger: {
          trigger: element,

          start: 'top top',
          end: '+=65%',

          scrub: true,
        },
      })

      // Scroll indicator fades away

      gsap.to('.scr-cinematic-scroll', {
        opacity: 0,
        y: 20,

        ease: 'none',

        scrollTrigger: {
          trigger: element,

          start: 'top top',
          end: '+=35%',

          scrub: true,
        },
      })

      // Globe-stage intelligence labels

      if (intelligenceLabelsRef.current) {
        gsap.fromTo(
          intelligenceLabelsRef.current,
          {
            opacity: 0,
          },
          {
            opacity: 1,

            ease: 'none',

            scrollTrigger: {
              trigger: element,

              start: '55% top',
              end: '72% top',

              scrub: true,
            },
          }
        )
      }
    }, element)

    return () => {
      context.revert()
    }
  }, [isMobile, reducedMotion])

  // ==========================================================
  // GLOBE PLACEMENT INTO PLATFORM SECTION
  // ==========================================================

  useEffect(() => {
    const heading = sectionHeadingRef.current

    const title = heading?.querySelector('h2')

    if (!heading || !title) return

    globePlacementProgress.current = 0

    sceneVisibility.current = 1

    const updateGlobeTargetY = () => {
      const bounds =
        title.getBoundingClientRect()

      globeTargetY.current =
        bounds.top +
        bounds.height / 2
    }

    updateGlobeTargetY()

    window.addEventListener(
      'resize',
      updateGlobeTargetY
    )

    const resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(
            updateGlobeTargetY
          )

    resizeObserver?.observe(title)

    const context = gsap.context(() => {
      const placementTrigger =
        ScrollTrigger.create({
          trigger: heading,

          start: 'top bottom',
          end: 'bottom 52%',

          scrub: !reducedMotion,

          invalidateOnRefresh: true,

          onUpdate: (self) => {
            updateGlobeTargetY()

            globePlacementProgress.current =
              reducedMotion
                ? Number(
                    self.progress > 0
                  )
                : self.progress
          },

          onRefresh: updateGlobeTargetY,
        })

      globePlacementProgress.current =
        reducedMotion
          ? Number(
              placementTrigger.progress > 0
            )
          : placementTrigger.progress

      const visibilityTrigger =
        ScrollTrigger.create({
          trigger: title,

          start: 'bottom 40%',
          end: 'bottom 20%',

          scrub: true,

          invalidateOnRefresh: true,

          onUpdate: (self) => {
            updateGlobeTargetY()

            sceneVisibility.current =
              1 - self.progress
          },

          onRefresh: updateGlobeTargetY,
        })

      sceneVisibility.current =
        1 - visibilityTrigger.progress
    }, heading)

    return () => {
      context.revert()

      resizeObserver?.disconnect()

      window.removeEventListener(
        'resize',
        updateGlobeTargetY
      )
    }
  }, [isMobile, reducedMotion])

  // ==========================================================
  // SCROLL TO SIGN-IN
  // ==========================================================

  const scrollToSignIn = () => {
    if (isMobile || reducedMotion) {
      document
        .getElementById('scr-signin')
        ?.scrollIntoView({
          behavior: reducedMotion
            ? 'instant'
            : 'smooth',
        })

      return
    }

    const experience =
      experienceRef.current

    if (!experience) return

    const start =
      experience.getBoundingClientRect().top +
      window.scrollY

    const signInPosition =
      start +
      experience.offsetHeight * 0.7

    window.scrollTo({
      top: signInPosition,

      behavior: reducedMotion
        ? 'instant'
        : 'smooth',
    })
  }

  // ==========================================================
  // RENDER
  // ==========================================================

  return (
    <div className="scr-page">

      {/* NAVIGATION */}

      <header className="scr-navbar">
        <a
          className="scr-logo"
          href="#scr-home"
        >
          <span className="scr-logo-symbol">
            <Globe2
              size={21}
              strokeWidth={1.4}
            />
          </span>

          <span>
            SUPPLY CHAIN
            <strong>RISK</strong>
          </span>
        </a>

        <nav aria-label="Main navigation">
          <a href="#scr-platform">
            Platform
          </a>

          <a href="#scr-intelligence">
            Intelligence
          </a>

          <a href="#scr-about">
            About
          </a>

          <button
            type="button"
            className="scr-nav-signin"
            onClick={scrollToSignIn}
          >
            Sign In

            <ArrowUpRight size={15} />
          </button>
        </nav>
      </header>

      {/* MAIN CONTENT */}

      <main>

        {/* CINEMATIC SCROLL EXPERIENCE */}

        <div
          ref={experienceRef}
          className="scr-scroll-experience"
          id="scr-home"
        >
          {/* THREE.JS WORLD */}

          <div className="scr-canvas-container">
            <Suspense fallback={null}>
              <WorldParticleSystem
                progress={progress}
                globePlacementProgress={
                  globePlacementProgress
                }
                globeTargetY={globeTargetY}
                sceneVisibility={sceneVisibility}
                isMobile={isMobile}
                reducedMotion={reducedMotion}
              />
            </Suspense>
          </div>

          {/* STICKY STAGE */}

          <div className="scr-sticky-stage">

            <div className="scr-background-glow" />

            {/* DIGITAL LANDSCAPE */}

            <div
              className="scr-digital-landscape"
              aria-hidden="true"
            >
              <div className="scr-digital-landscape-layer" />
            </div>

            {/* OPENING INTELLIGENCE INDICATORS */}

            <div
              className="scr-hero-intelligence"
              aria-hidden="true"
            >
              <motion.div
                className="
                  scr-hero-intelligence-item
                  scr-intelligence-left
                "
                initial={{
                  opacity: 0,
                  x: -25,
                }}
                animate={{
                  opacity: 1,
                  x: 0,
                }}
                transition={{
                  duration: 0.9,
                  delay: 1.2,
                }}
              >
                <Globe2
                  size={19}
                  strokeWidth={1.4}
                />

                <div>
                  <strong>
                    GLOBAL RISK INTELLIGENCE
                  </strong>

                  <span>
                    Worldwide exposure monitoring
                  </span>
                </div>
              </motion.div>

              <motion.div
                className="
                  scr-hero-intelligence-item
                  scr-intelligence-right
                "
                initial={{
                  opacity: 0,
                  x: 25,
                }}
                animate={{
                  opacity: 1,
                  x: 0,
                }}
                transition={{
                  duration: 0.9,
                  delay: 1.6,
                }}
              >
                <Network
                  size={19}
                  strokeWidth={1.4}
                />

                <div>
                  <strong>
                    SUPPLY CHAIN VISIBILITY
                  </strong>

                  <span>
                    Connected global networks
                  </span>
                </div>
              </motion.div>
            </div>

            {/* HERO CONTENT */}

            <div className="scr-hero-content">
              <motion.h1
                initial={{
                  opacity: 0,
                  y: 35,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                }}
                transition={{
                  duration: 1.1,
                  delay: 0.15,
                }}
              >
                SUPPLY CHAIN

                <span>RISK</span>
              </motion.h1>
            </div>

            {/* GLOBE INTELLIGENCE LABELS */}

            <div
              ref={intelligenceLabelsRef}
              className="scr-intelligence-labels"
              aria-hidden="true"
            >
              {intelligenceConnections && (
                <svg
                  className="scr-intelligence-connections"
                  viewBox={`0 0 ${intelligenceConnections.width} ${intelligenceConnections.height}`}
                  preserveAspectRatio="none"
                >
                  {intelligenceConnections.paths.map((path, index) => (
                    <g key={index}>
                      <path
                        className="scr-intelligence-connection-track"
                        d={path}
                      />
                      <path
                        className={`scr-intelligence-connection-flow scr-intelligence-connection-flow--${index + 1}`}
                        d={path}
                        pathLength="100"
                      />
                    </g>
                  ))}
                </svg>
              )}

              <div
                ref={(element) => {
                  intelligenceLabelRefs.current[0] = element
                }}
                className="
                  scr-intelligence-label
                  scr-intelligence-label--one
                "
              >
                <Globe2
                  size={20}
                  strokeWidth={1.4}
                />

                <span>
                  Global Risk
                  <br />
                  Intelligence
                </span>
              </div>

              <div
                ref={(element) => {
                  intelligenceLabelRefs.current[1] = element
                }}
                className="
                  scr-intelligence-label
                  scr-intelligence-label--two
                "
              >
                <Network
                  size={20}
                  strokeWidth={1.4}
                />

                <span>
                  Supply Chain
                  <br />
                  Visibility
                </span>
              </div>

              <div
                ref={(element) => {
                  intelligenceLabelRefs.current[2] = element
                }}
                className="
                  scr-intelligence-label
                  scr-intelligence-label--three
                "
              >
                <Activity
                  size={20}
                  strokeWidth={1.4}
                />

                <span>
                  Predictive Risk
                  <br />
                  Monitoring
                </span>
              </div>
            </div>

            {/* SIGN-IN DESTINATION */}

            <section
              id="scr-signin"
              className="scr-login-container"
              aria-label="Sign in"
              data-interactive={signInInteractive}
              aria-hidden={!signInInteractive}
            >
              <div className="scr-globe-caption">
                <span className="scr-caption-line" />

                <span>
                  CONNECTED WORLD. INFORMED DECISIONS.
                </span>
              </div>

              <SignInCard
                onSignIn={onSignIn}
                error={error}
                demoAccounts={demoAccounts}
              />
            </section>
          </div>
        </div>

        {/* PLATFORM INTRODUCTION */}

        <section
          className="scr-platform-section"
          id="scr-platform"
        >
          <div className="scr-section-inner">

            <div
              ref={sectionHeadingRef}
              className="scr-section-heading"
              id="scr-about"
            >
              <span className="scr-eyebrow">
                THE INTELLIGENCE ADVANTAGE
              </span>

              <h2>
                VISIBILITY
                <br />

                <span>
                  BEYOND BORDERS.
                </span>
              </h2>

              <p>
                Understand global exposure,
                identify emerging disruptions,
                and make informed supply chain
                decisions.
              </p>
            </div>

            {/* FEATURE CARDS */}

            <div
              className="scr-feature-grid"
              id="scr-intelligence"
            >
              {features.map((feature, index) => {
                const Icon = feature.icon

                return (
                  <motion.article
                    key={feature.number}
                    className="scr-feature-card"
                    initial={{
                      opacity: 0,
                      y: 30,
                    }}
                    whileInView={{
                      opacity: 1,
                      y: 0,
                    }}
                    viewport={{
                      once: true,
                    }}
                    transition={{
                      duration: 0.65,
                      delay: index * 0.12,
                    }}
                  >
                    <div className="scr-feature-top">
                      <Icon
                        size={27}
                        strokeWidth={1.3}
                      />

                      <span>
                        {feature.number}
                      </span>
                    </div>

                    <h3>
                      {feature.title}
                    </h3>

                    <p>
                      {feature.description}
                    </p>

                    <div className="scr-feature-bottom">
                      <span />

                      <ArrowUpRight size={17} />
                    </div>
                  </motion.article>
                )
              })}
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}

      <footer className="scr-footer">
        <div className="scr-footer-brand">
          <ShieldCheck size={18} />

          <span>
            SUPPLY CHAIN RISK
          </span>
        </div>

        <span>
          GLOBAL VISIBILITY. INTELLIGENT RESILIENCE.
        </span>
      </footer>
    </div>
  )
}