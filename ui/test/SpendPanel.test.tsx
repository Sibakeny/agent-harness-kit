import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { client } from '../src/api'
import { SpendPanel } from '../src/SpendPanel'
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

  it('says "about" where an estimate is in the amount, and how much of it there is', async () => {
    show(spend)
    await waitFor(() => screen.getByTestId('spend-table'))
    expect(cells('my-helper')[2]).toBe('約 $69.50')
    expect(cells('kirocrew')[2]).toBe('$30.00')
    expect(screen.getByTestId('spend-estimated').textContent).toContain('$19.50')
    expect(screen.getByTestId('spend-row-my-helper').textContent).toContain('記録された額 $50.00、見積もり $19.50')
    expect(screen.getByTestId('spend-unpriced').textContent).toContain('2 回')
  })

  it('keeps credits in a column of their own, and leaves the column out when nobody was billed in them', async () => {
    show(spend)
    await waitFor(() => screen.getByTestId('spend-table'))
    expect(cells('kas-agent').slice(1, 6)).toEqual(['–', '–', '8.00', '4', '2.00 クレジット']) // no share of the dollars, not 0% of them
    expect(within(screen.getByTestId('spend-total')).getByText('クレジット')).toBeTruthy()
  })

  it('shows credits alone, and shares of credits, where nothing was billed in dollars', async () => {
    const only = amount({ credits: 8, turns: 4 })
    show({ ...spend, total: only, agents: [{ name: 'kas-agent', ...only, models: [], uses: [] }] })
    await waitFor(() => screen.getByTestId('spend-table'))
    expect(screen.getAllByRole('columnheader').map((one) => one.textContent)).not.toContain('ドル')
    expect(cells('kas-agent').slice(1, 3)).toEqual(['100%', '8.00'])
  })

  it('breaks an agent down by use and by model', async () => {
    show(spend)
    await waitFor(() => screen.getByTestId('spend-table'))
    const text = screen.getByTestId('spend-row-my-helper').textContent
    expect(text).toContain('サブエージェント: 約 $69.50 · 5 回')
    expect(text).toContain('fable: 約 $69.50 · 5 回')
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

  it('tells no record, no spend in the period, and a folder it could not read apart', async () => {
    const none = { ...spend, agents: [], total: amount({}) }
    show({ ...none, recorded: false })
    await waitFor(() => expect(screen.getByTestId('spend-empty').textContent).toContain('まだありません'))
    document.body.innerHTML = ''
    show(none)
    await waitFor(() => expect(screen.getByTestId('spend-empty').textContent).toBe('この期間の費用の記録はありません。'))
    document.body.innerHTML = ''
    show({ ...none, recorded: false, problems: [{ name: 'usage/tokens', reason: 'Operation not permitted' }] })
    await waitFor(() => expect(screen.getByTestId('spend-empty').textContent).toContain('読めませんでした'))
    expect(screen.getByText(/Operation not permitted/)).toBeTruthy()
  })

  it('with a project, says what no project can be told for', async () => {
    const gets = show({ ...spend, elsewhere: amount({ cost: 4, credits: 1, turns: 3 }) }, { project: '/work/a' })
    await waitFor(() => expect(screen.getByTestId('spend-elsewhere').textContent).toContain('$4.00 + 1.00 クレジット'))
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
    expect(screen.getByTestId('tab-agents').getAttribute('aria-selected')).toBe('true')
    await waitFor(() => expect(screen.getByTestId('agent-description').textContent).toBe('A helper the person wrote themselves.'))
  })
})

describe('amounts in words', () => {
  it('say a very small amount as small, not as nothing', () => {
    setLocale('en')
    expect([dollars(0.004, TABLES.en), dollars(0, TABLES.en), dollars(1234.5, TABLES.en)]).toEqual(['< $0.01', '$0.00', '$1,234.50'])
    expect([credits(0.001, TABLES.en), percent(0.002, TABLES.en), percent(0.34, TABLES.en)]).toEqual(['< 0.01', '< 1%', '34%'])
    expect(compact(686_090_778, TABLES.en)).toBe('686.1M')
    setLocale('ja')
    expect(compact(686_090_778, TABLES.ja)).toBe('6.9億')
  })
})
