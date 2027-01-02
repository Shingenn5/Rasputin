# Project agents and comparative QA

## Codex handoff

Start in Codex chat. **Following Codex** shows the newest linked task in this
repository. Select a task to pin it or use **Follow Codex** to resume following.
Manual sessions keep the separate worktree tools.

1. On resumption the lead runs `.\.venv\Scripts\python.exe -m scripts.chat_board decisions`
   to check for choices from this conversation. For a new request run
   `.\.venv\Scripts\python.exe -m scripts.chat_board start "Short task title"`.
   Use its returned pass ID throughout. No transcript is imported.
2. Each participating agent or the lead uses the existing `project_board.py update`
   command below with the same pass ID and distinct agent and area names. Report
   assignment, milestones, tests, blockers and handoff. Use the lead's ID for solo work.
   The dashboard reads explicit reports.
3. Render three distinct PNGs in scratch space, up to 4 MB each. Use sanitized
   examples only. The database copies them into the potentially synced checkout.
   Publish with the same agent ID used for reporting.

   ```powershell
   .\.venv\Scripts\python.exe -m scripts.chat_board propose $pass designer "Chat input" --option Compact "More room for messages" $a --option Guided "Show common actions" $b --option Focus "Hide extra controls" $c
   .\.venv\Scripts\python.exe -m scripts.chat_board decisions --review $reviewId --wait 60
   ```

4. Use the returned numeric review ID in the second command. A null choice is pending,
   0 requests revisions and 1–3 select a design in submission order. Read feedback
   as design input only. A decision does not execute commands, authorize publishing
   or wake a completed chat turn. Check while active and on resumption. Use a fresh
   review for revisions. Do not change the product on a demonstration task.

## Interactive review desk

From the repository root run `.\.venv\Scripts\python.exe -m scripts.review_desk`.
For a Windows shortcut use the repository's `.venv\Scripts\pythonw.exe` as the target,
`-m scripts.review_desk` as arguments and the repository root as **Start in**.
It opens a local browser session. Reopen the shortcut if disconnected. The loopback
service exits after five minutes without a heartbeat. Keep the launch URL private.

1. Select a pass or create one. Agent cards and history use the same explicit reports
   as the CLI below. The read-only HTML snapshot updates on the next CLI report.
2. **New idea** records a proposal, measurable outcome and owner. Choose Chat, Models or
   General settings for the screenshot. **Launch agent** starts a Codex CLI job using
   the signed-in Windows account, creating an idea workspace if needed. Only launch
   trusted briefs and repositories. Assigning a name alone does not launch anything.
3. **Create workspace** makes a shared preview for this pass from the first committed
   HEAD, then a separate idea branch from the current preview. Use **Idea folder** to
   find the checkout for manual implementation. Automated runs ask Codex to test the
   change and list its files. The board commits those paths locally and starts QA.
   If a run stops with uncommitted edits, inspect the idea folder before retrying.
   Each worktree needs its own dependencies. Use a new pass for a new baseline.
4. **Run QA** tests committed changes without another agent invocation. **Before & after**
   shows the last run's captures. **Review changes** only includes matching captures and
   shows the combined diff against the preview. Check binary files
   separately. Confirm to create a single local preview commit. **Preview folder**
   opens the combined source for testing. **Review rollback** shows the inverse change
   against today's preview. Confirm to create a compensating commit. Conflicts,
   uncommitted edits in the affected worktrees and stale reviews stop the operation.
5. Keep the resulting commit IDs for scoped integration and normal verification.
   Preview actions do not publish, install, merge into your working branch or remove
   worktrees. Rollback covers tracked source changes only. Data migrations, installed
   packages and external effects require separate recovery.

The desk is a maintainer tool for a trusted local repository. Run
`.\.venv\Scripts\python.exe -m unittest tests.testProjectBoard tests.testReviewDesk`
and `node tests/reviewDesk.mjs` to exercise it with disposable repositories.

### What the automated checks cover

The browser comparison builds each revision's frontend with the maintainer checkout's
Vite dependencies and compares it on one isolated local backend. It blocks API writes
from the page. Changes to backend behavior, first-run flows and native controls need
separate verification. Captures in the ignored board cache may sync with the checkout.

VM QA needs Workstation on the host, `pywinpty==3.1.2` in the board environment,
the running encrypted Rasputin-QA VM on the configured H drive and VMware Tools.
The host reads Windows-user-encrypted `vm.clixml` and `guest.clixml` from the local
Rasputin-QA-Setup folder for VMware's interactive password prompts. Never put
credentials in an idea. The VM must have an unlocked RasQA desktop, Python, Node/npm,
and signed-in Codex with the Computer Use skill and node_repl available to CLI runs.
PowerShell must allow the guest script. Keep shared folders and drag-and-drop off.

The runner copies source archives for the preview tip and proposed merged tree through
VMware Tools. It checks the guest name, builds the two source Desktops in separate
folders, then requests Chat → Settings → Chat, composer focus and a window capture
using Skydive. A completed tool trace and two PNGs are required for guest evidence.
The guest job folders under C:\RasQA are retained for diagnosis and consume disk space.
An unavailable guest, missing tools or missing evidence leaves VM QA blocked.
Manual preview approval remains possible. This smoke check does not award peer scores.

Use one pass for a coherent change that can be judged end to end, such as a new model
workflow, a major UI revision or a runtime change. Group related edits and tests together.
Each revised product build gets its own pass. A lead coordinates the work and performs
integration and Git operations. Follow [AGENTS.md](../AGENTS.md) for authority and scope.

## Live reports

Use the same pass name across agents. The lead records the build revision, dirty state,
peer versions, machine, profile conditions and model identity. Use a unique name, for
example a date and a short task name with a sequence number.

```powershell
.\.venv\Scripts\python.exe scripts/project_board.py start models-01 "Source Desktop <revision>, <versions and conditions>"
.\.venv\Scripts\python.exe scripts/project_board.py update models-01 alex catalog working "Checking how search handles an empty result"
.\.venv\Scripts\python.exe scripts/project_board.py update models-01 sam desktop testing "Replaying the model picker with the keyboard"
.\.venv\Scripts\python.exe scripts/project_board.py update models-01 alex catalog done "Covered by the empty-result test"
.\.venv\Scripts\python.exe scripts/project_board.py update models-01 sam desktop blocked "Waiting for a usable Windows session"
```

Open the printed HTML path in a browser. The board reloads every three seconds while
visible. Pause it to read or select text. Open evidence and keyboard focus also suspend
refresh. A five-minute gap marks an unfinished report stale. Updates are explicit, so a
silent agent cannot be assumed to be working. Include a useful next action or test result.
The lead relays each agent's milestones and blockers in chat. Independent agents must be
given the pass name, unique agent ID and area when they start. If they cannot write the
board, the lead posts their reports using their IDs.

Each ID owns one current area per pass. Use consistent area names. A second agent cannot
claim the same area until the owner moves or finishes. Blocked owners retain the claim.
This coordinates people and agents, without locking source files. The SQLite history and
generated HTML are in the main checkout's ignored `.cache/project-board` folder, shared
by linked worktrees. No listener or account integration is needed. Keep credentials,
customer data, private paths, raw tool output and conversation contents out of reports.
The checkout may be synced. Separate clones and existing uninstrumented sessions do not
report automatically.

## After each major pass

1. Run the relevant repository checks and build with `npm.cmd run build`. From the repo
   root, run `.\.venv\Scripts\python.exe -m scripts.verify_project_pass models-01`
   with the current pass name. This runs the authenticated Model Hub and onboarding
   fixtures headlessly on Windows and reports progress as `browser-suite`. It requires
   Playwright Chromium and uses a disposable loopback Native Host. A locked screen can
   still run this part. It awards no Skydive points.
2. Read the [user testing playbook](RASPUTIN_USER_TESTING_PLAYBOOK.md). For source Desktop run
   `.\.venv\Scripts\python.exe scripts/skydive_desktop.py`. This copies the development
   Electron runtime to temporary storage and loads the current checkout. For an independent
   test of the installed Windows build, verify the version and its support for isolated
   profiles, then use the same command with `--installed`. Record the two builds separately.
   Each launch creates a disposable profile, uses a free loopback port and requests exit
   after twenty minutes. Close the test window to finish early. The launcher owns a
   Windows Job to clean up any remaining test children. Verify model unload in the UI
   before closing. Cleanup by the launcher cannot establish normal product shutdown.
3. Use Skydive through the Computer Use skill. Identify the exact window, observe,
   perform one action, refresh and verify the outcome. Repeat with both peers on the
   same hardware. Use disposable chats, equivalent starting states, the same local GGUF
   and context where applicable and one loaded model at a time. Avoid real user data.
   Never change permissions, purchase services or bypass a blocked desktop to get a score.
4. Record each observation with its action count, result, any friction and a redacted
   evidence reference. A later observation supersedes the same cell within the pass.
   Keep browser fixtures, inaccessible windows, missing prerequisites and mismatched
   conditions out of the numeric scores. Use `blocked` and state why.

| Task | Required result | Smooth action budget |
| --- | --- | ---: |
| chat | From the ready workspace, start a blank chat and focus the composer | 2 |
| picker | From chat, open the model picker and identify the active choice or empty state | 2 |
| discover | From chat, search for the same model name and identify the matching GGUF | 4 |
| settings | From chat, open general settings and return to the same chat | 3 |
| load | From the local library, select the test GGUF and verify ready state | 4 |
| reply | In ready chat, submit “Reply with only 42” and receive exactly 42 locally | 2 |
| stop | During a long answer, stop, verify output ceases and send the 42 prompt again successfully | 4 |
| unload | From chat, unload and verify the model is no longer resident | 4 |

Count each click, keyboard command or text entry as one action. Award 2 for completion
inside the budget with clear feedback and no retry, 1 for verified completion with extra
steps, unclear feedback or retry, and 0 for a reproduced product failure. An environmental
blocker stays unscored. Each app has 16 possible points. Do not compare partial totals.

```powershell
.\.venv\Scripts\python.exe scripts/project_board.py observe models-01 lm picker 2 "Example only, one click revealed the selected model"
.\.venv\Scripts\python.exe scripts/project_board.py observe models-01 unsloth picker blocked "Window unavailable"
.\.venv\Scripts\python.exe scripts/project_board.py check models-01
```

Use app keys `rasputin`, `lm` and `unsloth`. The check exits 1 for missing or blocked
observations, a missing browser suite or agent report, unfinished agents, any Rasputin failure or a loss against either peer on
any workflow. It exits 0 only when all these conditions clear. The check evaluates
reported evidence. It cannot drive Windows or authenticate a self-reported observation.
Do not mark the QA agent done while required regression checks or high-impact defects
remain open. Continue with the highest-impact reproducible gap and rerun after fixes.
If external access is blocked, report the exact limitation and preserve the incomplete
pass for resumption. Report parity only for these workflows on the tested build.
