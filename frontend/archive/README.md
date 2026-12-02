# Archived screens

Screens that the tungsten purchasing MVP does not use. They are out of the build (this folder is outside `src`), not in the menu and have no routes. The backend API they call is unchanged.

| File | Screen | Was |
|---|---|---|
| `screens/Overview.tsx` | S01 Overview | Exposure, impact and action status per commodity (Phase 2 risk sensing) |
| `screens/RiskInbox.tsx` | S02 Risk inbox | Review incoming risk signals (Phase 2) |
| `screens/SupplierNetwork.tsx` | S03 Supplier network | Upstream and downstream links (Phase 2) |
| `screens/Impact.tsx` | S04 Impact assessment | Business impact assumptions (Phase 2) |
| `screens/Response.tsx` | S05 Response comparison | Compare qualified alternatives (Phase 2) |
| `screens/Actions.tsx` | S06 Action register | Decisions, owners and status |
| `screens/RulesData.tsx` | S08 Rules and data | Risk rules, assumptions, imports and reference data |
| `screens/Simulator.tsx` | S09 Simulator | Drive scenarios and inject failures (test tool) |
| `screens/Reports.tsx` | RP1 to RP4 | Risk exposure, supplier concentration, actions and decisions, data life cycle |

The role matrix in `src/auth/roles.ts` still lists these screen ids, so restoring a screen keeps its access rules.

## To restore a screen

1. Move the file back to `frontend/src/screens/`.
2. Add its entry back to `SCREENS` in `src/screens/registry.ts` (id, path, label, group, purpose). Take the entry from git history: `git log -p -- frontend/src/screens/registry.ts`.
3. Import it in `src/App.tsx` and add it to the `BUILT` map under its id.
4. Remove its path from the `hidden` list in `e2e/roles.mjs` and add it back to the visible list.
