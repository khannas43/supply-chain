import { IDENTITIES } from '../auth/users'
import { ROLE_LABEL } from '../auth/roles'

// The standalone demo has no passwords: whoever is demonstrating chooses who they are. One persona per role.
const BLURB: Record<string, string> = {
  'u-admin': 'Everything, including packs, taxonomy, users and the audit log',
  'u-analyst-a': 'Compares suppliers, edits rules and the taxonomy',
  'u-steward': 'Keeps data, quotes and the supplier master in good order',
  'u-manager': 'Decides and issues the decision pack',
  'u-viewer': 'Reads the market, compares and stress-tests; no data or pack screens',
}

export function PersonaPicker({ onChoose }: { onChoose: (id: string) => void }) {
  return (
    <div className="login-page">
      <main className="login-main" style={{ maxWidth: 640 }}>
        <div className="login-brand" aria-hidden="true">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 2 3 7v10l9 5 9-5V7z" /><path d="m3 7 9 5 9-5M12 12v10" /></svg>
        </div>
        <p className="login-sub">Supply Chain Risk: prototype demonstration. Choose who you are to see the platform as that role.</p>
        <div className="persona-grid" role="group" aria-label="Choose a persona">
          {IDENTITIES.filter((i) => BLURB[i.id]).map((i) => (
            <button key={i.id} className="persona-card" onClick={() => onChoose(i.id)} aria-label={`Continue as ${i.name}`}>
              <strong>{i.name}</strong>
              <span className="persona-role">{ROLE_LABEL[i.role]}</span>
              <span className="persona-blurb">{BLURB[i.id]}</span>
            </button>
          ))}
        </div>
        <p className="login-foot">Prototype with representative data, kept in this browser. No sign-in is needed and nothing is sent anywhere.</p>
      </main>
    </div>
  )
}
