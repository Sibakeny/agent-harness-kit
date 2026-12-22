// The factory tab holds the five pages behind one row of buttons and follows the dashboard's language.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FactoryTab } from '../src/factory/FactoryTab'
import { FACTORY_STYLES } from '../src/factory/styles'
import { useWords } from '../src/words'
import { fakeFactory } from './factorySample'
import { setLocale } from './sdk-stub'

async function show() {
  const fake = fakeFactory()
  await act(async () => {
    render(<FactoryTab client={fake.client} useWords={useWords} />)
  })
  return fake
}

describe('FactoryTab', () => {
  it('starts on the list and moves between the pages with real buttons', async () => {
    await show()
    expect(screen.getByTestId('factory-list')).toBeTruthy()
    const buttons = ['list', 'create', 'settings', 'status'].map((name) => screen.getByTestId(`factory-page-${name}`))
    expect(buttons.map((one) => one.tagName)).toEqual(['BUTTON', 'BUTTON', 'BUTTON', 'BUTTON'])
    expect(buttons.map((one) => one.textContent)).toEqual(['依頼の一覧', '依頼を作る', '設定', '工場の状態'])
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true')
    await act(async () => {
      fireEvent.click(buttons[1])
    })
    expect(screen.getByTestId('factory-create')).toBeTruthy()
    expect(screen.queryByTestId('factory-list')).toBeNull()
    await act(async () => {
      fireEvent.click(buttons[2])
    })
    expect(screen.getByTestId('factory-settings')).toBeTruthy()
    await act(async () => {
      fireEvent.click(buttons[3])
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
    expect(screen.getByTestId('factory-page-list').getAttribute('aria-pressed')).toBe('true') // the detail belongs to the list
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
})
