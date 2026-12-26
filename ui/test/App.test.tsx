/// <reference types="vite/client" />
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { WAITS } from '../src/factory/parts'
import type { FactoryStatus, RequestDetail, RequestList, Settings } from '../src/factoryTypes'
import { STYLES } from '../src/styles'
import { example, NO_ACTIONS, refusal, textOf } from './factorySample'
import { fakeBackend, setApi } from './sample-app'
import { setAppInfo, setLocale } from './sdk-stub'

const nav = () => screen.getByRole('navigation')
const navItems = () => within(nav()).getAllByRole('button')
/** The items the nav marks as the place the person is at. */
const here = () => [...document.querySelectorAll<HTMLElement>('[aria-current="page"]')].map((item) => item.dataset.testid)

describe('App', () => {
  it('has a nav of five views, real buttons that Tab reaches in their order, and shows the one that is pressed', async () => {
    const { api } = fakeBackend()
    setApi(api)
    render(<App />)
    const items = navItems()
    expect(items.map((item) => item.textContent)).toEqual(['いま', '工場', 'エージェント', '費用', 'キット'])
    expect(items.map((item) => [item.tagName, item.tabIndex])).toEqual(items.map(() => ['BUTTON', 0]))
    expect(here()).toEqual(['tab-live'])
    for (const view of ['agents', 'spend', 'kit', 'live']) {
      const item = screen.getByTestId(`tab-${view}`)
      item.focus()
      fireEvent.click(item)
      expect(here()).toEqual([`tab-${view}`])
      expect(document.activeElement).toBe(item)
      // Of the views, all still drawn, one is seen; it is named as its item is.
      expect(screen.getAllByRole('region', { name: /./ }).filter((one) => one.matches('.ahk-page > section')).map((one) => one.getAttribute('aria-label'))).toEqual([item.textContent])
    }
    await waitFor(() => screen.getByTestId('kit-panel'))
  })

  it('remembers the project and sends it to the backend', async () => {
    const { api, gets } = fakeBackend()
    setApi(api)
    render(<App />)
    fireEvent.click(screen.getByTestId('project-pick'))
    fireEvent.click(screen.getByText('pick /work/picked'))
    await waitFor(() => expect(screen.getByTestId('project-path').textContent).toBe('/work/picked'))
    expect(window.localStorage.getItem('agent-harness-kit:project')).toBe('/work/picked')
    await waitFor(() => expect(gets.some((path) => path.includes('/agents?project=%2Fwork%2Fpicked'))).toBe(true))
    fireEvent.click(screen.getByTestId('project-clear'))
    await waitFor(() => expect(screen.getByTestId('project-path').textContent).toContain('選んでいません'))
  })

  it('saves the dormant threshold and reads the list again', async () => {
    const { api, posts, gets } = fakeBackend()
    setApi(api)
    render(<App />)
    fireEvent.click(screen.getByTestId('tab-agents'))
    await waitFor(() => expect((screen.getByTestId('settings-days') as HTMLInputElement).value).toBe('30'))
    const before = gets.filter((path) => path.endsWith('/agents')).length
    fireEvent.change(screen.getByTestId('settings-days'), { target: { value: '60' } })
    fireEvent.submit(screen.getByTestId('settings-form'))
    await waitFor(() => expect(posts).toContainEqual({ path: '/apps/agent-harness-kit/api/settings', body: { dormant_days: 60 } }))
    await waitFor(() => expect(gets.filter((path) => path.endsWith('/agents')).length).toBeGreaterThan(before))
  })

  it('opens an agent from the list into the detail pane', async () => {
    const { api } = fakeBackend()
    setApi(api)
    render(<App />)
    fireEvent.click(screen.getByTestId('tab-agents'))
    await waitFor(() => screen.getByTestId('agent-open-my-helper'))
    fireEvent.click(screen.getByTestId('agent-open-my-helper'))
    await waitFor(() => expect(screen.getByTestId('agent-description').textContent).toBe('A helper the person wrote themselves.'))
  })

  it('shows the nav in English when the dashboard is in English and in Japanese when it is in Japanese', async () => {
    const tabs = () => navItems().map((item) => item.textContent)
    setLocale('en')
    const { api } = fakeBackend()
    setApi(api)
    const english = render(<App />)
    expect(tabs()).toEqual(['Now', 'Factory', 'Agents', 'Spend', 'Kit'])
    expect(nav().getAttribute('aria-label')).toBe('Views')
    expect(screen.getByTestId('project-path').textContent).toContain('No project chosen')
    await waitFor(() => screen.getByTestId('agent-table'))
    english.unmount()
    setLocale('ja-JP')
    render(<App />)
    expect(tabs()).toEqual(['いま', '工場', 'エージェント', '費用', 'キット'])
    await waitFor(() => screen.getByTestId('agent-table'))
  })

  it('draws the whole page again in the new language when the language is switched', async () => {
    const { api } = fakeBackend()
    setApi(api)
    render(<App />)
    fireEvent.click(screen.getByTestId('tab-agents'))
    await waitFor(() => screen.getByTestId('agent-open-my-helper'))
    fireEvent.click(screen.getByTestId('agent-open-my-helper'))
    await waitFor(() => screen.getByTestId('agent-edit'))
    expect(screen.getByTestId('agent-state-my-helper').textContent).toBe('休眠')
    expect(screen.getByTestId('agent-edit').textContent).toBe('編集する')
    act(() => setLocale('en'))
    expect(navItems().map((item) => item.textContent)).toEqual(['Now', 'Factory', 'Agents', 'Spend', 'Kit'])
    expect(screen.getByTestId('agent-state-my-helper').textContent).toBe('Dormant')
    expect(screen.getByTestId('agent-edit').textContent).toBe('Edit')
    expect(screen.getByTestId('settings-save').textContent).toBe('Save')
    expect(screen.getByTestId('ledger-note').textContent).toContain('every 10 minutes')
    fireEvent.click(screen.getByTestId('tab-kit'))
    await waitFor(() => expect(screen.getByTestId('kit-state-ahk-quality').textContent).toBe('Installed (contents changed)'))
    act(() => setLocale('ja'))
    expect(screen.getByTestId('kit-state-ahk-quality').textContent).toBe('導入済み（中身が変わっている）')
    expect(screen.getByTestId('ledger-note').textContent).toContain('10 分ごと')
  })
})

describe('sending a request', () => {
  const link = () => screen.getByTestId('request-link') as HTMLAnchorElement

  it('opens the form in the repository in a new window, with the version and nothing about the project', async () => {
    const { api } = fakeBackend()
    setApi(api)
    render(<App />)
    expect(screen.getByTestId('project-path').textContent).toContain('選んでいません') // there before a project is picked
    const address = new URL(link().href)
    expect(address.origin + address.pathname).toBe('https://github.com/Sibakeny/agent-harness-kit/issues/new')
    expect([...address.searchParams]).toEqual([
      ['template', 'request.yml'],
      ['version', '9.8.7'],
    ])
    expect(link().target).toBe('_blank')
    expect(link().rel).toBe('noopener noreferrer')
    // A screen reader hears that it opens elsewhere; a sighted person sees the label alone.
    expect(screen.getByRole('link', { name: /^GitHub で要望・不具合を送る\s*（別の画面で開きます）$/ })).toBe(link())
    // Picking a project and moving between the tabs changes nothing about the link: no project path, agent name or error text.
    fireEvent.click(screen.getByTestId('project-pick'))
    fireEvent.click(screen.getByText('pick /work/picked'))
    await waitFor(() => expect(screen.getByTestId('project-path').textContent).toBe('/work/picked'))
    for (const tab of ['factory', 'agents', 'spend', 'kit', 'live']) {
      fireEvent.click(screen.getByTestId(`tab-${tab}`))
      expect(link().href).toBe(address.href)
    }
    await waitFor(() => screen.getByTestId('kit-panel'))
  })

  it('is seen when the keyboard is on it, and leads to a form whose names and choices are in Japanese too', () => {
    expect(STYLES).toMatch(/\.ahk-request:focus-visible \{ outline: 2px solid var\(--accent\);/)
    const form = Object.values(import.meta.glob<string>('../../.github/ISSUE_TEMPLATE/request.yml', { query: '?raw', import: 'default', eager: true }))[0]
    const names = form.split('\n').filter((line) => /^ +(label:|- (?!type:))/.test(line))
    expect(names).toHaveLength(6)
    for (const name of names) expect(name).toMatch(/[A-Za-z].* \([^()]*[\u3040-\u30ff\u4e00-\u9fff][^()]*\)$/)
    for (const id of ['kind', 'request', 'version']) expect(form).toContain(`    id: ${id}\n`) // the link fills the version in by its id
  })

  it('carries no version on a dashboard that does not say one, and speaks the dashboard\'s language', () => {
    setAppInfo(false)
    setLocale('en')
    const { api } = fakeBackend()
    setApi(api)
    render(<App />)
    expect([...new URL(link().href).searchParams]).toEqual([['template', 'request.yml']])
    expect(screen.getByRole('link', { name: /^Send a request or bug report on GitHub\s*\(opens in a new window\)$/ })).toBe(link())
  })
})

describe('the factory tab', () => {
  afterEach(() => vi.useRealTimers())
  const FACTORY = '/apps/agent-harness-kit/api/factory'
  const later = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
  /** A factory as the backend answers for a data folder nothing ever ran in: no requests, no repository, no process. */
  const never = {
    [`${FACTORY}/requests`]: () => ({ now: '2026-12-23T00:00:00Z', requests: [] }) satisfies RequestList,
    [`${FACTORY}/status`]: () => ({ ...example<FactoryStatus>('status.json'), alive: false, pid: null, version: '', last_tick: null, gateway_reachable: null, unattended_possible: null, approval_mode: '', start_with: null, launched_by: null, token_source: 'none', warnings: [], inbox_pending: 0 }) as FactoryStatus,
    [`${FACTORY}/settings`]: () => ({ ...example<Settings>('settings.json'), repo: '' }),
    [`${FACTORY}/actions`]: () => NO_ACTIONS,
  }

  it('reads the factory’s pages only while its tab is open; from the other tabs only what the number on the tab needs, and seldom', async () => {
    vi.useFakeTimers()
    const { api, gets } = fakeBackend({ ...never, [`${FACTORY}/actions`]: () => ({ pending: [{ id: 'act-1', kind: 'settings', at: 1, by: 'me', request_id: null, data: {} }], settled: [] }) })
    setApi(api)
    render(<App />)
    const asked = () => gets.filter((path) => path.startsWith(FACTORY)).length
    await later(29000)
    // The requests and the QA runs, for the one number: nothing else.
    expect(gets.filter((path) => path.startsWith(FACTORY))).toEqual([`${FACTORY}/requests`, `${FACTORY}/qa`])
    await later(1000)
    expect(asked()).toBe(4)
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await later(90000)
    expect(asked()).toBe(4) // nobody sees the page
    hidden.mockRestore()
    // The settings page waits for a save that is in the inbox: it asks again and again.
    for (const page of ['list', 'create', 'qa', 'settings', 'status']) {
      fireEvent.click(screen.getByTestId('tab-factory'))
      fireEvent.click(screen.getByTestId(`factory-page-${page}`))
      await later(1000)
      const open = asked()
      await later(11000)
      if (page !== 'create') expect(asked(), page).toBeGreaterThan(open)
      fireEvent.click(screen.getByTestId('tab-live'))
      await later(0)
      const left = asked()
      await later(16000)
      expect(asked(), page).toBe(left)
    }
  })

  it('tells a person whose factory never ran what to do: nothing is there yet, it is not running, and how to start it', async () => {
    const { api } = fakeBackend(never)
    setApi(api)
    render(<App />)
    fireEvent.click(screen.getByTestId('tab-factory'))
    await waitFor(() => expect(screen.getByTestId('factory-list-empty').textContent).toContain('依頼はまだありません。'))
    fireEvent.click(await screen.findByTestId('factory-not-running-status'))
    await waitFor(() => expect(screen.getByTestId('factory-status-alive').textContent).toBe('動いていません'))
    expect(screen.getByTestId('factory-status-command').textContent).toMatch(/--repo owner\/name$/)
    expect(screen.getByTestId('factory-status-command-repo').textContent).toContain('書き換えてください')
    expect((screen.getByTestId('factory-status-before') as HTMLDetailsElement).open).toBe(true)
    for (const [page, said] of [['create', '工場を起動する時も、同じ名前にします。'], ['settings', '工場を起動する時に決めます。']]) {
      fireEvent.click(screen.getByTestId(`factory-page-${page}`))
      await waitFor(() => expect(screen.getByTestId(`factory-${page}`).textContent).toContain(said))
    }
    expect(screen.queryByTestId('tab-factory-waiting')).toBeNull()
  })

  it('says on the tab, from any other, how many requests wait for the person, and nothing when none does or it cannot be read', async () => {
    vi.useFakeTimers()
    const list = example<RequestList>('requests.json')
    const states = (...names: string[]) => names.map((state, index) => ({ ...structuredClone(list.requests[0]), request: { ...structuredClone(list.requests[0].request), id: `req-00000000000${index}`, state: state as never, runs: [] } }))
    let requests: RequestList['requests'] | null = states('needs_attention', 'awaiting_approval', 'building', 'done', 'cancelled', 'building')
    const status = example<FactoryStatus>('status.json')
    const { api } = fakeBackend({ ...never, [`${FACTORY}/requests`]: () => (requests ? { now: list.now, requests } : Promise.reject(refusal(500, 'server_error', 'x'))), [`${FACTORY}/status`]: () => status })
    setApi(api)
    render(<App />)
    await later(0)
    expect(screen.getByTestId('tab-live').getAttribute('aria-current')).toBe('page')
    expect(screen.getByTestId('tab-factory').textContent).toBe('工場 2 件の依頼があなたを待っています')
    // A role that may not start before the person allows it waits for the person too; the same run of a finished request does
    // not, nor one that only waits for a free place while the factory's warning is about the first.
    const starting = { ...example<RequestDetail>('request-detail.json').request.runs[0], status: 'starting' as const, ended_at: null, note: WAITS }
    requests[2].request.runs = [starting]
    requests[3].request.runs = [starting]
    requests[5].request.runs = [{ ...starting, note: '' }]
    status.warnings = ['runs_waiting_for_start_approval']
    await later(30000)
    expect(screen.getByTestId('tab-factory-waiting').textContent).toContain('3')
    requests = states('building', 'done')
    await later(30000)
    expect(screen.getByTestId('tab-factory').textContent).toBe('工場')
    requests = null
    await later(30000)
    expect(screen.getByTestId('tab-factory').textContent).toBe('工場')
  })

  it('says what to do when the running app is older than the page and knows no factory route', async () => {
    const gone = () => Promise.reject(refusal(404, 'not_found', 'not found'))
    const { api } = fakeBackend(Object.fromEntries(Object.keys(never).map((path) => [path, gone])))
    setApi(api)
    render(<App />)
    fireEvent.click(screen.getByTestId('tab-factory'))
    const old = '動いているアプリが、この画面より古い版です。Kiro Crew を再起動してください。'
    await waitFor(() => expect(screen.getByTestId('factory-list-error').textContent).toBe(old))
    for (const page of ['status', 'settings']) {
      fireEvent.click(screen.getByTestId(`factory-page-${page}`))
      await waitFor(() => expect(screen.getByTestId(`factory-${page}-error`).textContent).toBe(old))
    }
    // The other tabs are as they were.
    fireEvent.click(screen.getByTestId('tab-agents'))
    await waitFor(() => screen.getByTestId('agent-table'))
  })

  it('takes the project and the dormant days off the top while it is open, says why, and gives them back as they were', async () => {
    const { api } = fakeBackend(never)
    setApi(api)
    render(<App />)
    fireEvent.click(screen.getByTestId('tab-agents'))
    await waitFor(() => expect((screen.getByTestId('settings-days') as HTMLInputElement).value).toBe('30'))
    fireEvent.change(screen.getByTestId('settings-days'), { target: { value: '45' } })
    fireEvent.click(screen.getByTestId('tab-factory'))
    expect(screen.queryByTestId('project-path')).toBeNull()
    expect(screen.queryByTestId('settings-days')).toBeNull()
    expect(screen.getByTestId('factory-bar').textContent).toContain('選んだプロジェクトに関係なく')
    await waitFor(() => screen.getByTestId('factory-list-empty'))
    fireEvent.click(screen.getByTestId('tab-spend'))
    expect(screen.queryByTestId('factory-bar')).toBeNull()
    fireEvent.click(screen.getByTestId('tab-agents'))
    expect((screen.getByTestId('settings-days') as HTMLInputElement).value).toBe('45')
  })

  it('goes from the list to a request, its whole plan, and the approval of that text', async () => {
    const list = example<RequestList>('requests.json')
    const row = structuredClone(list.requests[0])
    Object.assign(row.request, { id: 'req-0000000000aa', state: 'awaiting_approval', attention: null, units: [], runs: [], frozen: null, approval: null, plan_hash: 'e'.repeat(64) })
    const { api, posts, gets } = fakeBackend({
      ...never,
      [`${FACTORY}/requests`]: () => ({ now: list.now, requests: [row] }),
      [`${FACTORY}/requests/detail`]: () => ({ now: list.now, ...row, folder_path: `/data/factory/${row.request.folder}`, outcomes: [] }),
      [`${FACTORY}/requests/text`]: () => textOf('plan', 'e'.repeat(64), 'req-0000000000aa'),
      [`${FACTORY}/requests/approve`]: () => ({ action: { id: 'act-9', kind: 'approve', at: 1, by: 'me', request_id: 'req-0000000000aa', data: { plan_hash: 'e'.repeat(64) } } }),
      [`${FACTORY}/actions`]: () => ({ pending: posts.length ? [{ id: 'act-9', kind: 'approve', at: 1, by: 'me', request_id: 'req-0000000000aa', data: { plan_hash: 'e'.repeat(64) } }] : [], settled: [] }),
    })
    setApi(api)
    render(<App />)
    fireEvent.click(screen.getByTestId('tab-factory'))
    fireEvent.click(await screen.findByRole('button', { name: /の詳細を開く/ }))
    await waitFor(() => expect(screen.getByTestId('factory-text-plan').textContent).toContain('1. The list shows what each request has cost so far.'))
    expect(gets).toContain(`${FACTORY}/requests/text?id=req-0000000000aa&of=plan`)
    fireEvent.click(screen.getByTestId('factory-detail-approve'))
    await waitFor(() => expect(screen.getByTestId('factory-waiting').textContent).toContain('act-9'))
    expect(posts).toEqual([{ path: `${FACTORY}/requests/approve`, body: { id: 'req-0000000000aa', plan_hash: 'e'.repeat(64) } }])
  })
})
