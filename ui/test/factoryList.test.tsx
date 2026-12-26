// The list: one row per request, those that need attention first, what each is doing now, its units and cost, read again every five seconds.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FactoryList, order } from '../src/factory/FactoryList'
import { STAGE_ROLE, WAITS } from '../src/factory/parts'
import { FACTORY_TABLES } from '../src/factory/words'
import { REQUEST_STATES, type Event, type FactoryStatus, type RequestList, type RequestState, type Settings, type StageRun, type UnitState } from '../src/factoryTypes'
import { TABLES } from '../src/words'
import { example, fakeFactory, later, refusal, running } from './factorySample'

const ja = FACTORY_TABLES.ja
const list = () => example<RequestList>('requests.json')
const rowOf = (answer: RequestList, state: string) => answer.requests.find((row) => row.request.state === state)!

async function show(over: Parameters<typeof fakeFactory>[0] = {}, props: Partial<Parameters<typeof FactoryList>[0]> = {}) {
  const fake = fakeFactory(over)
  const onOpen = vi.fn()
  const onCreate = vi.fn()
  const onStatus = vi.fn()
  await act(async () => {
    render(<FactoryList client={fake.client} words={props.words ?? ja} base={props.base ?? TABLES.ja} shown={props.shown ?? true} onOpen={onOpen} onCreate={onCreate} onStatus={onStatus} />)
  })
  return { ...fake, onOpen, onCreate, onStatus }
}
const rows = () => [...screen.getByTestId('factory-table').querySelectorAll('tbody tr')].map((row) => row.getAttribute('data-testid'))
const cell = (id: string, part: string) => screen.getAllByTestId(`factory-${part}-${id}`)

describe('FactoryList', () => {
  afterEach(() => vi.useRealTimers())

  it('puts the stopped request first, then the one waiting for approval, then the newest', async () => {
    await show()
    const expected = order(list().requests)
    expect(expected[0].request.state).toBe('needs_attention')
    expect(expected[1].request.state).toBe('awaiting_approval')
    expect(expected.slice(2).map((row) => row.request.updated_at)).toEqual([...expected.slice(2).map((row) => row.request.updated_at)].sort((a, b) => b - a))
    expect(rows()).toEqual(expected.map((row) => `factory-row-${row.request.id}`))
    expect(screen.getByTestId('factory-row-req-00000000cafe').getAttribute('data-attention')).toBe('true')
  })

  it('says each state in words, and where the request is as a row of steps', async () => {
    await show()
    const said = (state: string) => cell(rowOf(list(), state).request.id, 'state').map((one) => one.textContent)
    expect(said('needs_attention')).toEqual(['要注意'])
    expect(said('done')).toEqual(['完了'])
    expect(said('received')).toEqual(['受け取り済み'])
    expect(said('building')).toContain('製作中')
    expect(said('awaiting_approval')).toContain('承認待ち')
    expect(screen.getByTestId('factory-steps-req-000000000d0e').getAttribute('aria-label')).toBe('工程: 7 段のうち 7 段目: 完了')
    expect(screen.getByTestId('factory-steps-req-00000000cafe').getAttribute('aria-label')).toBe('工程: 製作中 で止まっています')
    expect(screen.getByTestId('factory-steps-req-00000000cafe').querySelector('li[data-failed="true"]')).toBeTruthy()
    expect(screen.getByTestId('factory-steps-req-ba9876543210').getAttribute('aria-label')).toBe('工程: 7 段のうち 1 段目: 受け取り済み')
  })

  it('says what each request is doing now and by which role', async () => {
    const answer = list()
    // One request with a run going: the running stage and its role.
    const going: StageRun = { id: 'u1:implement:1', stage: 'implement', role: 'ahk-developer', model: 'opus', effort: 'high', unit_id: 'u1', attempt: 1, status: 'running', ref: { kind: 'subagent', id: 'abc' }, started_at: Date.parse(answer.now) / 1000 - 360, ended_at: null, outputs: [], note: '' }
    rowOf(answer, 'done').request.runs = [going]
    // One whose stage is due and not started: the role that will run it.
    rowOf(answer, 'received').current.stages = ['intake']
    await show({ requests: async () => answer })
    expect(cell('req-000000000d0e', 'now')[0].textContent).toBe('u1: 実装（ahk-developer、始めてから 6 分）')
    expect(cell('req-ba9876543210', 'now')[0].textContent).toBe('取り込み（ahk-product の起動待ち）')
    expect(cell('req-00000000cafe', 'now')[0].textContent).toBe('止まっています')
    const [awaiting, building] = ['req-0123456789ac', 'req-0123456789ab'].map((id) => cell(id, 'now')[0].textContent)
    expect(awaiting).toBe('あなたの承認を待っています')
    expect(building).toBe('u1: CI 待ち') // no run going: the unit in flight and its state
  })

  it('names every unit in flight when a request builds several at once', async () => {
    const answer = list()
    const row = rowOf(answer, 'building')
    row.request.units[1].state = 'implementing'
    row.current.unit_ids = ['u1', 'u2']
    await show({ requests: async () => answer })
    expect(cell('req-0123456789ab', 'now')[0].textContent).toBe('u1: CI 待ち / u2: 実装中')
    // With a run going for one of them, the running one is what is said, as before; a stage due for both is said once.
    row.request.runs = [{ id: 'u2:implement:1', stage: 'implement', role: 'ahk-developer', model: 'opus', effort: 'high', unit_id: 'u2', attempt: 1, status: 'running', ref: { kind: 'subagent', id: 'abc' }, started_at: Date.parse(answer.now) / 1000 - 60, ended_at: null, outputs: [], note: '' }]
    cleanup()
    await show({ requests: async () => answer })
    expect(cell('req-0123456789ab', 'now')[0].textContent).toBe('u2: 実装（ahk-developer、始めてから 1 分）')
    row.request.runs = []
    row.request.units[0].state = 'implementing'
    row.current.stages = ['implement', 'implement']
    cleanup()
    await show({ requests: async () => answer })
    expect(cell('req-0123456789ab', 'now')[0].textContent).toBe('実装（ahk-developer の起動待ち）')
    // An answer from a factory that names no unit_ids: the units that are neither queued nor at an end.
    row.current.stages = []
    delete (row.current as Partial<typeof row.current>).unit_ids
    cleanup()
    await show({ requests: async () => answer })
    expect(cell('req-0123456789ab', 'now')[0].textContent).toBe('u1: 実装中 / u2: 実装中')
  })

  it('shows each unit as a row of steps with its pull request, opened in a new window', async () => {
    await show()
    const units = cell('req-00000000cafe', 'units')[0]
    expect(units.textContent).toContain('u1')
    expect(units.textContent).toContain('u2')
    expect(units.textContent).toContain('順番待ち') // u2 has no pull request yet: its state instead
    const link = within(units).getByTestId('factory-pr-req-00000000cafe-u1')
    expect(link.textContent).toContain('PR #95')
    expect(link.getAttribute('href')).toBe('https://github.com/example-org/example-app/pull/95')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(units.querySelector('li[data-failed="true"]')).toBeTruthy()
    expect(cell('req-ba9876543210', 'units')[0].textContent).toBe('計画前')
    const done = cell('req-000000000d0e', 'units')[0]
    expect(within(done).getAllByRole('link').map((one) => one.textContent)).toEqual(['PR #101（新しいウィンドウで開きます）', 'PR #102（新しいウィンドウで開きます）'])
  })

  it('says the source as the issue number with a link, or as the page', async () => {
    await show()
    const issue = within(cell('req-00000000cafe', 'source')[0]).getByRole('link')
    expect(issue.textContent).toContain('#37')
    expect(issue.getAttribute('href')).toBe('https://github.com/example-org/example-app/issues/37')
    expect(issue.getAttribute('target')).toBe('_blank')
    expect(issue.getAttribute('rel')).toBe('noopener noreferrer')
    expect(cell('req-ba9876543210', 'source')[0].textContent).toBe('画面')
  })

  it('says the cost to the cent, "about" when part is an estimate, and a dash for nothing', async () => {
    const answer = list()
    rowOf(answer, 'done').cost.runs_pending = 2
    await show({ requests: async () => answer })
    // Not finished: the amount is so far, also between two runs. One answer of the stopped request has no amount.
    expect(cell('req-00000000cafe', 'cost')[0].textContent).toBe('$9.50ここまでの額額の分からない応答 1 回')
    const [awaiting, building] = ['req-0123456789ac', 'req-0123456789ab'].map((id) => cell(id, 'cost')[0].textContent)
    expect(awaiting).toBe('約 $1.31ここまでの額')
    expect(building).toBe('$4.81ここまでの額')
    expect(cell('req-ba9876543210', 'cost')[0].textContent).toBe('–')
    expect(cell('req-000000000d0e', 'cost')[0].textContent).toBe('$6.25動いている実行 2 件')
  })

  it('says why a request stopped, with the backend’s one-line detail', async () => {
    await show()
    const stopped = cell('req-00000000cafe', 'attention')[0]
    expect(stopped.textContent).toContain('自動テストが何度も失敗しました。')
    expect(stopped.textContent).toContain('check: 3 tests failed on the same assertion')
    expect(screen.queryByTestId('factory-attention-req-000000000d0e')).toBeNull() // not stopped: nothing is said, and no dash either
  })

  it('has the title, the state and what is next first, with the source under the title and the reason under what is going on', async () => {
    await show()
    const heads = () => [...screen.getByTestId('factory-table').querySelectorAll('th')].map((one) => one.textContent)
    expect(heads()).toEqual(['題名', '状態', 'いま・次に要ること', 'unit（PR）', '費用'])
    const cells = [...screen.getByTestId('factory-row-req-00000000cafe').querySelectorAll('td')]
    const place = (part: string) => cells.findIndex((td) => td.contains(cell('req-00000000cafe', part)[0]))
    expect(['open', 'source', 'state', 'turn', 'steps', 'now', 'attention', 'units', 'cost'].map(place)).toEqual([0, 0, 1, 1, 1, 2, 2, 3, 4])
    expect(cells[0].textContent).toMatch(/出どころ: #37/)
    expect(screen.getByTestId('factory-row-req-ba9876543210').querySelector('td')!.textContent).toMatch(/出どころ: 画面$/)
    // Two elements: what is going on is not mixed with why it stopped.
    const [now, why] = ['now', 'attention'].map((part) => cell('req-00000000cafe', part)[0])
    expect([now.contains(why), why.contains(now)]).toEqual([false, false])
    expect(now.compareDocumentPosition(why) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    cleanup()
    await show({}, { words: FACTORY_TABLES.en, base: TABLES.en })
    expect(heads()).toEqual(['Title', 'State', 'Now and next', 'Units (PRs)', 'Cost'])
  })

  /** One request in each state, and one more whose role asks for the permission to start; `status` is of a factory that says so. */
  const everyState = () => {
    const answer = list()
    const like = rowOf(answer, 'received')
    const run: StageRun = { id: '-:intake:1', stage: 'intake', role: 'ahk-product', model: 'sonnet', effort: 'medium', unit_id: null, attempt: 1, status: 'starting', ref: null, started_at: 1798007600, ended_at: null, outputs: [], note: WAITS }
    const row = (id: string, state: RequestState, runs: StageRun[] = []) => {
      const one = structuredClone(state === 'needs_attention' ? rowOf(answer, 'needs_attention') : like)
      Object.assign(one.request, { id, state, runs })
      return one
    }
    // Over, with a run left that asks: nobody has to allow it any more.
    const rows = REQUEST_STATES.map((state) => row(state, state, state === 'done' || state === 'cancelled' ? [run] : []))
    return { requests: [...rows, row('asking', 'intake', [run])], status: { ...running(true), warnings: ['runs_waiting_for_start_approval'] as FactoryStatus['warnings'] } }
  }
  const turns = () => [...screen.getByTestId('factory-table').querySelectorAll('[data-testid^="factory-turn-"]')].map((one) => [one.getAttribute('data-testid')!.replace('factory-turn-', ''), one.textContent])

  it('marks the person’s turn, in words, on a request that is stopped, waits for approval or for the permission to start, and on no other', async () => {
    const { requests, status } = everyState()
    await show({ requests: async () => ({ now: list().now, requests }), status: async () => status })
    expect(rows()).toHaveLength(REQUEST_STATES.length + 1)
    expect(turns().sort()).toEqual([['asking', 'あなたの番'], ['awaiting_approval', 'あなたの番'], ['needs_attention', 'あなたの番']])
    // The marked ones are the ones at the top, and the state is read before the mark.
    expect(rows().slice(0, 3).sort()).toEqual(['factory-row-asking', 'factory-row-awaiting_approval', 'factory-row-needs_attention'])
    expect(cell('needs_attention', 'state')[0].textContent).toBe('要注意')
    expect(cell('needs_attention', 'state')[0].compareDocumentPosition(cell('needs_attention', 'turn')[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    cleanup()
    // What a factory that stopped saw last may be over: only the two states count then.
    await show({ requests: async () => ({ now: list().now, requests }), status: async () => ({ ...status, alive: false }) }, { words: FACTORY_TABLES.en, base: TABLES.en })
    expect(turns().sort()).toEqual([['awaiting_approval', 'Your turn'], ['needs_attention', 'Your turn']])
  })

  it('says over the table how many wait for the person, whatever it is narrowed to, and nothing when none does', async () => {
    const { requests, status } = everyState()
    const said = () => screen.queryByTestId('factory-turns')?.textContent
    const only = (...ids: string[]) => ({ requests: async () => ({ now: list().now, requests: requests.filter(({ request }) => ids.includes(request.id)) }), status: async () => status })
    await show(only(...requests.map(({ request }) => request.id)))
    expect(said()).toBe('あなたの番の依頼が 3 件あります')
    const line = screen.getByTestId('factory-turns')
    expect(line.compareDocumentPosition(screen.getByTestId('factory-table')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // It is read again every five seconds, and must not be read out each time.
    expect([line.getAttribute('role'), line.getAttribute('aria-live')]).toEqual([null, null])
    fireEvent.change(screen.getByTestId('factory-filter-state'), { target: { value: 'done' } })
    expect([rows().length, turns().length, said()]).toEqual([1, 0, 'あなたの番の依頼が 3 件あります'])
    cleanup()
    // Narrowed to a state no request is in: the table is gone, and the number stays.
    await show(only('needs_attention', 'done'))
    fireEvent.change(screen.getByTestId('factory-filter-state'), { target: { value: 'cancelled' } })
    expect([screen.queryByTestId('factory-table'), said()]).toEqual([null, 'あなたの番の依頼が 1 件あります'])
    cleanup()
    await show(only('building', 'done', 'cancelled'))
    expect([rows().length, said()]).toEqual([3, undefined])
    cleanup()
    await show(only())
    expect(said()).toBeUndefined()
    cleanup()
    for (const [ids, words] of [[['asking'], '1 request is waiting for you'], [['asking', 'needs_attention'], '2 requests are waiting for you']] as const) {
      await show(only(...ids), { words: FACTORY_TABLES.en, base: TABLES.en })
      expect(said()).toBe(words)
      cleanup()
    }
  })

  it('narrows by state, and says so when no request is in that state', async () => {
    await show()
    fireEvent.change(screen.getByTestId('factory-filter-state'), { target: { value: 'done' } })
    expect(rows()).toEqual(['factory-row-req-000000000d0e'])
    fireEvent.change(screen.getByTestId('factory-filter-state'), { target: { value: 'cancelled' } })
    expect(screen.queryByTestId('factory-table')).toBeNull()
    expect(screen.getByTestId('factory-list-empty').textContent).toBe('この状態の依頼はありません。')
    const options = [...screen.getByTestId('factory-filter-state').querySelectorAll('option')].map((one) => one.textContent)
    expect(options).toEqual(['すべて', '受け取り済み', '取り込み中', '計画中', '計画の審査中', '承認待ち', '製作中', '完了', '要注意', '取り消し'])
  })

  it('says so when there is no request at all, and what to do', async () => {
    await show({ requests: async () => ({ now: '2026-12-23T00:00:00Z', requests: [] }) })
    expect(screen.getByTestId('factory-list-empty').textContent).toBe('依頼はまだありません。「factory」ラベルを issue に付けるか、「依頼を作る」で出せます。')
    expect(screen.queryByTestId('factory-table')).toBeNull()
  })

  it('says at the top that the factory is not running, with the way to its status, on a full list and on an empty one', async () => {
    for (const requests of [list(), { now: '2026-12-23T00:00:00Z', requests: [] }]) {
      const { onStatus } = await show({ requests: async () => requests, status: async () => running(false) })
      expect(screen.getByTestId('factory-not-running').textContent).toContain('工場が動いていません。起動するまで、どの依頼も進みません。')
      fireEvent.click(screen.getByTestId('factory-not-running-status'))
      expect(onStatus).toHaveBeenCalledTimes(1)
      cleanup()
    }
  })

  it('says nothing of the factory while it runs or when that cannot be read, and follows it when it stops', async () => {
    vi.useFakeTimers()
    let alive = true
    await show({ status: async () => running(alive) })
    expect(screen.queryByTestId('factory-not-running')).toBeNull()
    alive = false
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(screen.getByTestId('factory-not-running')).toBeTruthy()
    cleanup()
    await show({ status: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    expect(screen.queryByTestId('factory-not-running')).toBeNull()
    expect(screen.getByTestId('factory-table')).toBeTruthy()
  })

  it('counts the units of a plan that waits for its check or its approval, and says "not planned" only without one', async () => {
    const answer = list()
    const awaiting = rowOf(answer, 'awaiting_approval')
    awaiting.request.id = 'req-000000000a11'
    const checked = structuredClone(awaiting)
    Object.assign(checked.request, { id: 'req-000000000a12', state: 'plan_check', plan_units: awaiting.request.plan_units.slice(0, 1) })
    answer.requests.push(checked)
    await show({ requests: async () => answer })
    expect(awaiting.request.units).toHaveLength(0)
    expect(cell('req-000000000a11', 'units')[0].textContent).toBe('unit 2 件の計画')
    expect(cell('req-000000000a12', 'units')[0].textContent).toBe('unit 1 件の計画')
    expect(cell('req-ba9876543210', 'units')[0].textContent).toBe('計画前')
  })

  it('shows the backend’s refusal in words', async () => {
    await show({ requests: async () => Promise.reject(refusal(500, 'server_error', 'boom')) })
    expect(screen.getByTestId('factory-list-error').textContent).toBe('バックエンドで問題が起きました。もう一度試してください。')
    cleanup()
    // The factory's record is there and cannot be read: what to look at, and none of the backend's own English.
    await show({ requests: async () => Promise.reject(refusal(500, 'state_unreadable', "the factory's state file cannot be read: version 2")) })
    expect(screen.getByTestId('factory-list-error').textContent).toBe('工場の記録を読めません。工場とアプリの版が同じか確かめてください。')
  })

  it('draws a state, a unit state or a reason a newer backend sends without falling over', async () => {
    const answer = list()
    const row = rowOf(answer, 'done')
    row.request.state = 'paused' as never
    row.request.units[0].state = 'polishing' as never
    const stopped = rowOf(answer, 'needs_attention')
    stopped.request.attention!.reason = 'moon_phase' as never
    await show({ requests: async () => answer })
    const badge = cell('req-000000000d0e', 'state')[0]
    expect(badge.textContent).toBe('paused')
    expect(badge.getAttribute('data-tone')).toBe('unknown')
    expect(cell('req-000000000d0e', 'units')[0].textContent).toContain('u1')
    expect(screen.getByTestId('factory-steps-req-000000000d0e').querySelector('li[data-current="true"]')).toBeNull()
    const attention = cell('req-00000000cafe', 'attention')[0]
    expect(attention.textContent).toContain('この版の画面が知らない理由で止まりました。')
    expect(attention.textContent).toContain('moon_phase')
    expect([...screen.getByTestId('factory-filter-state').querySelectorAll('option')].map((one) => one.getAttribute('value'))).toContain('paused')
  })

  it('keeps a very long title in one cell and whole in its tooltip', async () => {
    const answer = list()
    const long = 'Rename '.repeat(60).trim()
    rowOf(answer, 'received').request.title = long
    await show({ requests: async () => answer })
    const button = screen.getByTestId('factory-open-req-ba9876543210')
    expect(button.textContent).toBe(long)
    expect(button.getAttribute('title')).toBe(long)
    expect(button.getAttribute('aria-label')).toBe(`「${long}」の詳細を開く`)
  })

  it('opens a request from its title and the create page from its button', async () => {
    const { onOpen, onCreate } = await show()
    fireEvent.click(screen.getByTestId('factory-open-req-00000000cafe'))
    expect(onOpen).toHaveBeenCalledWith('req-00000000cafe')
    fireEvent.click(screen.getByTestId('factory-list-create'))
    expect(onCreate).toHaveBeenCalled()
  })

  it('reads again every five seconds while shown, and not at all while hidden', async () => {
    vi.useFakeTimers()
    const { calls } = await show()
    expect(calls.filter((call) => call.name === 'requests')).toHaveLength(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(calls.filter((call) => call.name === 'requests')).toHaveLength(2)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(calls.filter((call) => call.name === 'requests')).toHaveLength(3)
    expect(screen.getByTestId('factory-list-refreshed').textContent).toContain('5 秒ごとに読み直します')
    const hidden = await show({}, { shown: false })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000)
    })
    expect(hidden.calls).toHaveLength(0)
  })

  it('speaks English when given the English tables', async () => {
    await show({}, { words: FACTORY_TABLES.en, base: TABLES.en })
    expect(cell('req-00000000cafe', 'state')[0].textContent).toContain('Needs attention')
    expect(cell('req-ba9876543210', 'now')[0].textContent).toBe('Waiting for the factory to accept it')
    expect(cell('req-ba9876543210', 'cost')[0].textContent).toBe('–')
    expect(screen.getByTestId('factory-steps-req-00000000cafe').getAttribute('aria-label')).toBe('Stages: Stopped at Building')
  })

  it('says the state of a unit in words beside its pull request too', async () => {
    const answer = list()
    rowOf(answer, 'building').request.units[0].state = 'reviewing'
    await show({ requests: async () => answer })
    const building = cell('req-0123456789ab', 'units').at(-1)!
    expect(building.querySelector('.ahk-f-unit')!.textContent).toBe('u1PR #101（新しいウィンドウで開きます）レビュー中')
    expect(cell('req-00000000cafe', 'units')[0].querySelector('.ahk-f-unit')!.textContent).toContain('失敗')
  })

  it('says a run that has not started is waiting to, never that it is running', async () => {
    const answer = list()
    rowOf(answer, 'building').request.runs = [{ id: 'u1:implement:1', stage: 'implement', role: 'ahk-developer', model: 'opus', effort: 'high', unit_id: 'u1', attempt: 1, status: 'starting', ref: null, started_at: 1798007600, ended_at: null, outputs: [], note: '' }]
    await show({ requests: async () => answer })
    expect(cell('req-0123456789ab', 'now').at(-1)!.textContent).toBe('u1: 実装（ahk-developer が始まるのを待っています）')
  })

  it('puts a request whose role waits for the person’s permission up with those that wait for approval, and says where to give it', async () => {
    const answer = list()
    const run: StageRun = { id: '-:intake:1', stage: 'intake', role: 'ahk-product', model: 'sonnet', effort: 'medium', unit_id: null, attempt: 1, status: 'starting', ref: null, started_at: 1798007600, ended_at: null, outputs: [], note: WAITS }
    const asking = rowOf(answer, 'received').request
    asking.runs = [run]
    asking.updated_at = 1 // the oldest of all
    rowOf(answer, 'done').request.runs = [run] // over: nobody has to allow anything for it
    const status = { ...running(true), warnings: ['runs_waiting_for_start_approval'] }
    await show({ requests: async () => answer, status: async () => status })
    expect(cell(asking.id, 'now')[0].textContent).toBe('取り込み（ahk-product、あなたの許可待ち）この依頼を開くと、詳細ページで許可できます。ボタンが出ない時は、Kiro Crew のダッシュボードの Approvals で答えてください。')
    const rows = [...screen.getByTestId('factory-table').querySelectorAll('tbody tr')]
    const place = rows.findIndex((row) => row.getAttribute('data-testid') === `factory-row-${asking.id}`)
    expect(rows[place].getAttribute('data-approval')).toBe('true')
    expect(rows.slice(place + 1).some((row) => row.hasAttribute('data-approval') || row.hasAttribute('data-attention'))).toBe(false)
    expect(place).toBeLessThan(rows.length - 1)
    expect(screen.queryByTestId('factory-ask-req-000000000d0e')).toBeNull()
    cleanup()
    await show({ requests: async () => answer, status: async () => status }, { words: FACTORY_TABLES.en, base: TABLES.en })
    expect(cell(asking.id, 'now')[0].textContent).toBe('Intake (ahk-product, waiting for your permission)Open this request to allow it on its page. If there is no button there, answer under Approvals in the Kiro Crew dashboard.')
    cleanup()
    // Without the factory's word for it, it is a start like any other.
    await show({ requests: async () => answer })
    expect(cell(asking.id, 'now')[0].textContent).toBe('取り込み（ahk-product が始まるのを待っています）')
    expect(screen.queryByTestId(`factory-ask-${asking.id}`)).toBeNull()
    cleanup()
    // A factory that stopped says what it saw last, which may be over by now.
    await show({ requests: async () => answer, status: async () => ({ ...status, alive: false }) })
    expect(cell(asking.id, 'now')[0].textContent).toBe('取り込み（ahk-product が始まるのを待っています）')
    expect(screen.queryByTestId(`factory-ask-${asking.id}`)).toBeNull()
  })

  it('says it only of the run that waits for permission, not of one beside it or of another request that waits for a free place', async () => {
    const answer = list()
    const run = (id: string, note: string): StageRun => {
      const [unit_id, stage] = id.split(':') as [string, StageRun['stage']]
      return { id, stage, role: STAGE_ROLE[stage] as StageRun['role'], model: 'opus', effort: 'high', unit_id: unit_id === '-' ? null : unit_id, attempt: 1, status: 'starting', ref: null, started_at: 1798007600, ended_at: null, outputs: [], note }
    }
    const queued = rowOf(answer, 'received').request
    const building = rowOf(answer, 'building').request
    queued.runs = [run('-:intake:1', '')]
    building.runs = [run('u1:verify:1', WAITS), run('u1:security:1', '')]
    await show({ requests: async () => answer, status: async () => ({ ...running(true), warnings: ['runs_waiting_for_start_approval'] }) })
    expect(cell(building.id, 'now').at(-1)!.textContent).toBe('u1: 検査（ahk-quality、あなたの許可待ち） / u1: セキュリティ（ahk-devsecops が始まるのを待っています）この依頼を開くと、詳細ページで許可できます。ボタンが出ない時は、Kiro Crew のダッシュボードの Approvals で答えてください。')
    expect(cell(queued.id, 'now')[0].textContent).toBe('取り込み（ahk-product が始まるのを待っています）')
    expect(screen.queryByTestId(`factory-ask-${queued.id}`)).toBeNull()
    expect(screen.getByTestId(`factory-row-${queued.id}`).hasAttribute('data-approval')).toBe(false)
  })

  it('moves only the dots a role is at work on, and draws a unit in the queue as an empty one', async () => {
    const answer = list()
    const building = rowOf(answer, 'building').request
    building.units = [building.units[0], { ...structuredClone(building.units[0]), spec: { ...building.units[0].spec, id: 'u2' }, state: 'queued', pr: null }]
    building.units[0].state = 'implementing'
    const run = (status: StageRun['status']): StageRun => ({ id: 'u1:implement:1', stage: 'implement', role: 'ahk-developer', model: 'opus', effort: 'high', unit_id: 'u1', attempt: 1, status, ref: null, started_at: 1798007600, ended_at: null, outputs: [], note: '' })
    const moving = () => screen.getByTestId('factory-table').querySelectorAll('li[data-moving="true"]').length
    building.runs = [run('running')]
    await show({ requests: async () => answer })
    expect(moving()).toBe(2) // the request's own dot and u1's
    const [u1, u2] = [...cell(building.id, 'units').at(-1)!.querySelectorAll('ol')]
    expect([u1.querySelectorAll('li[data-moving]').length, u2.querySelectorAll('li[data-moving]').length]).toEqual([1, 0])
    expect(u2.querySelector('li[data-current="true"]')!.getAttribute('data-idle')).toBe('true')
    expect(u1.querySelector('li[data-idle]')).toBeNull()
    cleanup()
    building.runs = [run('starting')]
    await show({ requests: async () => answer })
    expect(moving()).toBe(0)
  })

  it('says what a detail means beside it, and leaves out one that only says the reason again', async () => {
    const answer = list()
    const attention = rowOf(answer, 'needs_attention').request.attention!
    attention.detail = 'a check is red'
    await show({ requests: async () => answer })
    expect(cell('req-00000000cafe', 'attention')[0].textContent).toBe('自動テストが何度も失敗しました。')
    cleanup()
    Object.assign(attention, { reason: 'run_failed_repeatedly', detail: 'implement, attempt 3: it did not end in time' })
    await show({ requests: async () => answer })
    expect(cell('req-00000000cafe', 'attention')[0].textContent).toContain('implement, attempt 3: it did not end in time · 時間内に終わりませんでした')
    cleanup()
    attention.detail = 'a sentence of a newer factory'
    await show({ requests: async () => answer })
    expect(cell('req-00000000cafe', 'attention')[0].textContent).toMatch(/a sentence of a newer factory$/)
  })

  it('counts the runs whose cost is not known', async () => {
    const answer = list()
    // 9 runs, 6 with a row, 1 still going: 2 are over with nothing recorded.
    Object.assign(rowOf(answer, 'building').cost, { runs_counted: 6, runs_pending: 1 })
    await show({ requests: async () => answer })
    expect(cell('req-0123456789ab', 'cost').at(-1)!.textContent).toBe('$4.81ここまでの額動いている実行 1 件2 件の実行の費用は分かりません')
  })

  it('names the role of every stage as the design has it', () => {
    // docs/factory.md, the roles table: the reader sees this name before a run starts.
    expect(STAGE_ROLE).toEqual({
      intake: 'ahk-product',
      design_plan: 'ahk-architect',
      split: 'ahk-delivery',
      plan_check_product: 'ahk-product-lead',
      plan_check_architecture: 'ahk-architecture-reviewer',
      design: 'ahk-design',
      implement: 'ahk-developer',
      fix: 'ahk-developer',
      verify: 'ahk-quality',
      security: 'ahk-devsecops',
      prepare_pr: 'ahk-pipeline-deploy',
      review: 'ahk-architecture-reviewer',
      qa_function: 'ahk-quality',
      qa_security: 'ahk-devsecops',
      qa_release: 'ahk-pipeline-deploy',
      qa_experience: 'ahk-design',
      qa_acceptance: 'ahk-product-lead',
    })
  })

  /** The step marked in a row of steps (by its place, from 1), how many there are, and what a screen reader hears. */
  const marked = (ol: Element, mark: string) => {
    const steps = [...ol.querySelectorAll('li')]
    return { at: steps.findIndex((li) => li.getAttribute(mark) === 'true') + 1, of: steps.length, said: ol.getAttribute('aria-label') }
  }

  it('draws a failed unit at the step it stopped in, by the reason, and names that step', async () => {
    const cases: [string, UnitState, number, string][] = [
      ['ci_red_repeatedly', 'fixing', 5, 'CI 待ち'],
      ['review_not_ready_twice', 'fixing', 6, 'レビュー中'],
      ['verify_failed_repeatedly', 'fixing', 3, '検査中'],
      ['merge_failed_repeatedly', 'preparing_pr', 7, 'マージ中'],
      // The other reasons stopped the stage the unit goes back to.
      ['run_failed_repeatedly', 'preparing_pr', 4, 'PR の準備中'],
      ['awaiting_tool_approval', 'fixing', 2, '修正中'],
    ]
    for (const [reason, resume_to, at, name] of cases) {
      const answer = list()
      const { request } = rowOf(answer, 'needs_attention')
      request.attention!.reason = reason as never
      request.units[0].resume_to = resume_to
      await show({ requests: async () => answer })
      expect(marked(cell('req-00000000cafe', 'units')[0].querySelector('ol')!, 'data-failed'), reason).toEqual({ at, of: 8, said: `u1 工程: ${name} で止まっています` })
      cleanup()
    }
  })

  it('finds where a failed unit stopped from its events when the reason is gone', async () => {
    const answer = list()
    const { request } = rowOf(answer, 'needs_attention')
    const event = (kind: Event['kind'], unit_id: string | null): Event => ({ at: 1, kind, who: 'factory', unit_id, data: {} })
    Object.assign(request, { state: 'cancelled', attention: null, events: [event('approved', null), event('ci_red', 'u1'), event('review_not_ready', 'u1'), event('verify_failed', 'u2'), event('cancelled', null)] })
    await show({ requests: async () => answer })
    expect(marked(cell('req-00000000cafe', 'units')[0].querySelector('ol')!, 'data-failed').said).toBe('u1 工程: レビュー中 で止まっています')
  })

  it('draws a unit being fixed at the implementation, and calls it fixing', async () => {
    const answer = list()
    rowOf(answer, 'building').request.units[0].state = 'fixing'
    await show({ requests: async () => answer })
    expect(marked(cell('req-0123456789ab', 'units').at(-1)!.querySelector('ol')!, 'data-current')).toEqual({ at: 2, of: 8, said: 'u1 工程: 8 段のうち 2 段目: 修正中' })
  })

  it('has the screen design step only for a unit with a screen', async () => {
    await show()
    const [code, ui] = cell('req-000000000d0e', 'units')[0].querySelectorAll('ol')
    const names = (ol: Element) => [...ol.querySelectorAll('li')].map((li) => li.getAttribute('title'))
    expect(names(code)).not.toContain('画面の仕様')
    expect(names(ui)).toContain('画面の仕様')
  })

  it('draws a cancelled request where it was when it was cancelled, and names that step', async () => {
    const event = (kind: string): Event => ({ at: 1, kind: kind as Event['kind'], who: 'factory', unit_id: null, data: {} })
    const planned = ['created', 'intake_started', 'intake_done', 'plan_done']
    const cases: [string[], RequestState][] = [
      [['created'], 'received'],
      [['created', 'input_changed'], 'received'],
      [['created', 'intake_started'], 'intake'],
      [['created', 'intake_started', 'intake_done'], 'planning'],
      [planned, 'plan_check'],
      [[...planned, 'plan_check_not_ready'], 'planning'],
      [[...planned, 'plan_check_ready'], 'awaiting_approval'],
      [[...planned, 'plan_check_ready', 'input_changed'], 'intake'],
      [[...planned, 'plan_check_ready', 'approved', 'input_changed'], 'building'],
    ]
    for (const [kinds, place] of cases) {
      const answer = list()
      Object.assign(rowOf(answer, 'received').request, { state: 'cancelled', events: [...kinds, 'cancelled'].map(event) })
      await show({ requests: async () => answer })
      const at = ['received', 'intake', 'planning', 'plan_check', 'awaiting_approval', 'building'].indexOf(place) + 1
      expect(marked(screen.getByTestId('factory-steps-req-ba9876543210'), 'data-off'), kinds.join(' ')).toEqual({ at, of: 7, said: `工程: ${ja.requestState[place]} で取り消されました` })
      cleanup()
    }
  })

  it('draws a plan that failed its check at the check, not at the planning it goes back to', async () => {
    const answer = list()
    Object.assign(rowOf(answer, 'needs_attention').request.attention!, { reason: 'plan_not_ready_twice', unit_id: null, resume_to: 'planning' })
    await show({ requests: async () => answer })
    expect(marked(screen.getByTestId('factory-steps-req-00000000cafe'), 'data-failed')).toEqual({ at: 4, of: 7, said: '工程: 計画の審査中 で止まっています' })
  })

  it('shows an address that is not https as text, never as a link', async () => {
    const answer = list()
    const { request } = rowOf(answer, 'needs_attention')
    request.source.url = 'javascript:alert(1)'
    request.units[0].pr!.url = 'http://example.com/pull/95'
    await show({ requests: async () => answer })
    expect(cell('req-00000000cafe', 'source')[0].querySelector('a')).toBeNull()
    expect(cell('req-00000000cafe', 'source')[0].textContent).toBe('#37')
    expect(cell('req-00000000cafe', 'units')[0].querySelector('a')).toBeNull()
    expect(cell('req-00000000cafe', 'units')[0].textContent).toContain('PR #95')
  })

  it('reads no more once the page is left', async () => {
    vi.useFakeTimers()
    const { calls } = await show()
    cleanup()
    const before = calls.length
    await vi.advanceTimersByTimeAsync(20000)
    expect(calls).toHaveLength(before)
  })

  it('keeps the newer answer when an older one arrives after it, and still shows answers slower than the timer', async () => {
    vi.useFakeTimers()
    const asked = [later<RequestList>(), later<RequestList>(), later<RequestList>()]
    let at = 0
    await show({ requests: () => asked[at++].promise })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000)
    })
    const only = (state: string): RequestList => ({ ...list(), requests: [rowOf(list(), state)] })
    // The first answer lands after two more reads were sent: shown, or a slow backend would never be.
    await act(async () => asked[0].resolve(only('done')))
    expect(rows()).toEqual(['factory-row-req-000000000d0e'])
    await act(async () => asked[2].resolve(only('received')))
    expect(rows()).toEqual(['factory-row-req-ba9876543210'])
    await act(async () => asked[1].resolve(only('needs_attention')))
    expect(rows()).toEqual(['factory-row-req-ba9876543210'])
  })

  it('shows a row whose lists are missing instead of going blank', async () => {
    const answer = list()
    const row = rowOf(answer, 'needs_attention') as unknown as { request: Record<string, unknown>; cost?: unknown; current?: unknown }
    for (const name of ['units', 'runs', 'events', 'plan_units']) delete row.request[name]
    delete row.cost
    delete row.current
    await show({ requests: async () => answer })
    expect(cell('req-00000000cafe', 'state')[0].textContent).toBe('要注意')
    expect(cell('req-00000000cafe', 'cost')[0].textContent).toBe('–')
  })

  it('names the label that starts a request, from the settings, on an empty list, and points to the settings while it is not known', async () => {
    const requests = async () => ({ ...list(), requests: [] })
    const settings = { ...example<Settings>('settings.json'), labels: { ...example<Settings>('settings.json').labels, trigger: 'build-it' } }
    const said = () => screen.getByTestId('factory-list-empty').textContent
    await show({ requests, settings: async () => settings })
    expect(said()).toBe('依頼はまだありません。「build-it」ラベルを issue に付けるか、「依頼を作る」で出せます。')
    cleanup()
    await show({ requests, settings: async () => settings }, { words: FACTORY_TABLES.en })
    expect(said()).toContain('Put the label "build-it" on an issue')
    cleanup()
    await show({ requests, settings: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    expect(said()).toContain('設定にある、始めるラベルを issue に付けるか')
    cleanup()
    // Nobody needs the name where there are requests.
    const { calls } = await show()
    expect(calls.some((call) => call.name === 'settings')).toBe(false)
  })

  it('shows a hidden character in a title or a stop as a mark, also in the name for a screen reader', async () => {
    const answer = list()
    const row = rowOf(answer, 'needs_attention')
    const turn = String.fromCodePoint(0x202e)
    row.request.title = `Show${turn} it`
    row.request.attention!.detail = `check${turn}`
    await show({ requests: async () => answer })
    const open = screen.getByTestId('factory-open-req-00000000cafe')
    expect(open.textContent).toBe('Show[U+202E] it')
    expect(open.getAttribute('title')).toBe('Show[U+202E] it')
    expect(open.getAttribute('aria-label')).toBe('「Show[U+202E] it」の詳細を開く')
    expect(cell('req-00000000cafe', 'attention')[0].textContent).toContain('check[U+202E]')
    expect(document.body.innerHTML).not.toContain(turn)
  })

  it('shows a hidden character in the words of an error as a mark', async () => {
    await show({ requests: async () => Promise.reject(refusal(500, 'odd_code', `no${String.fromCodePoint(0x202e)} way`)) })
    expect(screen.getByTestId('factory-list-error').textContent).toContain('no[U+202E] way')
  })
})
