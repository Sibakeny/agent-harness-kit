"""The software factory's shared contract: its types, its state machine and its store interface.

The factory is two programs that share one folder under the app's data folder
(`docs/factory.md` is the design):

- the **resident process**, started by one documented command outside the
  app's sandbox, the only writer of factory state: it polls GitHub, drives the
  stages, starts the kit roles with `kirocrew spawn run`, and writes the whole
  state file with a temporary file and a rename;
- the **app backend**, which reads that state and writes the person's actions
  (approve, create a request, resume, cancel, settings) as action files the
  resident process picks up. When a person started the resident process with
  `--start-with app`, it also has Kiro Crew start the roles, from the app's own
  copies of them in `agents/`.

What both programs and the page agree on, with no GitHub call, no spawn and no
file of the real store in it:

    model.py    the types (request, unit, stage run, approval, event, action, settings, status, the API answers) and their strict JSON
    machine.py  the state and stage names, the transition tables as data, and `apply(request, event, settings)`
    store.py    the `Store` interface and `MemoryStore`, the in-memory fake every real store must match
    ports.py    the `GitHubApi` interface and `FakeGitHub`, the write budget, and `CostOf`, the cost reader's signature
    texts.py    the whole texts a person reads before approving, and `plan_hash`

Both programs:

    disk_store.py  the store on disk
    cost.py        what a request cost, from the usage lines

The backend alone:

    api.py      the answers under `/api/factory/`, and the action a press leaves in the inbox
    starter.py  the starts the resident process asks for, handed to Kiro Crew

The resident process alone:

    resident.py  the tick, the recovery after a restart, and the start command
    autostart.py the launchd job that starts it at login and again when it dies (macOS)
    runner.py    starting a role, looking at the runs, and the form of what a role hands back
    starts.py    the second way to start one: asking the backend for it (`starter.py` uses its names and forms)
    briefs.py    the task text of every stage
    worktree.py  the factory's own copy of the repository, and a folder for each unit
    github.py    the real `GitHubApi`, over `gh`
    redact.py    secrets out of a text, and marks for what a person would not see

The same shapes are `ui/src/factoryTypes.ts` for the page, and
`tests/fixtures/factory/api/*.json` are examples of every answer and request
body the page uses; `tests/test_factory_model.py` keeps the three in step.
Standard library only.
"""
