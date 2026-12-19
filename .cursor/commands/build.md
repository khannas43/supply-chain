Build the approved plan for the task brief at the path I give after this command. The reviewer's approval and answers are in the brief's "Approval" section; follow them over your plan where they differ.

1. Create the branch the brief names, from the commit it names.
2. Make the changes in small commits. Tests first where the brief adds rules.
3. Run the forced failures the brief lists: red, restore, hash check.
4. While building, run only the suites your change touches (see "Testing while you work" in working-rules.mdc). Then run scripts/gate.sh <label> once. A failing row is real: fix the cause, never the check. At most two full gates.
5. Rebuild the 5190 demo only if the brief asks for a screen review.
6. Write docs/agent-reports/<YYYYMMDD-HHMM>-<label>-build.md from the template.
7. In chat, print only a 5-line summary and the report path. Do not merge or push.
