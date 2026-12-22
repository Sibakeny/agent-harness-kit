// The list: one row per request, those that need attention first, what each is doing now, its units and cost, read again every five seconds.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FactoryList, order } from '../src/factory/FactoryList'
import { FACTORY_TABLES } from '../src/factory/words'
import type { RequestList, StageRun } from '../src/factoryTypes'
import { TABLES } from '../src/words'
import { example, fakeFactory, refusal } from './factorySample'

const ja = FACTORY_TABLES.ja
const list = () => example<RequestList>('requests.json')
const rowOf = (answer: RequestList, state: string) => answer.requests.find((row) => row.request.state === state)!

async function show(over: Parameters<typeof fakeFactory>[0] = {}, props: Partial<Parameters<typeof FactoryList>[0]> = {}) {
  const fake = fakeFactory(over)
  const onOpen = vi.fn()
  const onCreate = vi.fn()
  await act(async () => {
    render(<FactoryList client={fake.client} words={props.words ?? ja} base={props.base ?? TABLES.ja} shown={props.shown ?? true} onOpen={onOpen} onCreate={onCreate} />)
  })
  return { ...fake, onOpen, onCreate }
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
    const running: StageRun = { id: 'u1:implement:1', stage: 'implement', role: 'ahk-developer', model: 'opus', unit_id: 'u1', attempt: 1, status: 'running', ref: { kind: 'subagent', id: 'abc' }, started_at: 1798007600, ended_at: null, outputs: [], note: '' }
    rowOf(answer, 'done').request.runs = [running]
    // One whose stage is due and not started: the role that will run it.
    rowOf(answer, 'received').current.stages = ['intake']
    await show({ requests: async () => answer })
    expect(cell('req-000000000d0e', 'now')[0].textContent).toBe('実装（ahk-developer が動作中）')
    expect(cell('req-ba9876543210', 'now')[0].textContent).toBe('取り込み（ahk-product の起動待ち）')
    expect(cell('req-00000000cafe', 'now')[0].textContent).toBe('止まっています')
    const [awaiting, building] = cell('req-0123456789ab', 'now').map((one) => one.textContent)
    expect(awaiting).toBe('あなたの承認を待っています')
    expect(building).toBe('u1: CI 待ち') // no run going: the unit in flight and its state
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
    expect(cell('req-00000000cafe', 'cost')[0].textContent).toBe('$9.50')
    const [awaiting, building] = cell('req-0123456789ab', 'cost').map((one) => one.textContent)
    expect(awaiting).toBe('約 $1.31')
    expect(building).toBe('$4.81')
    expect(cell('req-ba9876543210', 'cost')[0].textContent).toBe('–')
    expect(cell('req-000000000d0e', 'cost')[0].textContent).toBe('$6.25動いている実行が 2 件（ここまでの額）')
  })

  it('says why a request stopped, with the backend’s one-line detail', async () => {
    await show()
    const stopped = cell('req-00000000cafe', 'attention')[0]
    expect(stopped.textContent).toContain('同じ unit で CI が何度も赤になりました。')
    expect(stopped.textContent).toContain('check: 3 tests failed on the same assertion')
    expect(cell('req-000000000d0e', 'attention')[0].textContent).toBe('—')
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
    expect(screen.getByTestId('factory-list-empty').textContent).toBe('依頼はまだありません。issue に trigger ラベルを付けるか、「依頼を作る」で出せます。')
    expect(screen.queryByTestId('factory-table')).toBeNull()
  })

  it('shows the backend’s refusal in words', async () => {
    await show({ requests: async () => Promise.reject(refusal(500, 'server_error', 'boom')) })
    expect(screen.getByTestId('factory-list-error').textContent).toBe('バックエンドで問題が起きました。もう一度試してください。')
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
    expect(cell('req-ba9876543210', 'now')[0].textContent).toBe('Waiting for the factory to take it')
    expect(cell('req-ba9876543210', 'cost')[0].textContent).toBe('–')
    expect(screen.getByTestId('factory-steps-req-00000000cafe').getAttribute('aria-label')).toBe('Stages: Stopped at Building')
  })
})
