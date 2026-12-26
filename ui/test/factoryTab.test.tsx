// The factory's screen shows one of its pages, the nav beside it names five, and both follow the dashboard's language.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { FactoryClient } from '../src/factory/api'
import { FactoryTab } from '../src/factory/FactoryTab'
import { useFactoryPlace } from '../src/factory/place'
import { FACTORY_STYLES } from '../src/factory/styles'
import { factoryWordsFor } from '../src/factory/words'
import { SideNav } from '../src/SideNav'
import { STYLES } from '../src/styles'
import { useWords } from '../src/words'
import type { FactoryStatus } from '../src/factoryTypes'
import { example, fakeFactory } from './factorySample'
import { setLocale } from './sdk-stub'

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

async function show(over: Parameters<typeof fakeFactory>[0] = {}) {
  const fake = fakeFactory(over)
  await act(async () => {
    render(<Factory client={fake.client} />)
  })
  return fake
}

describe('FactoryTab', () => {
  it('starts on the list and moves between the pages with real buttons', async () => {
    await show()
    expect(screen.getByTestId('factory-list')).toBeTruthy()
    const buttons = ['list', 'create', 'qa', 'settings', 'status'].map((name) => screen.getByTestId(`factory-page-${name}`))
    expect(buttons.map((one) => one.tagName)).toEqual(['BUTTON', 'BUTTON', 'BUTTON', 'BUTTON', 'BUTTON'])
    expect(buttons.map((one) => one.textContent)).toEqual(['依頼の一覧', '依頼を作る', 'QA', '設定', '工場の状態'])
    expect(buttons[0].getAttribute('aria-current')).toBe('page')
    await act(async () => {
      fireEvent.click(buttons[1])
    })
    expect(screen.getByTestId('factory-create')).toBeTruthy()
    expect(screen.queryByTestId('factory-list')).toBeNull()
    await act(async () => {
      fireEvent.click(buttons[2])
    })
    expect(screen.getByTestId('factory-qa')).toBeTruthy()
    await act(async () => {
      fireEvent.click(buttons[3])
    })
    expect(screen.getByTestId('factory-settings')).toBeTruthy()
    await act(async () => {
      fireEvent.click(buttons[4])
    })
    expect(screen.getByTestId('factory-status')).toBeTruthy()
    await act(async () => {
      fireEvent.click(buttons[0])
    })
    expect(screen.getByTestId('factory-list')).toBeTruthy()
  })

  it('opens a request from the list and comes back', async () => {
    await show()
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-open-req-00000000cafe'))
    })
    expect(screen.getByTestId('factory-detail')).toBeTruthy()
    expect(screen.getByTestId('factory-detail-title').textContent).toBe('Add a dark theme to the spend table')
    expect(screen.getByTestId('factory-page-list').getAttribute('aria-current')).toBe('page') // the detail belongs to the list
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-detail-back'))
    })
    expect(screen.getByTestId('factory-list')).toBeTruthy()
    // From the list's own button to the create page too.
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-list-create'))
    })
    expect(screen.getByTestId('factory-create')).toBeTruthy()
  })

  it('follows the dashboard’s language through the words hook it is given', async () => {
    await show()
    expect(screen.getByTestId('factory-page-list').textContent).toBe('依頼の一覧')
    act(() => setLocale('en'))
    expect(screen.getByTestId('factory-page-list').textContent).toBe('Requests')
    expect(screen.getByTestId('factory-state-req-00000000cafe').textContent).toBe('Needs attention')
  })

  it('carries its own styles, in theme variables only, with the pulse off under reduced motion', () => {
    expect(FACTORY_STYLES).toContain('prefers-reduced-motion: reduce')
    expect(FACTORY_STYLES).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    // Every background a factory style sets comes with a text colour in the same rule.
    for (const rule of FACTORY_STYLES.split('\n').filter((line) => /{[^}]*background:/.test(line) && !line.startsWith('@') && !line.includes('ahk-f-step') && !line.includes('::before'))) {
      expect(rule, rule).toMatch(/color:/)
    }
  })

  const press = (id: string) =>
    act(async () => {
      fireEvent.click(screen.getByTestId(id))
    })

  it('keeps a half-written request while another page is shown', async () => {
    const { calls } = await show()
    expect(screen.queryByTestId('factory-create')).toBeNull() // nothing is read for it before it is opened
    await press('factory-page-create')
    fireEvent.change(screen.getByTestId('factory-create-title'), { target: { value: 'A dark theme' } })
    fireEvent.change(screen.getByTestId('factory-create-body'), { target: { value: 'half a sentence' } })
    await press('factory-page-status')
    expect(screen.getByTestId('factory-create').closest('[hidden]')).toBeTruthy()
    await press('factory-page-create')
    expect(screen.getByTestId('factory-create').closest('[hidden]')).toBeNull()
    expect((screen.getByTestId('factory-create-title') as HTMLInputElement).value).toBe('A dark theme')
    expect((screen.getByTestId('factory-create-body') as HTMLTextAreaElement).value).toBe('half a sentence')
    expect(calls.filter((call) => call.name === 'create')).toHaveLength(0)
  })

  it('moves the focus to the page a button inside a page leads to, and leaves it on the nav', async () => {
    await show()
    const panel = screen.getByTestId('factory-panel')
    await press('factory-open-req-00000000cafe')
    expect(document.activeElement).toBe(panel)
    expect(panel.getAttribute('aria-label')).toBe('依頼の詳細')
    screen.getByTestId('factory-detail-back').focus()
    await press('factory-detail-back')
    expect(document.activeElement).toBe(panel)
    expect(panel.getAttribute('aria-label')).toBe('依頼の一覧')
    const button = screen.getByTestId('factory-page-settings')
    button.focus()
    await press('factory-page-settings')
    expect(document.activeElement).toBe(button)
  })

  it('goes from the waiting box to the status page when the factory is not running', async () => {
    const status = example<FactoryStatus>('status.json')
    status.alive = false
    await show({ status: async () => status })
    await press('factory-page-create')
    fireEvent.change(screen.getByTestId('factory-create-title'), { target: { value: 'A' } })
    fireEvent.change(screen.getByTestId('factory-create-body'), { target: { value: 'B' } })
    await press('factory-create-send')
    await press('factory-waiting-status')
    expect(screen.getByTestId('factory-status-dead')).toBeTruthy()
  })

  it('goes from the list and from a request to the status page when the factory is not running', async () => {
    const status = example<FactoryStatus>('status.json')
    status.alive = false
    await show({ status: async () => status })
    await press('factory-not-running-status')
    expect(screen.getByTestId('factory-status-dead')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByTestId('factory-panel'))
    await press('factory-page-list')
    await press('factory-open-req-00000000cafe')
    await press('factory-not-running-status')
    expect(screen.getByTestId('factory-status-dead')).toBeTruthy()
  })

  it('wins over the page’s own rules where it means to: big amounts, inputs in line, large steps that wrap', async () => {
    const page = document.createElement('div')
    page.className = 'ahk-page'
    document.body.append(page)
    const { client } = fakeFactory()
    await act(async () => {
      render(
        <>
          <style>{STYLES}</style>
          <Factory client={client} />
        </>,
        { container: page },
      )
    })
    const style = (id: string) => getComputedStyle(screen.getByTestId(id))
    // The words only a screen reader reads are placed absolutely: the table's own scroll box has to hold them, or a narrow page scrolls sideways.
    expect(getComputedStyle(screen.getByTestId('factory-table').closest('.ahk-scroll')!).position).toBe('relative')
    await press('factory-open-req-00000000cafe')
    expect(style('factory-detail-cost').fontSize).toBe('22px')
    expect(style('factory-detail-steps').flexWrap).toBe('wrap')
    expect(style('factory-unit-steps-u1').flexWrap).toBe('wrap')
    await press('factory-page-status')
    expect(style('factory-status-alive').fontSize).toBe('22px')
    await press('factory-page-create')
    expect(style('factory-create-title').marginLeft).toBe('0px')
    await press('factory-page-settings')
    expect(style('factory-settings-poll_seconds').marginLeft).toBe('0px')
    page.remove()
  })
})
