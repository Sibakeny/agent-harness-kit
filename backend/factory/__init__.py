"""The software factory's shared contract: its types, its state machine and its store interface.

The factory is two programs that share one folder under the app's data folder
(`docs/factory.md` is the design):

- the **resident process**, started by one documented command outside the
  app's sandbox, the only writer of factory state: it polls GitHub, drives the
  stages, starts the kit roles with `kirocrew spawn run`, and writes the whole
  state file with a temporary file and a rename;
- the **app backend**, which reads that state and writes the person's actions
  (approve, create a request, resume, cancel, settings) as action files the
  resident process picks up.

This package holds what both programs and the page agree on, and nothing that
runs: no GitHub call, no spawn, no file of the real store.

    model.py    the types (request, unit, stage run, approval, event, action, settings, status, the API answers) and their strict JSON
    machine.py  the state and stage names, the transition tables as data, and `apply(request, event, settings)`
    store.py    the `Store` interface and `MemoryStore`, the in-memory fake every real store must match
    ports.py    the `GitHubApi` interface and `FakeGitHub`, the write budget, and `CostOf`, the cost reader's signature

The same shapes are `ui/src/factoryTypes.ts` for the page, and
`tests/fixtures/factory/api/*.json` are examples of every answer and request
body the page uses; `tests/test_factory_model.py` keeps the three in step.
Standard library only.
"""
