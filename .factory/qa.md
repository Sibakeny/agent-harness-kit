# QA recipe for Agent Harness Kit

The file a QA role follows to judge whether this repository's app is fit to release. Four parts, always in this order: Start, Flows, Release, Never. You have a shell, Python 3.12 or newer, Node 22 or newer, and this repository checked out at the commit under check. You have never seen it before; everything you need is here. The product is a Kiro Crew app: a page (React, `ui/`) over a Python backend (`backend/`), plus a "software factory" that is a second program and is never started by this recipe.

## Start

What you start: the app's committed page, `ui/dist/index.mjs`, in a headless browser outside Kiro Crew, in front of the app's real backend reading made-up records. Nothing of the machine's own Kiro Crew is read or written.

1. Build, from the repository root. About a minute; `npm ci` reaches the npm registry once.

   ```bash
   (cd ui && npm ci --no-audit --no-fund && npm run build && npm run qa:build)
   git status --porcelain ui/dist
   ```

   `npm run build` writes `ui/dist/index.mjs`; the second command must print nothing. If it prints a line, the committed page is stale: a release finding (see Release), and you still test what is committed: run `git checkout -- ui/dist` before you go on. `npm run qa:build` writes `qa/preview/dist/`, which git ignores.

2. Start the server. Pick another port if 8765 is taken.

   ```bash
   python3 qa/preview/serve.py --port 8765 > /tmp/ahk-qa-serve.log 2>&1 &
   echo $! > /tmp/ahk-qa-serve.pid
   ```

   Wait until the first line of `/tmp/ahk-qa-serve.log` starts with `ready http://127.0.0.1:8765/`; it comes within five seconds and names the made-up home in parentheses. That folder must not be `~/.kiro`. If the line does not come, the log says why; do not go on.

3. Check the browser: `node qa/preview/browser.mjs which` prints the binary it will use. If it says none was found (exit 2), set `AHK_QA_BROWSER` to a Google Chrome, Chromium or Microsoft Edge binary and run it again.

4. The address is `http://127.0.0.1:8765/`. `?theme=light` or `?theme=dark` picks the theme, `?lang=en` or `?lang=ja` the language, `?sdk=6` plays an older dashboard. Without a query: light, English.

5. The two commands you operate the page with:

   ```bash
   node qa/preview/browser.mjs shots http://127.0.0.1:8765 <folder> [--lang ja] [--width 720 --height 1000] [--views now,kit]
   node qa/preview/browser.mjs eval <url> '<javascript>'
   ```

   `shots` opens every view from a fresh page and writes `<view>-light.png` and `<view>-dark.png` into the folder; the views are `now`, `factory`, `factory-detail`, `factory-attention`, `factory-create`, `factory-settings`, `factory-status`, `agents`, `agent-edit`, `spend`, `kit`, `install`. It writes `errors.txt` beside them with every page error, console error, failed load, view it could not reach, and view whose words differ between light and dark; the file is empty when there was nothing, and the exit code is 1 when it is not. `eval` opens the address, waits for the page to be drawn, evaluates the JavaScript (a promise is awaited) and prints the value. On the page, `__ahkPreview.setLocale('ja')` and `__ahkPreview.setTheme('dark')` switch without a reload. Elements are found by `data-testid`; the ones named below exist in the page.

   Put the pictures in a folder outside the repository, such as `/tmp/ahk-qa/<name>`, and name that folder in your findings. Open the pictures and read them; a flow is not done until you have looked.

6. Stop: `kill $(cat /tmp/ahk-qa-serve.pid)`. The made-up home is removed with it. Stop nothing else.

The made-up data, so you know what to expect. The clock stands at 2026-12-23T06:26:40Z (UTC) in every answer. Agents: `ahk-developer` (from the kit, running), `kirocrew` (Kiro Crew's built-in, running in the chat "Project A chat"), `ahk-quality` (a kit agent changed by hand), `my-helper`, `notes`, and `broken.json`, which cannot be read; plus a finished run of `ghost-agent`, which has no definition. Spend: dollars for most, credits for `notes`, an estimated amount for `ahk-developer`. Factory: five requests, `req-0123456789ab` building, `req-0123456789ac` awaiting approval, `req-00000000cafe` needs attention (CI failed repeatedly on unit u1), `req-ba9876543210` received, `req-000000000d0e` done; the resident process reports alive; one settled action. No resident process runs: a press puts an action in the inbox and it stays there. The dashboard's own routes are a stand-in: Install and Save write into the made-up home, so later views show the change; approvals are an empty list; the project picker is a text field.

## Flows

Each flow says what to do and what must be seen. Anything else you see that a person would mind is a finding too. Run the picture flows (1, 16, 17) first, on a fresh server: the presses in the later flows change the made-up data (an approval sent in flow 5 takes the Approve button away, an install in flow 14 leaves nothing to install), and `shots` then cannot reach `factory-detail`, `kit` and `install`. Start the server again whenever you want the start state back.

1. Every view, light and dark. `shots http://127.0.0.1:8765 /tmp/ahk-qa/en` exits 0 and `errors.txt` is empty. Twenty-four pictures. In each: the title "Agent Harness Kit", the subtitle, the link "Send a request or bug report on GitHub", and the nav with Now, Factory (with the count 2), Agents, Spend, Kit. Nothing says "Loading", no empty frame, no red notice except where a flow below expects one. In the dark pictures every word is readable and no box stays white.

2. Now. `now-light.png`: the counts Running 2, Idle 1, Done 1; a picture with the chat `kirocrew` "Project A chat" on the left and `ahk-developer` (running) and `ghost-agent` (done) on the right, joined by lines; the aside "Selected" with Name, Kind, Agent, State, Started, Last update, Folder; under "The picture as a table" the same three rows. Pressing "All" (`live-show-all`) shows what is older as well (the note says one more). The legend names the shapes and the line.

3. A project. On Now, "Choose a project" (`project-pick`) opens a dialog with a folder field prefilled with the made-up project; Open (`preview-project-open`) closes it and the bar names the folder (`project-path`). The Agents view then lists only what moved in that project, `ahk-developer`, `kirocrew` and `ghost-agent`, and the project's own `review-helper` (origin "Project", dormant); "Clear" (`project-clear`) brings all six back. The choice is kept when you reload the page.

4. Factory list. `factory-light.png`: "2 requests are waiting for you"; five rows, the one that needs attention first, then the one awaiting approval, then the others; each with title, source link, state, "now and next", units with their pull requests, and a cost. The filter by state (`factory-filter-state`) narrows the rows; "Read again" (`factory-list-reload`) leaves them as they are; the line under the table says when it was read.

5. A request awaiting approval. `factory-detail-light.png`: title "Show each request's cost on the list", the strip of states up to "Awaiting approval", the plan table with units u1 and u2, "The whole plan" with the five files (requirements, design, the design for programs, the plan, the units), and the approval box with the Approve button (`factory-detail-approve`). Press it with `eval`: the button goes, and within five seconds a status says "Waiting for the factory to accept it", with the action's id; it never says done, because no factory runs here. Open Factory status afterwards: one action waits in the inbox.

6. A request that needs attention. `factory-attention-light.png`: "Needs attention", the red box with the reason (the automatic checks failed repeatedly), the unit it concerns, the pull request link, Resume (`factory-detail-resume`) and Cancel (`factory-detail-cancel`). Cancel asks for a yes (`factory-detail-cancel-yes`) or no (`factory-detail-cancel-no`); No closes the question and nothing is sent.

7. The other requests. Open `req-0123456789ab` (building): u1 awaiting CI with PR 101, u2 queued, the runs with their roles and models, the history, the cost. Open `req-000000000d0e` (done): both units merged. Open `req-ba9876543210` (received): no plan yet, no buttons but Cancel. "Back to the list" (`factory-detail-back`) returns to the list at its top.

8. New request. `factory-create-light.png`: the form with title, body and repository (`factory-create-title`, `factory-create-body`, `factory-create-repo`), a size counter, Send (`factory-create-send`). Send with an empty title: an error at the form, nothing sent. Send with a title and a body: the page says it was accepted and offers to write another.

9. Settings. `factory-settings-light.png`: the repository and branch, the merge method, the cost ceiling, the model and effort per role with their defaults, Save (`factory-settings-save`). Change the ceiling and save: the page says the change was handed to the factory, not that it is in force.

10. Factory status. `factory-status-light.png`: alive, the process id, the version, the last tick at 06:26, the gateway, the token source, the writes in the last hour, the protected branch, how it was started, how to stop it, and the start command for the terminal. Reload (`factory-status-reload`) changes nothing.

11. Agents. `agents-light.png`: the chips Running 2, Dormant 3, No definition 1; six rows with name, status, origin, model, last active, runs, tags; "Definition files that could not be read (1)" opens to `broken.json` with the reason. The filters by origin and tag (`agent-filter-origin`, `agent-filter-tag`) narrow the rows. "Days until dormant" (`settings-days`) saved with a smaller number marks more agents dormant, and the page says "Saved".

12. Agent detail and edit. `agent-edit-light.png`: the form with description, model, prompt, tools as tick boxes and other tools (`agent-form`). Change the description of `my-helper` and Save (`agent-save`): the page says "Saved" and the detail shows the new text. Cancel (`agent-cancel`) leaves the file alone. Add a tag (`agent-tag-input`, `agent-tag-add`) and remove it (`agent-tag-remove-<tag>`): the list's Tags column follows.

13. Spend. `spend-light.png`: the switch 7, 30, 90 days (`spend-days-7` and so on) changes the total and the rows; the most expensive first; `ahk-developer` with an amount marked "about" (estimated), `notes` in credits, a row with no name. A row's breakdown (the `summary` inside `spend-row-<name>`) opens by model and by use. No problems are listed.

14. Kit. `kit-light.png`: eleven cards, "Installed 2 / 11": `ahk-developer` installed, `ahk-quality` installed with changed contents, nine not installed. "Select everything not installed" (`kit-select-missing`) selects nine and enables Install (`kit-install`). "See the files to write" (`kit-see-files`) lists nine files with their contents (`install-light.png`). Install: the page says "Finished", names the nine, and every card but `ahk-quality` says Installed. Tick Overwrite on `ahk-quality`, select it and install: it says Installed, and the Agents view shows its description from the kit.

15. The page recovers. With the page open on Now, stop the server (step 6). Within a few seconds the view shows its failure notice and keeps the last picture. Start the server again on the same port: the page reads again by itself, and the notice goes.

16. Japanese. `shots http://127.0.0.1:8765 /tmp/ahk-qa/ja --lang ja` exits 0 with an empty `errors.txt`. The nav reads いま, 工場, エージェント, 費用, キット; every heading, button, state and note is in Japanese; dates are in the Japanese form; only names (agents, files, repositories, `u1`) stay in Latin letters. Compare a view with its English picture: the same rows, the same numbers.

17. Narrow width. `shots http://127.0.0.1:8765 /tmp/ahk-qa/narrow --width 720 --height 1000` exits 0 with an empty `errors.txt`. The nav is a row above the content, the factory's pages a row of their own under it; on Agents the list and the detail take turns, with "Back to the list" above the detail; nothing is cut off at the right: `eval` with `document.documentElement.scrollWidth <= 720` prints true on each view, and a table that is wider scrolls inside its own frame.

18. An older dashboard. `http://127.0.0.1:8765/?sdk=6`: the project bar has a text field and Open instead of "Choose a project"; a request's page has no approval button for a role's start and says to answer under Approvals in the dashboard; everything else works as above.

19. Reading aloud. With `eval`: the nav is a `nav` with an `aria-label`; each view is a `section` with an `aria-label`; every button has a text or an `aria-label`; the count beside Factory carries words for a screen reader; the live picture's facts stand in a table. Focus is visible on a nav button after `document.querySelector('[data-testid=tab-agents]').focus()`.

## Release

A release of this app is a commit on `main` that the App Store's catalog is pointed at. The release is the whole of these; check each, and name the ones that fail.

- `app.json`: `version` is the version being released and is greater than the last one in `docs/releases/`; `minKiroCrewVersion` is stated; the six light and six dark screenshots it lists exist under `assets/screenshots/`; the description, highlights and the Japanese texts under `l10n.ja` describe the page you tested, with nothing promised that is not there.
- `docs/releases/<version>.md` exists for that version and records what was checked, the text of the catalog pull request, and the steps that publish it.
- `ui/dist/index.mjs` is committed and equal to what `npm run build` produces (Start, step 1); CI fails on a difference.
- The store pictures under `assets/`: `assets/screenshots/*-light.png` and `*-dark.png`, 1200 pixels wide, each under 1 MiB, showing the page as it is now (compare with your pictures from flow 1: the same views, the same words, no stale label), with no mail address, no key, no folder of a real machine and no name of a person in them; `hero-light.png`, `hero-dark.png` and `icon.png` present; the README's pictures the same files.
- The two READMEs (`README.md`, `README.ja.md`) agree: the three `diff` commands in `docs/development.md`, section "The two READMEs", print nothing.
- `bash scripts/check.sh` passes (it builds the page, runs the Python and the page tests; a few minutes).
- Nothing committed holds a secret, a token, a machine path or a private address: `git grep -nE '(AKIA|ghp_|sk-ant|/Users/|/home/)'` over the commit finds nothing but documented examples.
- `python3 scripts/store_check.py --local` is what the catalog's maintainers run; it clones the catalog from GitHub, so run it only where the network is allowed, and report its output.

## Never

- Never install or enable the app in Kiro Crew, and never run `kirocrew` against it. The preview is the only way you open the page.
- Never write under `~/.kiro`. The server points the backend at a made-up home before it starts and refuses to start otherwise; check the folder the ready line names. Never set `AHK_KIRO_HOME` or `AHK_DATA_DIR` to a real folder.
- Never push, never open or change a pull request, never comment on GitHub or anywhere outside this machine. `gh` and `git push` are not yours here.
- Never change files of the repository under check. The build may touch `ui/node_modules`, `ui/dist` (which must come out identical) and `qa/preview/dist`; your pictures go outside the repository. `git status --porcelain` must be empty when you are done, apart from those.
- Never start the real factory: no `python3 -m factory.resident`, no `--start-with`, no `scripts/` that reach GitHub except `store_check.py` where the network is allowed.
- Never read secrets: no `.env`, no `~/.aws`, no `~/.ssh`, no environment values with keys in them.
- Never leave the server running: stop it by the pid you wrote down, and stop nothing else.
- Never run `/aidlc` or touch `aidlc/`.
