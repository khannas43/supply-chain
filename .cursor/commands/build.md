Build the approved plan for the task brief at the path I give after this command. The reviewer's approval and answers are in the brief's "Approval" section; follow them over your plan where they differ.

1. Create the branch the brief names, from the commit it names.
2. Make the changes in small commits. Tests first where the brief adds rules.
3. Run the forced failures the brief lists: red, restore, hash check.
4. While building, run only the suites your change touches (see "Testing while you work" in working-rules.mdc). Then run scripts/gate.sh <label> once, at the end of the slice. A failing row is real: fix the cause, never the check. A second full gate only after a real code fix; at most two.
5. Rebuild the 5190 demo only if the brief asks for a screen review.
6. Write docs/agent-reports/<YYYYMMDD-HHMM>-<label>-build.md from the template.
7. In chat, print only a 5-line summary and the report path. Do not merge or push.

If the brief's Mode line says "plan and build in one go", there is no separate plan step: write a "Plan" section at the top of the build report, then build. Stop only for a real blocker or a decision the brief does not settle.
If the Mode line says "merge on green": merge only when the full gate is ALL PASSED, every forced failure went red and was restored, no expectation is CHANGED and the report has no open question. Then merge into main with --no-ff, run scripts/gate.sh --verify-merge <branch> (a full gate on main only if it refuses or main moved), rebuild 8095 with scripts/web-rebuild.sh, run the live sweep once, and write the report. If any condition fails, stop for review.
Debug with single suites (scripts/gate.sh <label> --suites "a b"). Never run a full gate to investigate a failure or to test the gate script. The live sweep runs once, after the merge.
