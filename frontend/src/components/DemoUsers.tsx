import { ROLE_LABEL } from '../auth/roles'
import { DEMO_USERS, SEEDED_PASSWORD } from '../auth/demoUsers'
import { DataTable } from './DataTable'

// Collapsed by default, under the sign-in card: who can sign in, and (on a machine that has the local file) their password.
// "Use" fills the sign-in form with that account.
export function DemoUsers({ onPick }: { onPick?: (username: string, password: string | null) => void }) {
  const pw = SEEDED_PASSWORD
  return (
    <details className="demo-users">
      <summary><span>Demo accounts</span><span className="muted small">{DEMO_USERS.length} users, one per role</span></summary>
      <div className="table-wrap">
        <DataTable>
          <thead><tr><th>User id</th><th data-filter>Role</th>{pw && <th data-info="password" className="col-pw">Password</th>}{onPick && <th><span className="sr-only">Fill in</span></th>}</tr></thead>
          <tbody>
            {DEMO_USERS.map((u) => (
              <tr key={u.username}>
                <td className="mono">{u.username}</td>
                <td><span className={`role-chip role-${u.role}`}>{ROLE_LABEL[u.role]}</span></td>
                {pw && <td className="mono col-pw">{pw}</td>}
                {onPick && <td><button type="button" className="use-btn" onClick={() => onPick(u.username, pw)} aria-label={`Fill in ${u.username}`}>Use</button></td>}
              </tr>
            ))}
          </tbody>
        </DataTable>
      </div>
      <p className="muted small" style={{ marginBottom: 0 }}>
        {pw
          ? 'Every demo user was given the same password when the realm was set up. If someone changed theirs, use the new one.'
          : 'Passwords are not stored in the repository. Ask the delivery team, or set them with keycloak/setup.py (DEMO_USER_PASSWORD).'}
      </p>
    </details>
  )
}
