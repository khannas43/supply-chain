import { createContext, lazy, Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { User, UserManager, WebStorageStateStore } from 'oidc-client-ts'
import { PREFILL_KEY } from '../components/SignIn'
import { setApiActor, setApiToken, setUnauthorizedHandler } from '../api/client'
import type { Commodity } from '../data/types'
import { CAPABILITY, ROLE_LABEL, SCREEN_VIEW, type Capability, type Role, type ScreenId } from './roles'
import { IDENTITIES } from './users'
import { applyAssignment, useAccess } from '../prototype/access'
import { hydratePrototypeStores } from '../prototype/hydrate'
import { endSession } from '../prototype/net'
import { STANDALONE } from '../api/standalone'
import { setSignedOut } from '../theme'
import { PersonaPicker } from '../components/PersonaPicker'
import { DEMO_USERS, SEEDED_PASSWORD } from './demoUsers'

const LandingExperience = lazy(() => import('../components/landing/LandingExperience'))

export interface SessionUser {
  id: string
  username?: string // the sign-in name, used to mark the current user in the switch menu
  name: string
  roles: Role[]
  scope: Commodity[] | null // commodities this user may see; null means all
  disabled?: boolean // an administrator disabled the account on Users and entitlements
}

export interface SwitchOption { key: string; name: string; role: Role; scope?: string }

interface Auth {
  mode: 'dev' | 'keycloak'
  user: SessionUser
  switchOptions: SwitchOption[] // the accounts offered in the user menu
  switchUser: (key: string) => Promise<string | null> // null when it worked, otherwise what went wrong
  signOut: () => void
  canView: (s: ScreenId) => boolean
  can: (c: Capability) => boolean
}

const Ctx = createContext<Auth | null>(null)

const ALL_ROLES = Object.keys(ROLE_LABEL) as Role[]
const COMMODITIES: Commodity[] = ['tungsten']

function authority(user: SessionUser) {
  return {
    canView: (s: ScreenId) => SCREEN_VIEW[s].some((r) => user.roles.includes(r)),
    can: (c: Capability) => CAPABILITY[c].some((r) => user.roles.includes(r)),
  }
}

// ---- screens shown before there is a session ----

function Centered({ children }: { children: ReactNode }) {
  return <div className="center-screen"><div className="card center-card">{children}</div></div>
}

// ---- dev mode: identity switch ----

const PERSONA_KEY = 'proto.persona'
function DevAuth({ children }: { children: ReactNode }) {
  // Dev only: ?as=u-admin opens the app as that identity, which makes role-specific screens easy to check.
  // Standalone demo: nobody is signed in until a persona is chosen, and signing out returns to that choice.
  const [userId, setUserId] = useState<string | null>(() => {
    const asked = new URLSearchParams(window.location.search).get('as')
    if (IDENTITIES.some((i) => i.id === asked)) return asked!
    if (STANDALONE) { try { const s = sessionStorage.getItem(PERSONA_KEY); return IDENTITIES.some((i) => i.id === s) ? s : null } catch { return null } }
    return 'u-analyst-a'
  })
  const choose = (key: string | null) => {
    if (STANDALONE) { try { key ? sessionStorage.setItem(PERSONA_KEY, key) : sessionStorage.removeItem(PERSONA_KEY) } catch { /* ignore */ } }
    setUserId(key)
  }
  const access = useAccess()
  useLayoutEffect(() => { setSignedOut(userId === null) }, [userId])
  useEffect(() => {
    const identity = IDENTITIES.find((i) => i.id === userId)
    void hydratePrototypeStores(identity ? [identity.role] : [])
  }, [userId])
  const value = useMemo<Auth>(() => {
    const identity = IDENTITIES.find((i) => i.id === userId) ?? IDENTITIES[1]
    setApiToken(null)
    setApiActor(identity) // set during render so requests made by child effects already carry the identity
    const user: SessionUser = applyAssignment({ id: identity.id, username: identity.id, name: identity.name, roles: [identity.role], scope: identity.scope ?? null } as SessionUser, access.people)
    const switchOptions = IDENTITIES.map((i) => ({ key: i.id, name: i.name, role: i.role, scope: i.scope ? `${i.scope.join(', ')} only` : undefined }))
    return { mode: 'dev', user, switchOptions, switchUser: async (key: string) => { choose(key); return null }, signOut: () => { endSession(); if (STANDALONE) choose(null) }, ...authority(user) }
  }, [userId, access])
  if (userId === null) return <PersonaPicker onChoose={choose} />
  if (value.user.disabled) {
    return (
      <Centered>
        <h1>Account disabled</h1>
        <p>You are signed in as <strong>{value.user.name}</strong>, but an administrator has disabled your account.</p>
        <button className="btn" onClick={() => choose('u-admin')}>Continue as Platform Admin (dev only)</button>
      </Centered>
    )
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// ---- keycloak: Authorization Code with PKCE ----

function decodeClaims(token: string): Record<string, unknown> {
  const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
  const bytes = Uint8Array.from(atob(part), (c) => c.charCodeAt(0))
  return JSON.parse(new TextDecoder().decode(bytes))
}

// The roles and scope come from the access token for the interface only; the API checks the signed token itself.
function sessionFrom(user: User): SessionUser {
  const claims = decodeClaims(user.access_token) as {
    sub: string; name?: string; preferred_username?: string; realm_access?: { roles?: string[] }; commodity_scope?: string | string[]
  }
  const scopeClaim = claims.commodity_scope
  return {
    id: claims.sub,
    username: claims.preferred_username,
    name: claims.name ?? claims.preferred_username ?? claims.sub,
    roles: (claims.realm_access?.roles ?? []).filter((r): r is Role => (ALL_ROLES as string[]).includes(r)),
    scope: scopeClaim === undefined ? null : ((Array.isArray(scopeClaim) ? scopeClaim : [scopeClaim]).filter((c): c is Commodity => (COMMODITIES as string[]).includes(c))),
  }
}

let pendingCallback: Promise<User> | null = null // React StrictMode runs effects twice; the callback may be consumed once

function KeycloakAuth({ config, children }: { config: { authority: string; clientId: string }; children: ReactNode }) {
  const manager = useMemo(
    () =>
      new UserManager({
        authority: config.authority,
        client_id: config.clientId,
        redirect_uri: `${window.location.origin}/auth/callback`,
        post_logout_redirect_uri: `${window.location.origin}/`,
        response_type: 'code',
        scope: 'openid profile',
        automaticSilentRenew: true,
        userStore: new WebStorageStateStore({ store: window.sessionStorage }),
      }),
    [config],
  )
  const navigate = useNavigate()
  const [oidcUser, setOidcUser] = useState<User | null | undefined>(undefined) // undefined: still checking
  const [error, setError] = useState<string | null>(null)
  const current = useRef<User | null>(null)
  current.current = oidcUser ?? null

  useEffect(() => {
    setApiToken(() => current.current?.access_token ?? null)
    setUnauthorizedHandler(() => {
      endSession()
      void manager.removeUser()
      setOidcUser(null)
    })
    const onLoaded = (u: User) => setOidcUser(u)
    const onGone = () => { endSession(); setOidcUser(null) }
    manager.events.addUserLoaded(onLoaded)
    manager.events.addUserUnloaded(onGone)
    manager.events.addSilentRenewError(onGone)
    ;(async () => {
      try {
        if (window.location.pathname === '/auth/callback') {
          pendingCallback ??= manager.signinRedirectCallback()
          const u = await pendingCallback
          // go back to the page that was asked for; through the router, so it renders that route
          navigate((u.state as { returnTo?: string } | undefined)?.returnTo ?? '/', { replace: true })
          setOidcUser(u)
        } else {
          const u = await manager.getUser()
          setOidcUser(u && !u.expired ? u : null)
        }
      } catch (e) {
        pendingCallback = null
        navigate('/', { replace: true })
        setError((e as Error).message)
        setOidcUser(null)
      }
    })()
    return () => {
      manager.events.removeUserLoaded(onLoaded)
      manager.events.removeUserUnloaded(onGone)
      manager.events.removeSilentRenewError(onGone)
    }
  }, [manager, navigate])

  useEffect(() => { if (oidcUser) void hydratePrototypeStores(sessionFrom(oidcUser).roles) }, [oidcUser])

  const session = useMemo(() => (oidcUser ? sessionFrom(oidcUser) : null), [oidcUser])
  useLayoutEffect(() => { if (oidcUser !== undefined) setSignedOut(!oidcUser) }, [oidcUser])

  // The password grant against Keycloak's token endpoint, stored as the same session the redirect flow makes. Returns what went wrong, or null.
  const requestSession = async (username: string, password: string): Promise<string | null> => {
    try {
      const res = await fetch(`${config.authority}/protocol/openid-connect/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'password', client_id: config.clientId, scope: 'openid profile', username, password }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        return body.error === 'unauthorized_client'
          ? 'Signing in on this page is not switched on in Keycloak. Ask an administrator to enable it.'
          : body.error === 'invalid_grant' ? 'Invalid user name or password.' : (body.error_description ?? `Sign-in failed (${res.status}).`)
      }
      const claims = decodeClaims(body.id_token ?? body.access_token) as User['profile']
      const u = new User({
        id_token: body.id_token, session_state: body.session_state ?? null, access_token: body.access_token, refresh_token: body.refresh_token,
        token_type: body.token_type, scope: body.scope, profile: claims, expires_at: Math.floor(Date.now() / 1000) + Number(body.expires_in ?? 300),
      })
      await manager.storeUser(u)
      setOidcUser(u)
      return null
    } catch {
      return 'Keycloak is not reachable. Is the stack running?'
    }
  }
  const passwordSignIn = async (username: string, password: string) => { setError(null); setError(await requestSession(username, password)) }

  // Switch to another demo account. With the demo password to hand (the local file) it signs straight in as that user; without it,
  // the session ends and the sign-in page opens with the user name filled in.
  const switchUser = async (username: string): Promise<string | null> => {
    if (SEEDED_PASSWORD) {
      const problem = await requestSession(username, SEEDED_PASSWORD)
      if (!problem) return null
      setError(`Could not switch to ${username}: ${problem}`)
    }
    try { sessionStorage.setItem(PREFILL_KEY, username) } catch { /* the user can type it */ }
    endSession()
    await manager.removeUser()
    setOidcUser(null)
    return null
  }
  const switchOptions: SwitchOption[] = DEMO_USERS.map((u) => ({ key: u.username, name: u.name, role: u.role, scope: u.scope }))
  const access = useAccess()
  const effective = useMemo(() => session && applyAssignment(session, access.people), [session, access])
  const value = useMemo<Auth | null>(
    () => effective && { mode: 'keycloak', user: effective, switchOptions, switchUser, signOut: () => { endSession(); void manager.signoutRedirect() }, ...authority(effective) },
    [effective, manager], // eslint-disable-line react-hooks/exhaustive-deps
  )

  if (oidcUser === undefined) return <Centered><div role="status">Signing in…</div></Centered>
  if (!session || !value) {
    return (
      <Suspense fallback={<Centered><div role="status">Signing in…</div></Centered>}>
        <LandingExperience onSubmit={passwordSignIn} error={error} />
      </Suspense>
    )
  }
  if (value.user.roles.length === 0) {
    return (
      <Centered>
        <h1>{value.user.disabled ? 'Account disabled' : 'No access yet'}</h1>
        <p>You are signed in as <strong>{value.user.name}</strong>, but {value.user.disabled ? 'an administrator has disabled your account.' : 'your account has no role in this application. Ask an administrator to give you one.'}</p>
        <button className="btn" onClick={() => void manager.signoutRedirect()}>Sign out</button>
      </Centered>
    )
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// ---- entry point: ask the API how to sign in ----

type Config = { mode: 'dev' } | { mode: 'keycloak'; authority: string; clientId: string }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<Config | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (STANDALONE) { setConfig({ mode: 'dev' }); return }
    let live = true
    fetch('/api/auth/config')
      .then((r) => (r.ok ? (r.json() as Promise<Config>) : Promise.reject(new Error(`Request failed (${r.status})`))))
      .then((c) => live && (setConfig(c), setError(null)))
      .catch(() => live && setError('The API is not reachable. Is the stack running (docker compose up -d)?'))
    return () => {
      live = false
    }
  }, [attempt])

  if (error) {
    return (
      <Centered>
        <div className="notice" role="alert">{error}</div>
        <button className="btn" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
      </Centered>
    )
  }
  if (!config) return <Centered><div role="status">Loading…</div></Centered>
  return config.mode === 'keycloak' ? <KeycloakAuth config={config}>{children}</KeycloakAuth> : <DevAuth>{children}</DevAuth>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}
