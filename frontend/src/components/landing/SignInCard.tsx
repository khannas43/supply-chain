import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'

import {
  ArrowRight,
  ShieldCheck,
  LockKeyhole,
  Globe2,
} from 'lucide-react'

interface SignInCardProps {
  onSignIn: () => void
  error?: string | null
}

export default function SignInCard({
  onSignIn,
  error,
}: SignInCardProps) {
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (error) {
      setLoading(false)
    }
  }, [error])

  const handleSignIn = () => {
    if (loading) return

    setLoading(true)

    try {
      onSignIn()
    } catch (err) {
      setLoading(false)
      console.error('Sign-in initiation failed:', err)
    }
  }

  return (
    <motion.div
      className="scr-login-card"
      initial={{
        opacity: 0,
        y: 45,
        scale: 0.97,
      }}
      whileInView={{
        opacity: 1,
        y: 0,
        scale: 1,
      }}
      viewport={{
        once: true,
        amount: 0.2,
      }}
      transition={{
        duration: 0.9,
        ease: [0.22, 1, 0.36, 1],
      }}
    >
      {/* Decorative golden border */}

      <div className="scr-card-topline" />

      {/* Platform branding */}

      <motion.div
        className="scr-card-brand"
        initial={{ opacity: 0, x: -15 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: true }}
        transition={{
          duration: 0.6,
          delay: 0.15,
        }}
      >
        <span className="scr-brand-icon">
          <Globe2
            size={18}
            strokeWidth={1.5}
          />
        </span>

        <span>SUPPLY CHAIN RISK</span>
      </motion.div>

      {/* Heading */}

      <motion.div
        className="scr-card-heading"
        initial={{ opacity: 0, y: 15 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{
          duration: 0.65,
          delay: 0.2,
        }}
      >
        <span className="scr-eyebrow">
          SECURE PLATFORM ACCESS
        </span>

        <h2>
          Welcome Back<span>.</span>
        </h2>

        <p>
          Sign in to access your global supply chain
          intelligence platform.
        </p>
      </motion.div>

      {/* Enterprise authentication */}

      <motion.div
        className="scr-security-panel"
        initial={{ opacity: 0, y: 15 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{
          duration: 0.65,
          delay: 0.3,
        }}
      >
        <div className="scr-security-icon">
          <LockKeyhole
            size={19}
            strokeWidth={1.5}
          />
        </div>

        <div>
          <strong>
            Enterprise authentication
          </strong>

          <p>
            Continue securely using your organization's
            authorized work account.
          </p>
        </div>
      </motion.div>

      {/* Authentication error */}

      {error && (
        <div
          className="scr-auth-error"
          role="alert"
        >
          Sign-in did not complete: {error}
        </div>
      )}

      {/* Sign-in button */}

      <motion.button
        type="button"
        className="scr-signin-button"
        onClick={handleSignIn}
        disabled={loading}
        whileTap={
          loading
            ? undefined
            : { scale: 0.985 }
        }
        transition={{
          duration: 0.2,
        }}
      >
        <span>
          {loading
            ? 'Connecting securely...'
            : 'Sign In'}
        </span>

        {!loading && (
          <ArrowRight
            size={19}
            strokeWidth={1.8}
          />
        )}
      </motion.button>

      {/* Divider */}

      <div className="scr-card-divider">
        <span />
        <span>SECURE ACCESS</span>
        <span />
      </div>

      {/* Security information */}

      <div className="scr-secure-note">
        <ShieldCheck
          size={17}
          strokeWidth={1.5}
        />

        <span>
          Protected by enterprise identity and
          role-based access controls.
        </span>
      </div>

      {/* Administrator information */}

      <p className="scr-admin-note">
        Don't have access?{' '}
        <span>
          Contact your administrator.
        </span>
      </p>

      {/* Environment information */}

      <p className="scr-environment-note">
        Preview environments may contain simulated
        or replayed data.
      </p>
    </motion.div>
  )
}