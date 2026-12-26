// The QA page in the factory's nav and screen: its place among the pages, the way to a run and back, what is kept, and the
// number beside the factory that counts the QA runs that stopped.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import type { FactoryClient } from '../src/factory/api'
import { FactoryTab } from '../src/factory/FactoryTab'
import { useFactoryPlace } from '../src/factory/place'
import { factoryWordsFor } from '../src/factory/words'
import type { FactoryStatus, QaList, Settings } from '../src/factoryTypes'
import { SideNav } from '../src/SideNav'
import { useWords } from '../src/words'
import { example, fakeFactory, NO_ACTIONS, refusal } from './factorySample'
import { fakeBackend, setApi } from './sample-app'

const REPORTED = 'qa-e81f4494ea4f'

/** The factory's screen beside the nav, on one place, as `App` puts them together while the factory is open. */
function Factory({ client }: { client: FactoryClient }) {
  const words = useWords()
  const place = useFactoryPlace()
  return (
    <>
      <SideNav words={words} factoryWords={factoryWordsFor(words)} view="factory" page={place.page} waiting={0} onView={() => undefined} onPage={place.go} />
      <FactoryTab client={client} place={place} useWords={useWords} />
    </>
  )
}
const press = (id: string) =>
  act(async () => {
    fireEvent.click(screen.getByTestId(id))
  })
const later = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

describe('the QA page in the factory', () => {
  afterEach(() => vi.useRealTimers())

  it('is the third page of the nav, opens a run and keeps the mark on QA, and comes back', async () => {
    const { client } = fakeFactory()
    await act(async () => {
      render(<Factory client={client} />)
    })
    expect([...screen.getByRole('list', { name: '工場のページ' }).querySelectorAll('button')].map((one) => one.textContent)).toEqual(['依頼の一覧', '依頼を作る', 'QA', '設定', '工場の状態'])
    await press('factory-page-qa')
    expect(screen.getByTestId('factory-qa')).toBeTruthy()
    expect(screen.getByTestId('factory-page-qa').getAttribute('aria-current')).toBe('page')
    expect(screen.getByTestId('factory-panel').getAttribute('aria-label')).toBe('QA')
    await press(`factory-qa-open-${REPORTED}`)
    expect(screen.getByTestId('factory-qa-detail')).toBeTruthy()
    expect(screen.getByTestId('factory-qa-detail-title').textContent).toBe('Show the cost of each request on the list')
    expect([...document.querySelectorAll('[aria-current="page"]')].map((one) => one.getAttribute('data-testid'))).toEqual(['factory-page-qa'])
    expect(screen.getByTestId('factory-panel').getAttribute('aria-label')).toBe('QA の実行の詳細')
    expect(document.activeElement).toBe(screen.getByTestId('factory-panel'))
    expect(screen.getByTestId('factory-qa').closest('[hidden]')).toBeTruthy() // kept while the run is shown
    screen.getByTestId('factory-qa-detail-back').focus()
    await press('factory-qa-detail-back')
    expect(screen.getByTestId('factory-qa').closest('[hidden]')).toBeNull()
    expect(screen.queryByTestId('factory-qa-detail')).toBeNull()
    expect(document.activeElement).toBe(screen.getByTestId('factory-panel'))
    // The nav leads to the other pages and back to QA, where the list is as it was.
    await press('factory-page-list')
    expect(screen.getByTestId('factory-list')).toBeTruthy()
    await press('factory-page-qa')
    expect(screen.getByTestId('factory-qa-table')).toBeTruthy()
  })

  it('keeps a half-typed target while another page is shown, and reads the list only while it is shown', async () => {
    vi.useFakeTimers()
    const { client, calls } = fakeFactory()
    await act(async () => {
      render(<Factory client={client} />)
    })
    expect(calls.filter((call) => call.name === 'qa')).toHaveLength(0) // nothing is read for it before it is opened
    await press('factory-page-qa')
    await press('factory-qa-run')
    fireEvent.change(screen.getByTestId('factory-qa-target'), { target: { value: 'v0.4' } })
    await press('factory-page-status')
    const reads = calls.filter((call) => call.name === 'qa').length
    await later(10000)
    expect(calls.filter((call) => call.name === 'qa')).toHaveLength(reads)
    await press('factory-page-qa')
    expect((screen.getByTestId('factory-qa-target') as HTMLInputElement).value).toBe('v0.4')
    await later(5000)
    expect(calls.filter((call) => call.name === 'qa').length).toBeGreaterThan(reads)
  })
})

describe('the number beside the factory', () => {
  afterEach(() => vi.useRealTimers())
  const FACTORY = '/apps/agent-harness-kit/api/factory'

  it('counts the QA runs that stopped with the requests that wait, and stands on the requests alone when the QA runs cannot be read', async () => {
    vi.useFakeTimers()
    const { client } = fakeFactory()
    let qa: QaList | null = example<QaList>('qa-list.json')
    const { api } = fakeBackend({
      [`${FACTORY}/requests`]: () => client.requests(),
      [`${FACTORY}/qa`]: () => (qa ? qa : Promise.reject(refusal(404, 'not_found', 'x'))),
      [`${FACTORY}/status`]: () => example<FactoryStatus>('status.json'),
      [`${FACTORY}/settings`]: () => example<Settings>('settings.json'),
      [`${FACTORY}/actions`]: () => NO_ACTIONS,
    })
    setApi(api)
    render(<App />)
    await later(0)
    // Two requests wait in the example list, and one QA run stopped.
    expect(screen.getByTestId('tab-factory-waiting').textContent).toContain('3')
    qa = null
    await later(30000)
    expect(screen.getByTestId('tab-factory-waiting').textContent).toContain('2')
    qa = { now: '2026-12-23T06:26:40Z', runs: [] }
    await later(30000)
    expect(screen.getByTestId('tab-factory-waiting').textContent).toContain('2')
    // A run that is going, reported or cancelled is not counted.
    const list = example<QaList>('qa-list.json')
    list.runs[0].run.state = 'cancelled'
    list.runs[0].run.attention = null
    qa = list
    await later(30000)
    expect(screen.getByTestId('tab-factory-waiting').textContent).toContain('2')
  })
})
