import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'

import {
  ArrowRight,
  ShieldCheck,
  LockKeyhole,
  Globe2,
} from 'lucide-react'

interface SignInCardProps {
  onSignIn: (username?: string) => void
  error?: string | null
  demoAccounts?: Array<{
    username: string
    role: string
    roleId: string
  }>
}

export default function SignInCard({
  onSignIn,
  error,
  demoAccounts,
}: SignInCardProps) {
  const [loading, setLoading] = useState(false)
  const [username, setUsername] = useState('')

  useEffect(() => {
    if (error) {
      setLoading(false)
    }
  }, [error])

  const handleSignIn = () => {
    if (loading) return

    setLoading(true)

    try {
      onSignIn(username || undefined)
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

      {demoAccounts && (
        <div className="scr-demo-access">
          <div className="scr-demo-access-heading">
            <strong>Demo accounts</strong>
            <span>{demoAccounts.length} users, one per role</span>
          </div>

          <label htmlFor="scr-demo-username">
            Username
          </label>

          <input
            id="scr-demo-username"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="Select an account below"
          />

          <div className="scr-demo-accounts">
            <table aria-label="Server demo accounts">
              <thead>
                <tr>
                  <th scope="col">User ID</th>
                  <th scope="col">Role</th>
                  <th scope="col" aria-label="Select account" />
                </tr>
              </thead>
              <tbody>
                {demoAccounts.map((account) => (
                  <tr
                    key={account.username}
                    data-selected={username === account.username}
                  >
                    <td>{account.username}</td>
                    <td>
                      <span className={`scr-demo-role scr-demo-role--${account.roleId}`}>
                        {account.role}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="scr-demo-use"
                        aria-label={`Use ${account.username}`}
                        onClick={() => setUsername(account.username)}
                      >
                        Use
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="scr-demo-credentials-note">
            Passwords are not stored in the repository. Ask the delivery team or set them with
            <code> keycloak/setup.py </code>
            using <code>DEMO_USER_PASSWORD</code>.
          </p>
        </div>
      )}
    </motion.div>
  )
}