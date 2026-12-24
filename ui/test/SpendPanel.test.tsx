import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { client } from '../src/api'
import { SpendPanel } from '../src/SpendPanel'
import { STYLES } from '../src/styles'
import type { Spend } from '../src/types'
import { compact, credits, dollars, percent, TABLES } from '../src/words'
import { amount, fakeBackend, spend } from './sample'
import { setApi } from './sample-app'
import { setLocale } from './sdk-stub'

const ROUTE = '/apps/agent-harness-kit/api/spend'

function show(answer: Spend, over: { project?: string; onOpen?: (name: string) => void } = {}) {
  const { api, gets } = fakeBackend({ [ROUTE]: (path) => ({ ...answer, days: Number(new URLSearchParams(path.split('?')[1]).get('days')), project: over.project ?? '' }) })
  render(<SpendPanel client={client(api)} project={over.project ?? ''} shown known={new Set(['my-helper'])} onOpen={over.onOpen ?? (() => undefined)} />)
  return gets
}
const cells = (name: string) => [...screen.getByTestId(`spend-row-${name}`).children].map((cell) => cell.textContent)

describe('SpendPanel', () => {
  it('shows each agent with its amount, share, average and tokens, in the order the backend gave', async () => {
    show(spend)
    await waitFor(() => screen.getByTestId('spend-table'))
    const names = [...screen.getByTestId('spend-table').querySelectorAll('tbody tr')].map((one) => one.getAttribute('data-testid'))
    expect(names).toEqual(['spend-row-my-helper', 'spend-row-kirocrew', 'spend-row-kas-agent', 'spend-row-unnamed'])
    expect(cells('kirocrew').slice(1, 7)).toEqual(['30%', '$30.00', '–', '10', '$3.00', '2.5万'])
    expect(cells('unnamed')[0]).toContain('Kiro Crew の裏の仕事')
  })

  it('says "about" where an estimate is in the amount, how much of it there is, and folds the method away', async () => {
    show(spend)
    await waitFor(() => screen.getByTestId('spend-table'))
    expect(cells('my-helper')[2]).toBe('約 $69.50')
    expect(cells('kirocrew')[2]).toBe('$30.00')
    const note = screen.getByTestId('spend-estimated')
    expect(note.querySelector('p')!.textContent).toBe('「約」の付いた額は、一部が見積もりです（見積もりの合計 $19.50）。')
    const how = note.querySelector('details')!
    expect(how.open).toBe(false)
    expect(how.querySelector('summary')!.textContent).toBe('見積もりのしかた')
    expect(how.textContent).toContain('再起動のあと')
    expect(screen.getByTestId('spend-row-my-helper').textContent).toContain('記録された額 $50.00、見積もり $19.50')
    expect(screen.getByTestId('spend-unpriced').textContent).toBe('額の記録が無く、見積もりもできない応答が 2 回あります。回数には数え、額には入れていません。')
  })

  it('has the sums, what "about" means and the table in that order, and every other note after them', async () => {
    show(spend)
    await waitFor(() => screen.getByTestId('spend-table'))
    const order = ['spend-total', 'spend-estimated', 'spend-table', 'spend-unpriced', 'spend-credits-note'].map((id) => screen.getByTestId(id))
    order.push(screen.getByText(/usage\/tokens/))
    for (const [index, one] of order.slice(1).entries()) expect(order[index].compareDocumentPosition(one) & Node.DOCUMENT_POSITION_FOLLOWING, one.textContent!.slice(0, 20)).toBeTruthy()
    expect(order.map((one) => one.closest('.ahk-screen-more') !== null)).toEqual([false, false, false, true, true, true])
    expect(screen.getByTestId('spend-total').nextElementSibling).toBe(screen.getByTestId('spend-estimated'))
    expect(screen.getByTestId('spend-estimated').nextElementSibling).toBe(screen.getByTestId('spend-scroll'))
  })

  it('leaves out the notes about a table where there is none, and says where the numbers would come from', async () => {
    show({ ...spend, agents: [] }) // the total still has credits, and answers without an amount
    await waitFor(() => screen.getByTestId('spend-empty'))
    for (const id of ['spend-unpriced', 'spend-credits-note', 'spend-total', 'spend-table']) expect(screen.queryByTestId(id), id).toBeNull()
    expect(document.querySelector('.ahk-screen-more')!.textContent).toMatch(/^Kiro Crew が応答のたびに書く使用量の記録/) // and no stray 0 before it
  })

  it('says what dollars are, and that a name can be pressed; a name that cannot says why', async () => {
    show(spend)
    await waitFor(() => screen.getByTestId('spend-table'))
    expect(screen.getByText(/定額プランの請求額とは違います。名前を押すと/)).toBeTruthy()
    expect(screen.getByTestId('spend-open-my-helper').getAttribute('title')).toBeNull()
    expect(within(screen.getByTestId('spend-row-kirocrew')).getByTitle('一覧に無い名前です（消したものか、Kiro Crew の内部のもの）').textContent).toBe('kirocrew')
    expect(within(screen.getByTestId('spend-row-unnamed')).getByTitle(/一覧に無い名前/).textContent).toContain('Kiro Crew の裏の仕事')
  })

  it('tells the keyboard and a screen reader too why a name cannot be pressed', async () => {
    show(spend)
    await waitFor(() => screen.getByTestId('spend-table'))
    const why = '一覧に無い名前です（消したものか、Kiro Crew の内部のもの）'
    const summary = (name: string) => screen.getByTestId(`spend-row-${name}`).querySelector('summary')!
    for (const name of ['kirocrew', 'kas-agent', 'unnamed']) {
      const said = document.getElementById(summary(name).getAttribute('aria-describedby')!)!
      expect(said.textContent).toBe(why)
      expect(summary(name).parentElement!.contains(said)).toBe(true) // in what the keyboard opens there
    }
    expect(summary('my-helper').hasAttribute('aria-describedby')).toBe(false)
    expect(screen.getByTestId('spend-row-my-helper').textContent).not.toContain(why)
  })

  it('keeps the names in place, on a ground of their own, while the table moves sideways', async () => {
    show(spend)
    render(<style>{STYLES}</style>)
    await waitFor(() => screen.getByTestId('spend-table'))
    const rows = [...screen.getByTestId('spend-table').querySelectorAll('tr')]
    expect(rows).toHaveLength(5)
    for (const row of rows) {
      const [first, second] = [...row.children].map((cell) => getComputedStyle(cell))
      expect([first.position, first.left]).toEqual(['sticky', '0px'])
      expect(second.position).not.toBe('sticky')
    }
    expect(STYLES).toMatch(/\.ahk-table \.ahk-who \{[^}]*background: linear-gradient\(var\(--ahk-card\), var\(--ahk-card\)\)/) // the numbers pass under it
  })

  it('keeps credits in a column of their own, says so, and leaves the column and the sentence out when nobody was billed in them', async () => {
    show(spend)
    await waitFor(() => screen.getByTestId('spend-table'))
    expect(cells('kas-agent').slice(1, 6)).toEqual(['–', '–', '8.00', '4', '2.00 クレジット']) // no share of the dollars, not 0% of them
    expect(within(screen.getByTestId('spend-total')).getByText('クレジット')).toBeTruthy()
    expect(screen.getByTestId('spend-credits-note').textContent).toBe('クレジットで数えるモデルの分は、ドルに足さず、別の欄に出します。')
    expect(screen.getAllByRole('columnheader')[1].textContent).toBe('ドルの割合') // both units are in the table
    document.body.innerHTML = ''
    const dollarsOnly = { ...spend, total: amount({ cost: 80, turns: 10 }), agents: spend.agents.filter((one) => one.name !== 'kas-agent') }
    show(dollarsOnly)
    await waitFor(() => screen.getByTestId('spend-table'))
    expect(screen.queryByTestId('spend-credits-note')).toBeNull()
    expect(screen.getAllByRole('columnheader')[1].textContent).toBe('割合')
  })

  it('shows credits alone, and shares of credits, where nothing was billed in dollars', async () => {
    const only = amount({ credits: 8, turns: 4 })
    show({ ...spend, total: only, agents: [{ name: 'kas-agent', ...only, models: [], uses: [] }] })
    await waitFor(() => screen.getByTestId('spend-table'))
    expect(screen.getAllByRole('columnheader').map((one) => one.textContent)).not.toContain('ドル')
    expect(screen.getAllByRole('columnheader')[1].textContent).toBe('割合')
    expect(cells('kas-agent').slice(1, 3)).toEqual(['100%', '8.00'])
  })

  it('breaks an agent down by use and by model, says whose breakdown it is, and joins two units with と', async () => {
    const both = amount({ cost: 4, credits: 1, turns: 3 })
    const helper = spend.agents[0]
    show({ ...spend, agents: [{ ...helper, uses: [...helper.uses, { name: 'constructor', ...both }, { name: '', ...both }] }] })
    await waitFor(() => screen.getByTestId('spend-table'))
    const row = screen.getByTestId('spend-row-my-helper')
    expect(row.textContent).toContain('サブエージェント: 約 $69.50 · 5 回')
    expect(row.textContent).toContain('fable: 約 $69.50 · 5 回')
    expect(row.textContent).toContain('constructor: $4.00 と 1.00 クレジット · 3 回') // a name that is not a word is shown as it is
    expect(row.textContent).toContain('名前の記録なし: $4.00 と 1.00 クレジット · 3 回')
    expect(row.querySelector('summary')!.textContent).toBe('内訳（my-helper）')
    expect(row.querySelector('summary .ahk-hidden')!.textContent).toBe('（my-helper）')
  })

  it('lets the keyboard reach the table where it scrolls sideways', async () => {
    show(spend)
    await waitFor(() => screen.getByTestId('spend-table'))
    const box = screen.getByRole('region', { name: '費用の表（横にスクロールできます）' })
    expect(box.getAttribute('tabindex')).toBe('0')
    expect(box.contains(screen.getByTestId('spend-table'))).toBe(true)
  })

  it('asks again for another period and for another press, and marks the period', async () => {
    const gets = show(spend)
    await waitFor(() => screen.getByTestId('spend-table'))
    expect(gets).toEqual([`${ROUTE}?days=30`])
    fireEvent.click(screen.getByTestId('spend-days-7'))
    expect(screen.getByTestId('spend-days-7').getAttribute('aria-pressed')).toBe('true')
    await waitFor(() => screen.getByTestId('spend-table'))
    fireEvent.click(screen.getByTestId('spend-reload'))
    await waitFor(() => expect(gets).toEqual([`${ROUTE}?days=30`, `${ROUTE}?days=7`, `${ROUTE}?days=7`]))
  })

  it('does not let a slow answer for the period before replace the one chosen', async () => {
    const waiting: Record<string, (value: Spend) => void> = {}
    const { api } = fakeBackend({ [ROUTE]: (path) => new Promise((done) => (waiting[path.split('days=')[1]] = done as (value: Spend) => void)) })
    render(<SpendPanel client={client(api)} project="" shown known={new Set()} onOpen={() => undefined} />)
    fireEvent.click(screen.getByTestId('spend-days-7'))
    await waitFor(() => expect(Object.keys(waiting).sort()).toEqual(['30', '7']))
    await act(async () => waiting['7']({ ...spend, days: 7, agents: [] }))
    await act(async () => waiting['30']({ ...spend, days: 30 }))
    expect(screen.queryByTestId('spend-table')).toBeNull()
    expect(screen.getByTestId('spend-empty')).toBeTruthy()
  })

  it('tells no record, no spend in the period, and a folder it could not read apart, and says what to try next', async () => {
    const none = { ...spend, agents: [], total: amount({}) }
    show({ ...none, recorded: false })
    await waitFor(() => expect(screen.getByTestId('spend-empty').textContent).toContain('まだありません'))
    document.body.innerHTML = ''
    show(none)
    await waitFor(() => expect(screen.getByTestId('spend-empty').textContent).toBe('この期間の費用の記録はありません。 期間を長くすると出るかもしれません。'))
    fireEvent.click(screen.getByTestId('spend-days-90'))
    await waitFor(() => expect(screen.getByTestId('spend-empty').textContent).toBe('この期間の費用の記録はありません。')) // at 90 days there is no longer period to try
    document.body.innerHTML = ''
    show(none, { project: '/work/a' })
    await waitFor(() => expect(screen.getByTestId('spend-empty').textContent).toBe('このプロジェクトには、この期間の費用の記録がありません。 期間を長くすると出るかもしれません。 「絞り込みを外す」を押すと、この機械の全部が見えます。'))
    document.body.innerHTML = ''
    show({ ...none, recorded: false, problems: [{ name: 'usage/tokens', reason: 'Operation not permitted' }] })
    await waitFor(() => expect(screen.getByTestId('spend-empty').textContent).toBe('費用の記録のフォルダ（~/.kiro/crew/usage/tokens/）を読めませんでした。下の「読めなかった記録」に理由があります。フォルダを読めるようにしてから「読み直す」を押してください。'))
    expect(screen.getByText(/Operation not permitted/)).toBeTruthy()
    expect((screen.getByTestId('spend-problems') as HTMLDetailsElement).open).toBe(true) // the reasons start open
    document.body.innerHTML = ''
    show({ ...spend, problems: [{ name: '2026-12-01.jsonl', reason: '2 lines could not be read' }] })
    await waitFor(() => screen.getByTestId('spend-table'))
    expect((screen.getByTestId('spend-problems') as HTMLDetailsElement).open).toBe(false) // a file with a bad line is a footnote
  })

  it('with a project, says what no project can be told for, in two units joined by と', async () => {
    const gets = show({ ...spend, elsewhere: amount({ cost: 4, credits: 1, turns: 3 }) }, { project: '/work/a' })
    await waitFor(() => expect(screen.getByTestId('spend-elsewhere').textContent).toContain('$4.00 と 1.00 クレジット'))
    expect(gets).toEqual([`${ROUTE}?project=%2Fwork%2Fa&days=30`])
  })

  it('shows a failure in words', async () => {
    const { api } = fakeBackend({ [ROUTE]: () => Promise.reject(Object.assign(new Error('x'), { status: 500, body: '{"error":"server_error"}' })) })
    render(<SpendPanel client={client(api)} project="" shown known={new Set()} onOpen={() => undefined} />)
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('バックエンドで問題'))
  })

  it('opens only an agent the list has', async () => {
    const onOpen = vi.fn()
    show(spend, { onOpen })
    await waitFor(() => screen.getByTestId('spend-table'))
    fireEvent.click(screen.getByTestId('spend-open-my-helper'))
    expect(onOpen).toHaveBeenCalledWith('my-helper')
    expect(screen.queryByTestId('spend-open-kirocrew')).toBeNull()
  })
})

describe('the spend tab', () => {
  it('reads nothing until it is opened, and leads from an agent to its details', async () => {
    const { api, gets } = fakeBackend()
    setApi(api)
    render(<App />)
    await waitFor(() => screen.getByTestId('agent-table'))
    expect(gets.some((path) => path.startsWith(ROUTE))).toBe(false)
    fireEvent.click(screen.getByTestId('tab-spend'))
    await waitFor(() => screen.getByTestId('spend-open-my-helper'))
    fireEvent.click(screen.getByTestId('spend-open-my-helper'))
    expect(screen.getByTestId('tab-agents').getAttribute('aria-current')).toBe('page')
    await waitFor(() => expect(screen.getByTestId('agent-description').textContent).toBe('A helper the person wrote themselves.'))
  })
})

describe('amounts in words', () => {
  it('say a very small amount as small, not as nothing', () => {
    setLocale('en')
    expect([dollars(0.004, TABLES.en), dollars(0, TABLES.en), dollars(1234.5, TABLES.en)]).toEqual(['< $0.01', '$0.00', '$1,234.50'])
    expect([credits(0.001, TABLES.en), percent(0.002, TABLES.en), percent(0.34, TABLES.en)]).toEqual(['< 0.01', '< 1%', '34%'])
    expect([compact(686_090_778, TABLES.en), compact(10_200_000, TABLES.en), compact(25_000, TABLES.en)]).toEqual(['686M', '10.2M', '25K']) // three significant digits
    setLocale('ja')
    expect([compact(686_090_778, TABLES.ja), compact(10_200_000, TABLES.ja), compact(25_000, TABLES.ja)]).toEqual(['6.86億', '1020万', '2.5万'])
  })
})
