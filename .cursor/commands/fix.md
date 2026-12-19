Apply the reviewer's fixes for the task brief at the path I give after this command. The fixes are in the brief's "Review fixes" section.

1. Stay on the task's branch. Change only what the fixes ask for.
2. Add the tests and forced failures the fixes name.
3. Run each failing suite alone until it passes (see "Testing while you work" in working-rules.mdc). Then run scripts/gate.sh <label>-fix once; at most two full gates. Never two gates at the same time.
4. If the fixes say "then merge": merge into main with --no-ff, run the gate on main, and record both results.
5. Write docs/agent-reports/<YYYYMMDD-HHMM>-<label>-fix.md from the template. In chat, print only a 5-line summary and the report path. Do not push.
