// The page: a nav to five views (the live picture, the factory, the agents, what they cost, the kit), and above the ones it
// means something to, a project to narrow by. The dormant threshold is the agents' own.

import * as sdk from '@kirocrew/app-sdk'
import { Btn, PageHeader } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { AgentsPanel } from './AgentsPanel'
import { client as makeClient, failure } from './api'
import { factoryClient } from './factory/api'
import { APPROVALS_LEVEL, approvalsClient } from './factory/approvals'
import { FactoryTab } from './factory/FactoryTab'
import { useWaitingCount } from './factory/parts'
import { useFactoryPlace } from './factory/place'
import { factoryWordsFor } from './factory/words'
import { KitPanel } from './KitPanel'
import { LiveGraph } from './LiveGraph'
import { hostPart } from './hostParts'
import { Icon } from './icons'
import { requestAddress } from './request'
import { Failure, Loading, Screen } from './Screen'
import { SideNav, type View } from './SideNav'
import { SpendPanel } from './SpendPanel'
import { NARROW_STYLES, STYLES } from './styles'
import type { AgentRow, Inventory } from './types'
import { useWords } from './words'

const REMEMBERED = 'agent-harness-kit:project'
/** The views that show less once a project is chosen. The kit is the machine's, and the factory has a repository in its own settings. */
const NARROWED: readonly View[] = ['live', 'agents', 'spend']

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
  const [view, setView] = useState<View>('live')
  const place = useFactoryPlace()
  const waiting = useWaitingCount(factory, view === 'factory')
  const page = useRef<HTMLDivElement>(null)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  // What was thrown, not a sentence: the sentence is made when drawing, in the language of that moment.
  const [listError, setListError] = useState<unknown>(null)
  const [selected, setSelected] = useState<AgentRow | null>(null)
  const [opens, setOpens] = useState(0)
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

  // From another view the factory comes back at the page it was left on. A press on it while it is open leads to its list.
  const show = (next: View) => {
    if (next === 'factory' && view === 'factory') place.go('list')
    setView(next)
    setPicking(false)
  }

  // All views and all pages of the factory share one scroll box: the next one starts at its top, not where the last one was left.
  useLayoutEffect(() => {
    if (page.current) page.current.scrollTop = 0
  }, [view, place.page])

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

  const openRow = (row: AgentRow) => {
    setSelected(row)
    setOpens((before) => before + 1)
  }

  const openAgent = (name: string) => {
    const row = inventory?.agents.find((one) => one.name === name)
    if (!row) return
    openRow(row)
    show('agents')
  }

  const tagged = (tags: string[]) => {
    if (!selected) return
    const next = { ...selected, tags }
    setSelected(next)
    setInventory((before) => (before ? { ...before, agents: before.agents.map((row) => (row.name === next.name && row.origin === next.origin ? next : row)) } : before))
  }

  // Drawn with the agents only, the one view that says who is dormant. What was typed is held here, so it is there on the way back.
  const dormant = (
    // One box: a failure is as wide as the form and moves it nowhere.
    <div>
      <form className="ahk-bar" onSubmit={saveDays} data-testid="settings-form">
        <label className="ahk-note" title={words.settings.hint}>
          {words.settings.dormantDays}{' '}
          <input type="number" min={1} max={3650} value={days} onChange={(event) => setDays(event.target.value)} style={{ width: 72 }} data-testid="settings-days" />
        </label>
        <Btn type="submit" data-testid="settings-save">
          {words.settings.save}
        </Btn>
        {daysSaid && 'saved' in daysSaid ? (
          <span className="ahk-note" role="status">
            {words.settings.saved}
          </span>
        ) : null}
      </form>
      {daysSaid && 'thrown' in daysSaid ? <Failure data-testid="settings-error">{failure(daysSaid.thrown, words).message}</Failure> : null}
    </div>
  )

  return (
    <div className="ahk-root">
      <style>{STYLES}</style>
      <style>{NARROW_STYLES}</style>
      <PageHeader
        title={words.title}
        subtitle={words.subtitle}
        actions={
          <a className="ahk-request" href={requestAddress(version)} target="_blank" rel="noopener noreferrer" data-testid="request-link">
            <Icon name="out" size={14} />
            {words.request.label}
            {/* Said, not shown: the page stays where it is. A browser opens a tab, the desktop app the person's own browser. */}
            <span className="ahk-hidden">{words.request.newWindow}</span>
          </a>
        }
      />
      {/* Outside the frame: the picker is placed against the window, and a width container would take the window's place. */}
      {Picker && NARROWED.includes(view) ? <Picker open={picking} onOpenChange={setPicking} anchorRef={browse} startPath={project} onSelect={open} /> : null}
      <div className="ahk-frame">
        <div className="ahk-shell">
          <SideNav words={words} factoryWords={factoryWordsFor(words)} view={view} page={place.page} waiting={waiting} onView={show} onPage={place.go} />
          <div className="ahk-page" ref={page}>
            {view === 'factory' ? (
              <p className="ahk-bar ahk-note ahk-topbar" data-testid="factory-bar">
                {words.factoryBar}
              </p>
            ) : null}
            {NARROWED.includes(view) ? (
              <div className="ahk-bar ahk-topbar">
                <span className="ahk-scope" data-chosen={project ? 'true' : undefined}>
                  <Icon name="folder" size={16} />
                  <span className="ahk-path" data-testid="project-path">
                    {project || words.project.none}
                  </span>
                </span>
                <span className="ahk-grow" />
                {Picker ? (
                  <Btn ref={browse} onClick={() => setPicking(true)} data-testid="project-pick">
                    {words.project.pick}
                  </Btn>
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
              </div>
            ) : null}
            {/* Every view stays drawn and is only hidden, so a choice or a half-written text is there on the way back. */}
            <section aria-label={words.tabs.live} hidden={view !== 'live'}>
              <LiveGraph client={client} project={project} shown={view === 'live'} known={known} onOpen={openAgent} />
            </section>
            <section aria-label={words.tabs.factory} hidden={view !== 'factory'}>
              <FactoryTab client={factory} approvals={approvals} place={place} useWords={useWords} shown={view === 'factory'} />
            </section>
            <section aria-label={words.tabs.agents} hidden={view !== 'agents'}>
              <Screen title={words.list.heading} actions={view === 'agents' ? dormant : null}>
                {listError ? (
                  <Failure>
                    {failure(listError, words).message} <Btn onClick={() => void readAgents()}>{words.reload}</Btn>
                  </Failure>
                ) : null}
                {!inventory && !listError ? <Loading>{words.loading}</Loading> : null}
                {inventory ? (
                  <AgentsPanel client={client} inventory={inventory} project={project} selected={selected} opens={opens} onOpen={openRow} onSaved={() => void readAgents()} onTags={tagged} />
                ) : null}
              </Screen>
            </section>
            <section aria-label={words.tabs.spend} hidden={view !== 'spend'}>
              <SpendPanel client={client} project={project} shown={view === 'spend'} known={known} onOpen={openAgent} />
            </section>
            <section aria-label={words.tabs.kit} hidden={view !== 'kit'}>
              {view === 'kit' || inventory ? <KitPanel client={client} onInstalled={() => void readAgents()} /> : null}
            </section>
          </div>
        </div>
      </div>
    </div>
  )
}
