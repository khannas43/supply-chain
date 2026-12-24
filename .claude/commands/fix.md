Apply the reviewer's fixes for the task brief at $ARGUMENTS. The fixes are in the brief's "Review fixes" section.

If no brief path was given after the command, stop and ask for it. Never pick a brief yourself.

1. Stay on the task's branch. Change only what the fixes ask for.
2. Add the tests and forced failures the fixes name.
3. Run each failing suite alone until it passes (see "Testing while you work" in .cursor/rules/working-rules.mdc). Then run scripts/gate.sh <label>-fix once; a second full gate only after a real code fix, at most two. Debug with single suites (scripts/gate.sh <label> --suites "a b"); never run a full gate to investigate a failure. Never two gates at the same time.
4. If the fixes say "then merge": merge into main with --no-ff, run scripts/gate.sh --verify-merge <branch> (a full gate on main only if it refuses or main moved), rebuild 8095 with scripts/web-rebuild.sh and run the live sweep once, and record the results.
5. Write docs/agent-reports/<YYYYMMDD-HHMM>-<label>-fix.md from the template. In chat, print only a 5-line summary and the report path. Do not push.
