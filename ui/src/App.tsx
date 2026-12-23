// The page: a project to narrow by, five tabs (the live picture, the factory, the agents, what they cost, the kit), and the dormant threshold.

import * as sdk from '@kirocrew/app-sdk'
import { Btn, PageHeader } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { AgentDetail } from './AgentDetail'
import { AgentList } from './AgentList'
import { client as makeClient, failure } from './api'
import { factoryClient } from './factory/api'
import { APPROVALS_LEVEL, approvalsClient } from './factory/approvals'
import { FactoryTab } from './factory/FactoryTab'
import { useWaitingCount } from './factory/parts'
import { KitPanel } from './KitPanel'
import { LiveGraph } from './LiveGraph'
import { hostPart } from './hostParts'
import { requestAddress } from './request'
import { SpendPanel } from './SpendPanel'
import { STYLES } from './styles'
import type { AgentRow, Inventory } from './types'
import { useWords } from './words'

const REMEMBERED = 'agent-harness-kit:project'

// The tabs by name only; what each is called comes from the words of the language in use.
const TABS = ['live', 'factory', 'agents', 'spend', 'kit'] as const
type Tab = (typeof TABS)[number]

function remembered(): string {
  try {
    return window.localStorage.getItem(REMEMBERED) ?? ''
  } catch {
    return ''
  }
}

export default function AgentHarnessKit() {
  const words = useWords()
  const api = sdk.useAppApi()
  const client = useMemo(() => makeClient(api), [api])
  const factory = useMemo(() => factoryClient(api), [api])
  const [project, setProject] = useState(remembered)
  const [picking, setPicking] = useState(false)
  const [typed, setTyped] = useState('')
  const browse = useRef<HTMLButtonElement>(null)
  const [tab, setTab] = useState<Tab>('live')
  const waiting = useWaitingCount(factory, tab === 'factory')
  const tabs = useRef<HTMLDivElement>(null)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  // What was thrown, not a sentence: the sentence is made when drawing, in the language of that moment.
  const [listError, setListError] = useState<unknown>(null)
  const [selected, setSelected] = useState<AgentRow | null>(null)
  const [days, setDays] = useState('')
  const [daysSaid, setDaysSaid] = useState<{ saved: true } | { thrown: unknown } | null>(null)

  const level = hostPart<number>('APP_SDK_LEVEL') ?? 0
  const approvals = useMemo(() => (level >= APPROVALS_LEVEL ? approvalsClient(api) : null), [api, level])
  const Picker = level >= 7 ? hostPart<NonNullable<typeof sdk.ProjectPicker>>('ProjectPicker') : undefined
  // The app's version as the dashboard says it, for the request link. An older dashboard has no such hook; the link then
  // carries no version. Whether the host has the hook does not change while the page lives, so the hooks stay in one order.
  const version = hostPart<typeof sdk.useAppInfo>('useAppInfo')?.()?.version

  const readAgents = useCallback(async () => {
    setListError(null)
    try {
      const next = await client.agents(project)
      setInventory(next)
      setDays((before) => before || String(next.dormant_days))
      setSelected((before) => (before ? next.agents.find((row) => row.name === before.name && row.origin === before.origin) ?? null : null))
    } catch (thrown) {
      setListError(thrown ?? new Error('unknown'))
    }
  }, [client, project])

  useEffect(() => {
    void readAgents()
  }, [readAgents])

  // Arrow keys move between the tabs, as they do in a tab list.
  const move = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length]
    setTab(next)
    tabs.current?.querySelector<HTMLElement>(`#ahk-tab-${next}`)?.focus()
  }

  const open = (path: string) => {
    setProject(path)
    setPicking(false)
    setSelected(null)
    setInventory(null)
    try {
      if (path) window.localStorage.setItem(REMEMBERED, path)
      else window.localStorage.removeItem(REMEMBERED)
    } catch {
      // Remembering the project is a convenience; the page works without it.
    }
  }

  const openTyped = (event: FormEvent) => {
    event.preventDefault()
    if (typed.trim()) open(typed.trim())
  }

  const saveDays = async (event: FormEvent) => {
    event.preventDefault()
    setDaysSaid(null)
    const value = Number(days)
    try {
      const saved = await client.saveSettings(Number.isInteger(value) ? value : -1)
      setDays(String(saved.dormant_days))
      setDaysSaid({ saved: true })
      await readAgents()
    } catch (thrown) {
      setDaysSaid({ thrown })
    }
  }

  const known = useMemo(() => new Set((inventory?.agents ?? []).map((row) => row.name)), [inventory])

  const openAgent = (name: string) => {
    const row = inventory?.agents.find((one) => one.name === name)
    if (!row) return
    setSelected(row)
    setTab('agents')
    tabs.current?.querySelector<HTMLElement>('#ahk-tab-agents')?.focus()
  }

  const tagged = (tags: string[]) => {
    if (!selected) return
    const next = { ...selected, tags }
    setSelected(next)
    setInventory((before) => (before ? { ...before, agents: before.agents.map((row) => (row.name === next.name && row.origin === next.origin ? next : row)) } : before))
  }

  return (
    <div className="ahk-root">
      <style>{STYLES}</style>
      <PageHeader
        title={words.title}
        subtitle={words.subtitle}
        actions={
          <a className="ahk-request" href={requestAddress(version)} target="_blank" rel="noopener noreferrer" data-testid="request-link">
            {words.request.label}
            {/* Said, not shown: the page stays where it is. A browser opens a tab, the desktop app the person's own browser. */}
            <span className="ahk-hidden">{words.request.newWindow}</span>
          </a>
        }
      />
      <div className="ahk-page">
        {/* The factory works on the repository of its own settings, and has no dormant agents: neither control means anything there. */}
        {tab === 'factory' ? (
          <p className="ahk-bar ahk-note ahk-topbar" data-testid="factory-bar">
            {words.factoryBar}
          </p>
        ) : (
          <div className="ahk-bar ahk-topbar">
            <span className="ahk-path ahk-grow" data-testid="project-path">
              {project || words.project.none}
            </span>
            {Picker ? (
              <>
                <Btn ref={browse} onClick={() => setPicking(true)} data-testid="project-pick">
                  {words.project.pick}
                </Btn>
                <Picker open={picking} onOpenChange={setPicking} anchorRef={browse} startPath={project} onSelect={open} />
              </>
            ) : (
              <form className="ahk-bar" onSubmit={openTyped}>
                <label className="ahk-note">
                  {words.project.typed}
                  <input type="text" value={typed} onChange={(event) => setTyped(event.target.value)} data-testid="project-input" />
                </label>
                <Btn type="submit">{words.project.open}</Btn>
              </form>
            )}
            {project ? (
              <Btn onClick={() => open('')} data-testid="project-clear">
                {words.project.clear}
              </Btn>
            ) : null}
            <form className="ahk-bar" onSubmit={saveDays} data-testid="settings-form">
              <label className="ahk-note" title={words.settings.hint}>
                {words.settings.dormantDays}{' '}
                <input type="number" min={1} max={3650} value={days} onChange={(event) => setDays(event.target.value)} style={{ width: 72 }} data-testid="settings-days" />
              </label>
              <Btn type="submit" data-testid="settings-save">
                {words.settings.save}
              </Btn>
              {daysSaid ? (
                <span className="ahk-note" role="status">
                  {'saved' in daysSaid ? words.settings.saved : failure(daysSaid.thrown, words).message}
                </span>
              ) : null}
            </form>
          </div>
        )}
        <div className="ahk-tabs" role="tablist" aria-label={words.tabsLabel} ref={tabs} onKeyDown={move}>
          {TABS.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              id={`ahk-tab-${name}`}
              className="ahk-tab"
              aria-selected={tab === name}
              aria-controls={`ahk-panel-${name}`}
              tabIndex={tab === name ? 0 : -1}
              onClick={() => setTab(name)}
              data-testid={`tab-${name}`}
            >
              {words.tabs[name]}
              {name === 'factory' && waiting > 0 ? (
                <>
                  {' '}
                  <span className="ahk-tabcount" data-testid="tab-factory-waiting">
                    {waiting}
                    <span className="ahk-hidden"> {words.tabWaiting}</span>
                  </span>
                </>
              ) : null}
            </button>
          ))}
        </div>
        <div role="tabpanel" id="ahk-panel-live" aria-labelledby="ahk-tab-live" hidden={tab !== 'live'}>
          <LiveGraph client={client} project={project} shown={tab === 'live'} />
        </div>
        <div role="tabpanel" id="ahk-panel-factory" aria-labelledby="ahk-tab-factory" hidden={tab !== 'factory'}>
          <FactoryTab client={factory} approvals={approvals} useWords={useWords} shown={tab === 'factory'} />
        </div>
        <div role="tabpanel" id="ahk-panel-agents" aria-labelledby="ahk-tab-agents" hidden={tab !== 'agents'}>
          {listError ? (
            <p className="ahk-notice" data-tone="error" role="alert">
              {failure(listError, words).message}{' '}
              <Btn onClick={() => void readAgents()}>{words.reload}</Btn>
            </p>
          ) : null}
          {!inventory && !listError ? <p className="ahk-muted">{words.loading}</p> : null}
          {inventory ? (
            <div className="ahk-layout">
              <AgentList rows={inventory.agents} problems={inventory.problems} project={project} selected={selected?.name ?? null} onSelect={setSelected} />
              {selected ? <AgentDetail key={`${selected.origin}:${selected.path || selected.name}`} client={client} row={selected} project={project} onSaved={() => void readAgents()} onTags={tagged} /> : null}
            </div>
          ) : null}
        </div>
        <div role="tabpanel" id="ahk-panel-spend" aria-labelledby="ahk-tab-spend" hidden={tab !== 'spend'}>
          <SpendPanel client={client} project={project} shown={tab === 'spend'} known={known} onOpen={openAgent} />
        </div>
        <div role="tabpanel" id="ahk-panel-kit" aria-labelledby="ahk-tab-kit" hidden={tab !== 'kit'}>
          {tab === 'kit' || inventory ? <KitPanel client={client} onInstalled={() => void readAgents()} /> : null}
        </div>
      </div>
    </div>
  )
}
