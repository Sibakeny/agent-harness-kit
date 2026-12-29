# QA recipe for Agent Harness Kit

This file is read by the factory's QA mode, from the default branch, when it checks a commit of this repository; its five roles follow it. The installed app never reads or runs it, and nothing in it is part of the app.

The file a QA role follows to judge whether this repository's app is fit to release. Four parts, always in this order: Start, Flows, Release, Never. You have a shell, Python 3.12 or newer, Node 22 or newer, and this repository checked out at the commit under check. You have never seen it before; everything you need is here. The product is a Kiro Crew app: a page (React, `ui/`) over a Python backend (`backend/`), plus a "software factory" that is a second program and is never started by this recipe.

## Start

What you start: the app's committed page, `ui/dist/index.mjs`, in a headless browser outside Kiro Crew, in front of the app's real backend reading made-up records under `/tmp/ahk-qa/home`. Nothing of the machine's own Kiro Crew is read or written. Everything of yours lives under `/tmp/ahk-qa/`; `shots/` below is the folder of pictures you were given for this run, and `/tmp/ahk-qa/shots` when you were given none.

0. Stop what an earlier run left. The server writes its process id to `/tmp/ahk-qa/serve.pid` and removes the file when it stops; a file still there means a server was left running or was killed outright.

   ```bash
   mkdir -p /tmp/ahk-qa
   if [ -f /tmp/ahk-qa/serve.pid ]; then
     pid=$(cat /tmp/ahk-qa/serve.pid)
     if ps -o command= -p "$pid" | grep -q 'qa/preview/serve.py'; then kill "$pid"; sleep 2; fi
     rm -f /tmp/ahk-qa/serve.pid
   fi
   rm -rf /tmp/ahk-qa/home
   ```

   Stop only a process whose command line names `qa/preview/serve.py`; a pid that belongs to anything else is stale, and you only remove the file. The server refuses a `--home` folder that already exists, so the last line goes before every start.

1. Build, from the repository root. About a minute; `npm ci` reaches the npm registry once.

   ```bash
   (cd ui && npm ci --no-audit --no-fund && npm run build && npm run qa:build)
   git status --porcelain ui/dist
   ```

   `npm run build` writes `ui/dist/index.mjs`; the second command must print nothing. If it prints a line, the committed page is stale: a release finding (see Release), and you still test what is committed: run `git checkout -- ui/dist` before you go on. `npm run qa:build` writes `qa/preview/dist/`, which git ignores.

2. Start the server. Whenever a flow says "start the server again", run step 0 and then this.

   ```bash
   python3 qa/preview/serve.py --port 8765 --home /tmp/ahk-qa/home --pid-file /tmp/ahk-qa/serve.pid > /tmp/ahk-qa/serve.log 2>&1 &
   ```

   Wait until the first line of `/tmp/ahk-qa/serve.log` reads `ready http://127.0.0.1:8765/ (home /tmp/ahk-qa/home/kiro)`; it comes within five seconds. If instead it reads `cannot listen on 127.0.0.1:8765`, the port is taken: run step 0 again with another port in place of 8765, and use that port in every command below. Any other line says why the server did not start; do not go on.

3. Check the browser: `node qa/preview/browser.mjs which` prints the binary it will use. If it says none was found (exit 2), set `AHK_QA_BROWSER` to a Google Chrome, Chromium or Microsoft Edge binary and run it again.

4. The address is `http://127.0.0.1:8765/`. `?theme=light` or `?theme=dark` picks the theme, `?lang=en` or `?lang=ja` the language, `?sdk=6` plays an older dashboard. Without a query: light, English.

5. The two commands you operate the page with:

   ```bash
   node qa/preview/browser.mjs shots http://127.0.0.1:8765 <folder> [--lang ja] [--width 720 --height 1000] [--views now,kit]
   node qa/preview/browser.mjs eval <url> '<javascript>' [--shot <file.png>] [--profile <dir>] [--width 720 --height 1000]
   ```

   `shots` opens every view from a fresh page and writes `<view>-light.png` and `<view>-dark.png` into the folder; the views are `now`, `factory`, `factory-detail`, `factory-attention`, `factory-create`, `factory-qa`, `factory-qa-detail`, `factory-settings`, `factory-status`, `agents`, `agent-edit`, `spend`, `kit`, `install`. It writes `errors.txt` beside them with every page error, console error, failed load, view it could not reach, and view whose words differ between light and dark; the file is empty when there was nothing, and the exit code is 1 when it is not.

   `eval` opens the address in a fresh page, waits until it is drawn, evaluates the JavaScript (a promise is awaited) and prints the value; `--shot` writes a picture of the page as it is after the expression ran; a failed expression is one line on stderr and exit 1. Every call opens a new browser with empty storage, so each expression does its own presses from the start view; `--profile /tmp/ahk-qa/profile` keeps the browser's storage from one call to the next, for a flow that needs it. The expressions below use the page's helpers under `window.__ahkPreview`: `q(id)` is the element with that `data-testid`, `click(id)` presses it, `type(id, text)` types into a field or picks a select's value as a person would (setting `.value` yourself does nothing to a React field), `until(id)` waits up to 15 seconds for the element and `until(() => condition)` for a condition, `setLocale('ja')` and `setTheme('dark')` switch without a reload. Every `data-testid` named below exists in the page.

   Pictures: `shots` writes into the folder you name, one folder per flow (`shots/1-views/`, `shots/16-ja/`, `shots/17-narrow/`); a step's picture is `shots/<flow>-<step>.png`, as named in each flow. Open the pictures and read them; a flow is not done until you have looked. Name every picture in your findings.

6. Stop: `kill $(cat /tmp/ahk-qa/serve.pid)`. The server removes the pid file; the made-up home under `/tmp/ahk-qa/home` stays for a look at what the page wrote, and step 0 removes it next time. Stop nothing else.

The made-up data, so you know what to expect. The clock stands at 2026-12-23T06:26:40Z (UTC) in every answer. Agents: `ahk-developer` (from the kit, running), `kirocrew` (Kiro Crew's built-in, running in the chat "Project A chat"), `ahk-quality` (a kit agent changed by hand), `my-helper`, `notes`, and `broken.json`, which cannot be read; plus a finished run of `ghost-agent`, which has no definition. The made-up project folder is `/tmp/ahk-qa/home/project-a`. Spend: dollars for most, credits for `notes`, an estimated amount for `ahk-developer`. Factory: five requests, `req-0123456789ab` building, `req-0123456789ac` awaiting approval, `req-00000000cafe` needs attention (CI failed repeatedly on unit u1), `req-ba9876543210` received, `req-000000000d0e` done; five QA runs, `qa-21e6dbf2940d` of the branch `feature/cost-column`, asked for on the page and stopped for its cost, `qa-f9b2013183b1` of the branch `fix/stage-timeout`, asked for on the page, in its first phase with one stage running for three minutes and two waiting (one for the other run's screen check, one for a place), `qa-040a8f57395a` of pull request #12, asked for by the label, in its first phase with two stages done, READY each, and one running for nine minutes, `qa-453ca434311f` of the tag `v0.3.0`, reported NOT-READY, `qa-e81f4494ea4f` of pull request #7, reported READY, with its report; the resident process reports alive, its last round twelve seconds before the clock; one settled action. No resident process runs: a press puts an action in the inbox and it stays there. The dashboard's own routes are a stand-in: Install and Save write into the made-up home, so later views show the change; approvals are an empty list; the project picker is a text field.

## Flows

Each flow says what to do and what must be seen. Anything else you see that a person would mind is a finding too. The presses in flows 5, 8, 9, 14 and 22 change the made-up data (an approval takes the Approve button away, a sent request or saved settings leave a waiting box where the form was, an install leaves nothing to install, a QA run asked for puts an action in the inbox), and `shots` then cannot reach `factory-detail`, `factory-create`, `factory-settings`, `kit` and `install`; so run the flows in this order: 1, 16, 17, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 18, 19, 20, 21, then 5, 14, 15 and 22. Start the server again whenever you want the start state back. In the commands, `P` stands for `http://127.0.0.1:8765` and `B` for `node qa/preview/browser.mjs`; write them out.

1. Every view, light and dark. `B shots P shots/1-views` exits 0 and `shots/1-views/errors.txt` is empty. Twenty-eight pictures. In each: the title "Agent Harness Kit", the subtitle, the link "Send a request or bug report on GitHub", and the nav with Now, Factory (with the count 3: two requests wait for a person, and one QA run stopped), Agents, Spend, Kit. Nothing says "Loading", no empty frame, no red notice except where a flow below expects one. In the dark pictures every word is readable and no box stays white.

2. Now. `shots/1-views/now-light.png`: the counts Running 2, Idle 1, Done 1; a picture with the chat `kirocrew` "Project A chat" on the left and `ahk-developer` (running) and `ghost-agent` (done) on the right, joined by lines; the aside "Selected" with Name, Kind, Agent, State, Started, Last update, Folder; under "The picture as a table" the same three rows. The legend names the shapes and the line. Then press "All" (`live-show-all`), which shows what is older as well:

   ```bash
   B eval P/ --shot shots/2-all.png '(async () => { const p = __ahkPreview; const before = document.querySelectorAll("[data-testid^=live-row-]").length; p.click("live-show-all"); await p.until(() => document.querySelectorAll("[data-testid^=live-row-]").length > before); return [before, document.querySelectorAll("[data-testid^=live-row-]").length] })()'
   ```

   prints `[3, 4]`, and the picture shows the fourth row.

3. A project. Three calls sharing one profile, so the page's storage carries over.

   ```bash
   rm -rf /tmp/ahk-qa/profile
   B eval P/ --profile /tmp/ahk-qa/profile --shot shots/3-dialog.png '(async () => { const p = __ahkPreview; p.click("project-pick"); await p.until("preview-project-input"); return p.q("preview-project-input").value })()'
   B eval P/ --profile /tmp/ahk-qa/profile --shot shots/3-agents.png '(async () => { const p = __ahkPreview; p.click("project-pick"); await p.until("preview-project-open"); p.click("preview-project-open"); await p.until("project-path"); p.click("tab-agents"); await p.until(() => document.querySelectorAll("[data-testid^=agent-row-]").length === 4); return [p.q("project-path").textContent, ...Array.from(document.querySelectorAll("[data-testid^=agent-row-]"), (row) => row.dataset.testid.slice(10))] })()'
   B eval P/ --profile /tmp/ahk-qa/profile '(async () => { const p = __ahkPreview; const kept = p.q("project-path").textContent; p.click("project-clear"); p.click("tab-agents"); await p.until(() => document.querySelectorAll("[data-testid^=agent-row-]").length === 6); return [kept, 6] })()'
   ```

   The first prints the made-up project folder, and the picture shows the dialog "Choose a project" with that folder in its field. The second prints the folder as the bar names it, then the four agents that moved in that project: `ahk-developer`, `kirocrew`, `ghost-agent` and the project's own `review-helper` (origin "Project", dormant). The third, a fresh page on the same profile, prints the folder again (the choice survived a reload), then 6: "Clear" brought all six back.

4. Factory list. `shots/1-views/factory-light.png`: "2 requests are waiting for you"; five rows, the one that needs attention first, then the one awaiting approval, then the others; each with title, source link, state, "now and next", units with their pull requests, and a cost; the line under the table says when it was read. The filter by state narrows the rows and "Read again" leaves them:

   ```bash
   B eval P/ --shot shots/4-filter.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-table"); p.type("factory-filter-state", "awaiting_approval"); await p.until(() => document.querySelectorAll("[data-testid^=factory-row-]").length === 1); p.type("factory-filter-state", ""); await p.until(() => document.querySelectorAll("[data-testid^=factory-row-]").length === 5); p.click("factory-list-reload"); await p.until("factory-list-refreshed"); return document.querySelectorAll("[data-testid^=factory-row-]").length })()'
   ```

   prints 5.

5. A request awaiting approval. `shots/1-views/factory-detail-light.png`: title "Show each request's cost on the list", the strip of states up to "Awaiting approval", the plan table with units u1 and u2, "The whole plan" with the five files (requirements, design, the design for programs, the plan, the units), and the approval box with the Approve button. Press it:

   ```bash
   B eval P/ --shot shots/5-approved.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-status"); p.click("factory-page-status"); const before = (await p.until("factory-status-inbox")).innerText; p.click("factory-page-list"); await p.until("factory-open-req-0123456789ac"); p.click("factory-open-req-0123456789ac"); await p.until("factory-detail-approve"); p.click("factory-detail-approve"); await p.until(() => !p.q("factory-detail-approve")); return [before, (await p.until("factory-waiting")).innerText] })()'
   B eval P/ '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-status"); p.click("factory-page-status"); await new Promise((done) => setTimeout(done, 1500)); return (await p.until("factory-status-inbox")).innerText })()'
   ```

   The first prints the count of "Actions waiting" in Factory status before the press (0 on a fresh server; flows 8 and 9 add one each), then the status box: "Waiting for the factory to accept it", the note that the action is written and the factory reads it on its next round, and "Action act-…" with "Checking the result"; in the picture the Approve button is gone. It never says done, because no factory runs here. The second prints the count again, one higher.

6. A request that needs attention. `shots/1-views/factory-attention-light.png`: "Needs attention", the red box with the reason (the automatic checks failed repeatedly), the unit it concerns, the pull request link, Resume and Cancel. Cancel asks for a yes or no, and No sends nothing:

   ```bash
   B eval P/ --shot shots/6-cancel-ask.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-open-req-00000000cafe"); p.click("factory-open-req-00000000cafe"); await p.until("factory-detail-cancel"); p.click("factory-detail-cancel"); await p.until("factory-detail-cancel-no"); const asked = p.q("factory-detail-cancel-ask").innerText; p.click("factory-detail-cancel-no"); await p.until(() => !p.q("factory-detail-cancel-ask")); return [asked, !!p.q("factory-detail-resume"), !!p.q("factory-detail-cancel")] })()'
   ```

   prints the question, then `true, true`: the question closed and both buttons are back.

7. The other requests.

   ```bash
   B eval P/ --shot shots/7-building.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-open-req-0123456789ab"); p.click("factory-open-req-0123456789ab"); await p.until("factory-detail-runs"); return [...document.querySelectorAll("[data-testid^=\"factory-unit-u\"]")].map((unit) => unit.innerText).concat(document.querySelectorAll("[data-testid^=factory-run-]").length) })()'
   B eval P/ --shot shots/7-done.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-open-req-000000000d0e"); p.click("factory-open-req-000000000d0e"); await p.until("factory-detail-plan"); return [...document.querySelectorAll("[data-testid^=\"factory-unit-u\"]")].map((unit) => unit.innerText) })()'
   B eval P/ --shot shots/7-received.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-open-req-ba9876543210"); p.click("factory-open-req-ba9876543210"); await p.until("factory-detail-cancel"); const seen = [p.q("factory-detail-plan").innerText, !p.q("factory-detail-approve"), !!p.q("factory-detail-cancel"), !!p.q("factory-detail-units-none")]; window.scrollTo(0, 400); p.click("factory-detail-back"); await p.until("factory-table"); return seen.concat(window.scrollY) })()'
   ```

   Building: u1 awaiting CI with PR 101, u2 queued, then 9 runs with their roles and models; the picture also shows the history and the cost. Done: both units merged. Received: "No plan yet.", then `true, true, true` (no Approve, a Cancel, no units yet) and then 0: "Back to the list" returned to the list at its top.

8. New request. `shots/1-views/factory-create-light.png`: the form with title, body and repository, a size counter, Send. An empty title is refused, a title with a body is sent:

   ```bash
   B eval P/ --shot shots/8-empty.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-create"); p.click("factory-page-create"); await p.until("factory-create-send"); p.click("factory-create-send"); await p.until("factory-create-missing"); return p.q("factory-create-missing").innerText })()'
   B eval P/ --shot shots/8-sent.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-create"); p.click("factory-page-create"); await p.until("factory-create-title"); p.type("factory-create-title", "A request from the QA recipe"); p.type("factory-create-body", "Made while following .factory/qa.md; nothing reads it."); p.click("factory-create-send"); return (await p.until("factory-waiting")).innerText })()'
   ```

   The first prints "Write a title." and the picture shows it at the form, with nothing sent. The second prints the status box that took the form's place: "Waiting for the factory to accept it", the note that the action is written and the factory reads it on its next round, and "Action act-…" with "Checking the result". It does not say the request was accepted, and the "Make another" button comes only once a factory has taken it, so it is not seen here.

9. Settings. `shots/1-views/factory-settings-light.png`: the repository and branch, the merge method, the cost ceiling, the model and effort per role with their defaults, Save. Change the ceiling and save:

   ```bash
   B eval P/ --shot shots/9-saved.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-settings"); p.click("factory-page-settings"); await p.until("factory-settings-cost_ceiling_usd"); p.type("factory-settings-cost_ceiling_usd", "42"); p.click("factory-settings-save"); return (await p.until("factory-waiting")).innerText })()'
   ```

   prints "Waiting for the factory to accept it" with the action's id and "Checking the result": the change was handed to the factory; the page does not claim it is in force, and "The factory accepted the settings." would come only from a running factory.

10. Factory status. `shots/1-views/factory-status-light.png`: alive, the process id, the version, the last tick at 06:26, the gateway, the token source, the writes in the last hour, the protected branch, how it was started, how to stop it, and the start command for the terminal. Reload changes nothing:

    ```bash
    B eval P/ '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-status"); p.click("factory-page-status"); await p.until("factory-status-facts"); const before = p.q("factory-status-facts").innerText; p.click("factory-status-reload"); await new Promise((done) => setTimeout(done, 1500)); return before === p.q("factory-status-facts").innerText })()'
    ```

    prints `true`.

11. Agents. `shots/1-views/agents-light.png`: the chips Running 2, Dormant 3, No definition 1; six rows with name, status, origin, model, last active, runs, tags; "Definition files that could not be read (1)" opens to `broken.json` with the reason. The filters narrow the rows, and a smaller "Days until dormant" marks more agents dormant:

    ```bash
    B eval P/ --shot shots/11-filter.png '(async () => { const p = __ahkPreview; p.click("tab-agents"); await p.until("agent-table"); const options = [...p.q("agent-filter-origin").options].map((option) => option.value).filter(Boolean); p.type("agent-filter-origin", options[0]); await p.until(() => document.querySelectorAll("[data-testid^=agent-row-]").length < 6); const narrowed = document.querySelectorAll("[data-testid^=agent-row-]").length; p.type("agent-filter-origin", ""); await p.until(() => document.querySelectorAll("[data-testid^=agent-row-]").length === 6); return [options[0], narrowed] })()'
    B eval P/ --shot shots/11-days.png '(async () => { const p = __ahkPreview; p.click("tab-agents"); await p.until("settings-days"); const before = p.q("agent-counts").innerText; p.type("settings-days", "3650"); p.click("settings-save"); await p.until(() => p.q("settings-form").innerText.includes("Saved") && p.q("agent-counts").innerText.includes("Idle")); return [before, p.q("agent-counts").innerText, p.q("agent-state-my-helper").innerText] })()'
    ```

    The first prints the first origin and a count below 6. The second prints the chips before (Running 2, Dormant 3, No definition 1) and after saving 3650 in place of the default 30 (Running 2, Idle 1, Dormant 2, No definition 1), then "Idle" for `my-helper`: a longer wait marks fewer agents dormant, and the form says "Saved."

12. Agent detail and edit. `shots/1-views/agent-edit-light.png`: the form with description, model, prompt, tools as tick boxes and other tools. Change the description of `my-helper` and Save, then a tag:

    ```bash
    B eval P/ --shot shots/12-saved.png '(async () => { const p = __ahkPreview; p.click("tab-agents"); await p.until("agent-open-my-helper"); p.click("agent-open-my-helper"); await p.until("agent-edit"); p.click("agent-edit"); await p.until("agent-field-description"); p.type("agent-field-description", "Changed by the QA recipe"); p.click("agent-save"); await p.until("agent-said"); await p.until(() => p.q("agent-description") && p.q("agent-description").innerText.includes("Changed by the QA recipe")); return p.q("agent-said").innerText })()'
    B eval P/ '(async () => { const p = __ahkPreview; p.click("tab-agents"); await p.until("agent-open-my-helper"); p.click("agent-open-my-helper"); await p.until("agent-edit"); p.click("agent-edit"); await p.until("agent-cancel"); p.type("agent-field-description", "Not to be kept"); p.click("agent-cancel"); await p.until("agent-edit"); const kept = p.q("agent-description").innerText; p.type("agent-tag-input", "qa"); p.click("agent-tag-add"); await p.until("agent-tag-remove-qa"); const tagged = p.q("agent-row-my-helper").innerText.includes("qa"); p.click("agent-tag-remove-qa"); await p.until(() => !p.q("agent-tag-remove-qa")); return [kept, tagged, p.q("agent-row-my-helper").innerText.includes("qa")] })()'
    ```

    The first prints "Saved. Only the fields you changed were written back." and the picture shows the new description. The second prints the kept description (Cancel left the file alone), `true` (the list's Tags column showed the tag) and `false` (it went with the tag).

13. Spend. `shots/1-views/spend-light.png`: the switch 7, 30, 90 days, the total, the most expensive first; `ahk-developer` with an amount marked "about" (estimated), `notes` in credits, a row with no name; no problems listed. The switch changes the total and a row's breakdown opens:

    ```bash
    B eval P/ --shot shots/13-breakdown.png '(async () => { const p = __ahkPreview; p.click("tab-spend"); await p.until("spend-table"); const start = p.q("spend-total").innerText; p.click("spend-days-7"); await p.until(() => p.q("spend-total").innerText !== start); const week = p.q("spend-total").innerText; p.click("spend-days-90"); await p.until(() => p.q("spend-total").innerText !== week); p.q("spend-row-ahk-developer").querySelector("summary").click(); await p.until(() => p.q("spend-row-ahk-developer").querySelector("details").open); return [week, p.q("spend-total").innerText] })()'
    ```

    prints the 7-day and the 90-day totals (dollars, credits and answers), the 90-day ones larger; the picture shows the breakdown of `ahk-developer` by model and by use.

14. Kit. `shots/1-views/kit-light.png`: eleven cards, "Installed 2 / 11": `ahk-developer` installed, `ahk-quality` installed with changed contents, nine not installed. Select, see the files, install, then overwrite the changed one:

    ```bash
    B eval P/ --shot shots/14-files.png '(async () => { const p = __ahkPreview; p.click("tab-kit"); await p.until("kit-select-missing"); p.click("kit-select-missing"); await p.until(() => !p.q("kit-install").disabled); p.click("kit-see-files"); await p.until(() => document.querySelectorAll("[data-testid^=kit-plan-]").length === 9); return [...document.querySelectorAll("[data-testid^=kit-plan-]")].map((row) => row.innerText) })()'
    B eval P/ --shot shots/14-installed.png '(async () => { const p = __ahkPreview; p.click("tab-kit"); await p.until("kit-select-missing"); p.click("kit-select-missing"); await p.until(() => !p.q("kit-install").disabled); p.click("kit-install"); await p.until("kit-result"); await p.until(() => [...document.querySelectorAll("[data-testid^=kit-state-]")].filter((state) => state.innerText.includes("Installed")).length === 11); return p.q("kit-result").innerText })()'
    B eval P/ --shot shots/14-overwritten.png '(async () => { const p = __ahkPreview; p.click("tab-kit"); await p.until("kit-overwrite-ahk-quality"); p.click("kit-overwrite-ahk-quality"); p.click("kit-pick-ahk-quality"); await p.until(() => !p.q("kit-install").disabled); p.click("kit-install"); await p.until("kit-result"); await p.until(() => !p.q("kit-state-ahk-quality").innerText.includes("changed")); p.click("tab-agents"); await p.until("agent-open-ahk-quality"); p.click("agent-open-ahk-quality"); await p.until("agent-description"); return p.q("agent-description").innerText })()'
    ```

    The first prints nine rows under "Files to write", each the path of the file and "Will be written as a new file" (the rows are closed; the picture shows them so). The second prints "Finished" with the nine names, and in the picture every card but `ahk-quality` says Installed. The third prints the description of `ahk-quality` as the kit has it, read in the Agents view after the card said Installed without "changed".

15. The page recovers. One call that watches the page for 30 seconds while you stop and start the server:

    ```bash
    B eval P/ --shot shots/15-recovered.png '(async () => { const seen = []; const end = Date.now() + 30000; while (Date.now() < end) { const now = document.body.innerText.includes("The connection failed") ? "failed" : "fine"; if (seen[seen.length - 1] !== now) seen.push(now); await new Promise((done) => setTimeout(done, 500)) } return seen })()' &
    watcher=$!
    sleep 5; kill $(cat /tmp/ahk-qa/serve.pid); sleep 10
    rm -rf /tmp/ahk-qa/home; python3 qa/preview/serve.py --port 8765 --home /tmp/ahk-qa/home --pid-file /tmp/ahk-qa/serve.pid > /tmp/ahk-qa/serve.log 2>&1 &
    wait $watcher
    ```

    prints `["fine", "failed", "fine"]` (lines `network: Failed to load resource` on stderr while the server was down are expected): the view showed "The connection failed. Please try again." while the server was down and kept its last picture, then read again by itself and the notice went; the picture shows the page whole. The server you started here is the one step 6 stops.

16. Japanese. `B shots P shots/16-ja --lang ja` exits 0 with an empty `errors.txt`. The nav reads いま, 工場, エージェント, 費用, キット; every heading, button, state and note is in Japanese; dates are in the Japanese form; only names (agents, files, repositories, `u1`) stay in Latin letters. Compare a view with its English picture: the same rows, the same numbers.

17. Narrow width. `B shots P shots/17-narrow --width 720 --height 1000` exits 0 with an empty `errors.txt`. The nav is a row above the content, the factory's pages a row of their own under it; on Agents the list and the detail take turns, with "Back to the list" above the detail; a table that is wider scrolls inside its own frame. Nothing is cut off at the right:

    ```bash
    B eval P/ --width 720 --height 1000 '(async () => { const p = __ahkPreview; const widths = {}; for (const tab of ["live", "factory", "agents", "spend", "kit"]) { p.click("tab-" + tab); await new Promise((done) => setTimeout(done, 400)); widths[tab] = document.documentElement.scrollWidth } return widths })()'
    ```

    prints 720 for every view.

18. An older dashboard. `P/?sdk=6`: the project bar has a text field and Open instead of "Choose a project"; everything else works as above.

    ```bash
    B eval 'P/?sdk=6' --shot shots/18-older.png '(async () => { const p = __ahkPreview; const bar = [!!p.q("project-input"), !p.q("project-pick")]; p.type("project-input", "/tmp/ahk-qa/home/project-a"); p.q("project-input").form.requestSubmit(); await p.until("project-path"); p.click("tab-agents"); await p.until(() => document.querySelectorAll("[data-testid^=agent-row-]").length === 4); return bar.concat(p.q("project-path").textContent) })()'
    ```

    prints `true, true` and the folder: the field took the typed folder, Open put it in the bar, and Agents shows the four of flow 3.

19. Reading aloud.

    ```bash
    B eval P/ --shot shots/19-focus.png '(async () => { const p = __ahkPreview; const unnamed = [...document.querySelectorAll("button")].filter((button) => !button.textContent.trim() && !button.getAttribute("aria-label")).length; const sections = [...document.querySelectorAll("section")]; p.q("tab-agents").focus(); return [document.querySelector("nav").getAttribute("aria-label"), sections.length > 0 && sections.every((section) => section.getAttribute("aria-label")), unnamed, p.q("tab-factory-waiting").textContent, !!p.q("live-table")] })()'
    ```

    prints "Views", `true`, 0, the count beside Factory with its words for a screen reader, and `true` (the live picture's facts stand in a table). In the picture the focused nav button Agents shows a focus ring.

20. QA list. `shots/1-views/factory-qa-light.png`: the heading "QA" with "Read again" and "Run QA" beside it, over the table the line "Factory's last round:" with a time of day and "(12 s ago)", and the table "QA runs" with five rows, the one that stopped first: `feature/cost-column` (source "this page") "Needs attention" with the reason that the cost reached the ceiling and the amounts, "no verdict yet"; `fix/stage-timeout` (source "this page") "Checking (phase 1)"; PR #12 (source "label") "Checking (phase 1)"; `tag v0.3.0` (source "tag pushed") "Reported" and "NOT-READY (cannot be released)" in the danger colour; PR #7 (source "pull request opened") "Reported" and "READY (can be released)". Under each title, five small marks in the order works, safe, shape, eye, promise, each a glyph and a word, never a colour alone: a check and "READY" on a stage that is done, a filled dot and the minutes so far on one that runs, a hollow ring and the one word of its reason on one that waits, a dim dot on one not yet; under the marks "Last movement:" with a time of day and how long ago. Each row has the first twelve characters of its commit, a cost and a time. The same by the page's words:

    ```bash
    B eval P/ '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-qa"); p.click("factory-page-qa"); await p.until("factory-qa-table"); return [...document.querySelectorAll("[data-testid^=factory-qa-row-]")].map((row) => [row.dataset.testid.slice(15), row.querySelector("[data-testid^=factory-qa-state-]").innerText, row.querySelector("[data-testid^=factory-qa-verdict-]").innerText]) })()'
    ```

    prints the five rows in that order: `qa-21e6dbf2940d` "Needs attention" "no verdict yet", `qa-f9b2013183b1` "Checking (phase 1)" "no verdict yet", `qa-040a8f57395a` "Checking (phase 1)" "no verdict yet", `qa-453ca434311f` "Reported" "NOT-READY (cannot be released)", `qa-e81f4494ea4f` "Reported" "READY (can be released)". Then the marks of the two runs that are checking, and the factory's sign of life:

    ```bash
    B eval P/ '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-qa"); p.click("factory-page-qa"); await p.until("factory-qa-marks-qa-f9b2013183b1"); const marks = (id) => [...p.q("factory-qa-marks-" + id).children].map((mark) => [mark.dataset.state, mark.title]); return [marks("qa-f9b2013183b1"), marks("qa-040a8f57395a"), p.q("factory-qa-moved-qa-040a8f57395a").innerText, p.q("factory-qa-pulse").innerText, p.q("factory-qa-pulse").dataset.alive] })()'
    ```

    prints for `fix/stage-timeout` five pairs: `waiting` "QA: does it work: waiting (other run first)", `running` "QA: safety: running (3 min)", `waiting` "QA: shape of a release: waiting (no place)", `not_yet` "QA: the user's eye: not yet", `not_yet` "QA: the promise: not yet"; for PR #12: `running` "QA: does it work: running (9 min)", `finished` "QA: safety: done (READY)", `finished` "QA: shape of a release: done (READY)", then the two `not_yet`; then "Last movement:" with a time of day and "(9 min ago)"; then "Factory's last round:" with a time of day and "(12 s ago)", and `true`: the factory is alive, so the line does not say it may have stopped.

21. A QA run that was reported. `shots/1-views/factory-qa-detail-light.png`: the title "Show the cost of each request on the list", under it "pull request opened · PR #7 · Open on GitHub", the state "Reported", the verdict "READY (can be released)" in large letters, the sentence that commit 444444444444 is checked and a later push changes nothing, the table "The five stages" with a role, READY and a one-line summary on every row, and the report as text under "Report". Then the stopped run and the one that is NOT-READY:

    ```bash
    B eval P/ --shot shots/21-stopped.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-qa"); p.click("factory-page-qa"); await p.until("factory-qa-open-qa-21e6dbf2940d"); p.click("factory-qa-open-qa-21e6dbf2940d"); await p.until("factory-qa-detail-attention"); return [p.q("factory-qa-detail-attention").dataset.reason, p.q("factory-qa-detail-before").innerText, !!p.q("factory-qa-detail-resume"), !!p.q("factory-qa-detail-cancel"), p.q("factory-qa-detail-why").innerText, p.q("factory-qa-detail-ceiling").innerText] })()'
    B eval P/ --shot shots/21-not-ready.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-qa"); p.click("factory-page-qa"); await p.until("factory-qa-open-qa-453ca434311f"); p.click("factory-qa-open-qa-453ca434311f"); await p.until("factory-qa-detail-stages"); return [p.q("factory-qa-detail-source").innerText, p.q("factory-qa-detail-verdict").innerText, p.q("factory-qa-stage-verdict-qa_release").innerText, p.q("factory-qa-detail-whole-pr").querySelector("summary").innerText] })()'
    ```

    The first prints `cost_ceiling`, then "What to do next" naming "Cost ceiling per QA run (US dollars)" in Settings and that the factory resumes by itself once it is raised, `true, true` (Resume and Cancel are there), the detail "$10.42 of the $10.00 ceiling is spent", and the line under the cost that names the same setting; in the picture the red box has the two buttons, and Resume is not the filled one. The second prints the line under the title, which begins "tag pushed · tag v0.3.0 · Open on GitHub" and ends with the repository and `qa-453ca434311f` (the words a screen reader gets for the link are inside it), then "NOT-READY (cannot be released)" twice: the whole run's verdict and the verdict of the stage "QA: shape of a release" (the other four stages say READY), and "The tag message". Then the run with a stage running and two waiting:

    ```bash
    B eval P/ --shot shots/21-waiting.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-qa"); p.click("factory-page-qa"); await p.until("factory-qa-open-qa-f9b2013183b1"); p.click("factory-qa-open-qa-f9b2013183b1"); await p.until("factory-qa-detail-now-waiting"); return [p.q("factory-qa-detail-now-running").innerText, [...p.q("factory-qa-detail-now-waiting").children].map((one) => [one.dataset.reason, one.innerText]), p.q("factory-qa-stage-state-qa_function").innerText, p.q("factory-qa-stage-why-qa_function").innerText, p.q("factory-qa-stage-elapsed-qa_security").innerText, p.q("factory-qa-stage-state-qa_experience").innerText, p.q("factory-qa-detail-pulse").innerText] })()'
    ```

    The third prints the Now box: under "Roles running" the one line "QA: safety (ahk-devsecops, started 3 min ago)"; under "Stages waiting" `one_at_a_time` with "QA: does it work: Another QA run's "does it work" is running. The product and the browser run one at a time. (waiting 3 min)" and `no_place` with "QA: shape of a release: Every place for a run at the same time is taken. It starts when one is free. (waiting 3 min)"; then from the table "The five stages" the state "waiting" of the first stage with that same sentence under it, "3 min so far" for the second, "not yet" for the fourth; then "Factory's last round:" with a time of day and "(12 s ago)". In the picture the Now box has its heading "Now", the one role and the two stages, and the table has the columns Stage, Role, State, Started, Elapsed, Attempt, Verdict, Summary.

22. Run QA from the page. The form refuses an empty target and one with `..`, and sends a good one:

    ```bash
    B eval P/ --shot shots/22-refused.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-qa"); p.click("factory-page-qa"); await p.until("factory-qa-run"); p.click("factory-qa-run"); await p.until("factory-qa-send"); p.click("factory-qa-send"); await p.until("factory-qa-form-missing"); const empty = p.q("factory-qa-form-missing").innerText; p.type("factory-qa-target", "a..b"); p.click("factory-qa-send"); await p.until(() => p.q("factory-qa-form-missing").innerText !== empty); return [empty, p.q("factory-qa-form-missing").innerText, p.q("factory-qa-form-writes-nothing").innerText, p.q("factory-qa-runs-as-owner").innerText] })()'
    B eval P/ --shot shots/22-sent.png '(async () => { const p = __ahkPreview; p.click("tab-factory"); await p.until("factory-page-qa"); p.click("factory-page-qa"); await p.until("factory-qa-run"); p.click("factory-qa-run"); await p.until("factory-qa-target"); p.type("factory-qa-target", "#12"); p.click("factory-qa-send"); return (await p.until("factory-waiting")).innerText })()'
    ```

    The first prints "Name the target: a pull request number, a tag, a branch, or a commit.", then the sentence that says which characters a target may have and that `..` is not allowed, then that a run started from this page writes nothing to GitHub, then that the checked code runs with your account's rights; the picture shows the form with the sentence at the field, and nothing was sent. The second prints the box that took the form's place: "Waiting for the factory to accept it", the note that the action is written and the factory reads it on its next round, and "Action act-…" with "Checking the result". It never says done, because no factory runs here, and the list keeps its five runs.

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
- Never touch the machine's own agents in `~/.kiro/agents`, Kiro Crew's records under `~/.kiro/crew/` (sessions, subagents, usage), or the app's data folder. The server points the backend at `/tmp/ahk-qa/home` before it starts and refuses to start otherwise; the ready line names that folder, and it is the only home anything here writes. Never set `AHK_KIRO_HOME` or `AHK_DATA_DIR` to a real folder. Your own files, the pictures included, go under `/tmp/ahk-qa/` or the folder you were given, never under `~/.kiro`.
- Never push, never open or change a pull request, never comment on GitHub or anywhere outside this machine. `gh` and `git push` are not yours here.
- Never change files of the repository under check. The build may touch `ui/node_modules`, `ui/dist` (which must come out identical) and `qa/preview/dist`; your pictures go outside the repository. `git status --porcelain` must be empty when you are done, apart from those.
- Never start the real factory: no `python3 -m factory.resident`, no `--start-with`, no `scripts/` that reach GitHub except `store_check.py` where the network is allowed.
- Never read secrets: no `.env`, no `~/.aws`, no `~/.ssh`, no environment values with keys in them.
- Never leave the server running: stop it by the pid in `/tmp/ahk-qa/serve.pid`, and stop nothing else; a process you stop must have `qa/preview/serve.py` on its command line.
- Never run `/aidlc` or touch `aidlc/`.
