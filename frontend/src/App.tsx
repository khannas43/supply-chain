import { StoryLocked, StoryStart } from './components/StoryMode'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Shell } from './components/Shell'
import { ScopeSync } from './components/ScopeSync'
import { Guard } from './screens/Guard'
import { Placeholder } from './screens/Placeholder'
import { SCREENS } from './screens/registry'
import { Sources } from './screens/Sources'
import { SupplierDashboard } from './screens/SupplierDashboard'
import { Market } from './screens/Market'
import { SupplierProfile } from './screens/SupplierProfile'
import { Configuration } from './screens/Configuration'
import { DataQuotes } from './screens/DataQuotes'
import { StressTest } from './screens/StressTest'
import { Decision } from './screens/Decision'
import { SupplierMaster } from './screens/SupplierMaster'
import { DataReview } from './screens/DataReview'
import { Requirement } from './screens/Requirement'
import { CommodityPacks } from './screens/CommodityPacks'
import { Taxonomy } from './screens/Taxonomy'
import { Access } from './screens/Access'
import { AuditLog } from './screens/AuditLog'
import { Portfolio, useEntitled } from './screens/Portfolio'
import { SavedComparisons } from './screens/SavedComparisons'
import { Watchlist } from './screens/Watchlist'
import { Network } from './screens/Network'
import { RiskEvent } from './screens/RiskEvent'
import { Comparison } from './screens/Comparison'
import { Country } from './screens/Country'

const BUILT: Record<string, JSX.Element> = {
  MS11: <Market />,
  MS12: <SupplierDashboard />,
  MS13: <CommodityPacks />,
  MS16: <Portfolio />,
  MS17: <SavedComparisons />,
  MS19: <Watchlist />,
  MS20: <Network />,
  MS21: <RiskEvent />,
  MS14: <Access />,
  MS15: <Taxonomy />,
  MS18: <AuditLog />,
  MS01: <Requirement />,
  MS02: <DataQuotes />,
  MS04: <SupplierProfile />,
  MS05: <StressTest />,
  MS06: <Decision />,
  MS08: <Configuration />,
  MS09: <DataReview />,
  MS10: <SupplierMaster />,
  MS03: <Comparison />,
  S07: <Sources />,
}

// a user entitled to one commodity lands on its overview; one entitled to several lands on the portfolio (PF-05)
function Landing() {
  return <Navigate to={useEntitled().length > 1 ? '/portfolio' : '/market'} replace />
}

export default function App() {
  return (
    <>
    <ScopeSync />
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Landing />} />
        {SCREENS.filter((s) => !s.hidden).map((s) => (
          <Route
            key={s.id}
            path={s.path}
            element={<Guard screen={s.id}>{BUILT[s.id] ?? <Placeholder screen={s} />}</Guard>}
          />
        ))}
        <Route path="/story" element={<StoryStart />} />
        <Route path="/story/locked/:n" element={<StoryLocked />} />
        <Route path="/market/country/:code" element={<Guard screen="MS11"><Country /></Guard>} />
        <Route path="*" element={<Navigate to="/market" replace />} />
      </Route>
    </Routes>
    </>
  )
}
