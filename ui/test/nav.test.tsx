// The nav and the views beside it: one mark for where the person is, the factory's pages under the factory, and what is
// kept or put back when the person moves. What changes with the width is seen in a browser only: jsdom knows no container.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from '../src/App'
import { FACTORY_NARROW_STYLES, FACTORY_STYLES } from '../src/factory/styles'
import type { FactoryStatus, Settings } from '../src/factoryTypes'
import { NARROW_STYLES, STYLES } from '../src/styles'
import { SURFACES } from '../src/surface'
import { example, fakeFactory, NO_ACTIONS } from './factorySample'
import { fakeBackend, setApi } from './sample-app'

const FACTORY = '/apps/agent-harness-kit/api/factory'
const PAGES = ['factory-page-list', 'factory-page-create', 'factory-page-qa', 'factory-page-settings', 'factory-page-status']
const REQUEST = 'req-00000000cafe'

/** The page on the example answers: two of the factory's requests wait for the person, and it runs. */
function open() {
  const { client } = fakeFactory()
  const id = (path: string) => new URLSearchParams(path.split('?')[1]).get('id')!
  const { api, posts } = fakeBackend({
    [`${FACTORY}/requests`]: () => client.requests(),
    [`${FACTORY}/requests/detail`]: (path) => client.detail(id(path)),
    [`${FACTORY}/requests/text`]: (path) => client.text(id(path), 'plan'),
    [`${FACTORY}/status`]: () => example<FactoryStatus>('status.json'),
    [`${FACTORY}/settings`]: () => example<Settings>('settings.json'),
    [`${FACTORY}/actions`]: () => NO_ACTIONS,
  })
  setApi(api)
  render(<App />)
  return posts
}
const press = (id: string) => fireEvent.click(screen.getByTestId(id))
const items = () => within(screen.getByRole('navigation')).getAllByRole('button').map((item) => item.dataset.testid)
/** What is marked as the place the person is at, anywhere on the page. */
const here = () => [...document.querySelectorAll<HTMLElement>('[aria-current="page"]')].map((item) => item.dataset.testid)
const field = (id: string) => screen.getByTestId(id) as HTMLInputElement

describe('the nav', () => {
  it('marks one item as the place the person is at, the deepest one: a page of the factory, and the list for one request', async () => {
    open()
    expect(here()).toEqual(['tab-live'])
    for (const view of ['agents', 'spend', 'kit']) {
      press(`tab-${view}`)
      expect(here()).toEqual([`tab-${view}`])
    }
    press('tab-factory')
    for (const page of [...PAGES].reverse()) {
      press(page)
      expect(here()).toEqual([page])
      expect(screen.getByTestId('tab-factory').dataset.open).toBe('true')
      expect(screen.getByTestId('tab-factory').hasAttribute('aria-expanded')).toBe(false) // it opens a view, not a menu
    }
    fireEvent.click(await screen.findByTestId(`factory-open-${REQUEST}`))
    await screen.findByTestId('factory-detail')
    expect(here()).toEqual(['factory-page-list'])
    fireEvent.click(screen.getByTestId('factory-detail-back')) // a button of the page moves the mark too
    press('factory-list-create')
    expect(here()).toEqual(['factory-page-create'])
  })

  it('has the factory’s five pages right after the factory while it is open, not without it, and the number in both cases once', async () => {
    open()
    const closed = ['tab-live', 'tab-factory', 'tab-agents', 'tab-spend', 'tab-kit']
    await screen.findByTestId('tab-factory-waiting')
    const said = () => screen.getAllByTestId('tab-factory-waiting').map((one) => one.closest('button')!.textContent)
    for (const view of ['live', 'agents', 'spend', 'kit']) {
      press(`tab-${view}`)
      expect(items()).toEqual(closed)
      expect(said()).toEqual(['工場 2 件の依頼があなたを待っています'])
    }
    press('tab-factory')
    expect(items()).toEqual(['tab-live', 'tab-factory', ...PAGES, 'tab-agents', 'tab-spend', 'tab-kit'])
    expect(said()).toEqual(['工場 2 件の依頼があなたを待っています'])
    // The heading of the row on a narrow page is for the eye only: the list has a name of its own.
    const [heading, ...pages] = screen.getByRole('list', { name: '工場のページ' }).children
    expect([heading.textContent, heading.getAttribute('aria-hidden')]).toEqual(['工場', 'true'])
    expect(pages.map((one) => [one.textContent, one.hasAttribute('aria-hidden')])).toEqual(['依頼の一覧', '依頼を作る', 'QA', '設定', '工場の状態'].map((name) => [name, false]))
  })

  it('brings the factory back at the page it was left on, and leads to its list when the factory is open already', async () => {
    open()
    press('tab-factory')
    expect(here()).toEqual(['factory-page-list'])
    press('factory-page-status')
    press('tab-live')
    press('tab-factory')
    expect(here()).toEqual(['factory-page-status'])
    press('tab-factory')
    expect(here()).toEqual(['factory-page-list'])
    fireEvent.click(await screen.findByTestId(`factory-open-${REQUEST}`))
    await screen.findByTestId('factory-detail')
    press('tab-kit')
    press('tab-factory')
    expect(screen.getByTestId('factory-detail').closest('[hidden]')).toBeNull()
    press('tab-factory')
    expect(screen.queryByTestId('factory-detail')).toBeNull()
    expect(screen.getByTestId('factory-list')).toBeTruthy()
  })
})

describe('moving with the nav', () => {
  it('keeps a half-written request over a visit to another view, and over the factory’s own way back to the list', async () => {
    const posts = open()
    press('tab-factory')
    press('factory-page-create')
    fireEvent.change(field('factory-create-title'), { target: { value: 'A dark theme' } })
    fireEvent.change(field('factory-create-body'), { target: { value: 'half a sentence' } })
    const kept = () => [field('factory-create-title').value, field('factory-create-body').value, field('factory-create').closest('[hidden]')]
    for (const view of ['live', 'agents', 'spend', 'kit']) {
      press(`tab-${view}`)
      press('tab-factory')
      expect(kept()).toEqual(['A dark theme', 'half a sentence', null])
    }
    press('tab-factory')
    expect(here()).toEqual(['factory-page-list'])
    press('factory-page-create')
    expect(kept()).toEqual(['A dark theme', 'half a sentence', null])
    expect(posts).toEqual([])
    // A setting that is not saved yet is kept over a visit to another view as well.
    press('factory-page-settings')
    fireEvent.change(await screen.findByTestId('factory-settings-cost_ceiling_usd'), { target: { value: '7' } })
    press('tab-spend')
    press('tab-factory')
    expect(field('factory-settings-cost_ceiling_usd').value).toBe('7')
  })

  it('draws the project picker outside the boxes that measure the width, and closes it when the view changes', async () => {
    open()
    const picker = () => screen.queryByText('pick /work/picked')
    for (const away of ['spend', 'factory']) {
      press('project-pick')
      expect(picker()!.closest('.ahk-frame')).toBeNull()
      expect(picker()!.parentElement!.className).toBe('ahk-root')
      press(`tab-${away}`)
      expect(picker()).toBeNull()
      press('tab-live')
      expect(picker()).toBeNull()
    }
    await waitFor(() => screen.getByTestId('agent-table'))
  })

  it('starts each view and each page of the factory at its top, and leaves the place alone otherwise', async () => {
    open()
    const page = document.querySelector('.ahk-page')!
    const after = async (move: () => unknown) => {
      page.scrollTop = 120
      await move()
      return page.scrollTop
    }
    expect(await after(() => press('tab-spend'))).toBe(0)
    expect(await after(() => press('tab-spend'))).toBe(120) // it is the view shown
    expect(await after(() => press('project-pick'))).toBe(120) // drawn again, and nobody moved
    expect(await after(async () => fireEvent.click(await screen.findByTestId('spend-open-my-helper')))).toBe(0)
    expect(document.activeElement).toBe(screen.getByTestId('agent-heading'))
    expect(await after(() => press('tab-factory'))).toBe(0)
    expect(await after(() => press('factory-page-status'))).toBe(0)
    expect(await after(() => press('tab-factory'))).toBe(0) // to the list
    const row = await screen.findByTestId(`factory-open-${REQUEST}`)
    expect(await after(() => fireEvent.click(row))).toBe(0)
    expect(document.activeElement).toBe(screen.getByTestId('factory-panel'))
    const back = await screen.findByTestId('factory-detail-back')
    expect(await after(() => fireEvent.click(back))).toBe(0)
  })
})

describe('the rules for a narrow page', () => {
  it('go by the width the app has, never the browser’s, and stand after the rules they change', async () => {
    open()
    for (const css of [STYLES, FACTORY_STYLES, NARROW_STYLES, FACTORY_NARROW_STYLES]) expect(css).not.toMatch(/@media[^{]*width/)
    for (const css of [STYLES, FACTORY_STYLES]) expect(css).not.toContain('@container')
    for (const name of ['ahk-frame', 'ahk-page']) {
      expect(STYLES).toContain(`.${name} { container: ${name} / inline-size;`)
      expect(NARROW_STYLES).toContain(`@container ${name} (max-width: `)
    }
    const drawn = [...document.querySelectorAll('style')].map((one) => one.textContent)
    expect(drawn).toEqual([STYLES, NARROW_STYLES, FACTORY_STYLES, FACTORY_NARROW_STYLES])
    await waitFor(() => screen.getByTestId('agent-table'))
  })

  it('take every colour from the page’s own table, and none written out', () => {
    for (const css of [NARROW_STYLES, FACTORY_NARROW_STYLES]) {
      const used = [...css.matchAll(/var\((--ahk-[\w-]+)/g)].map(([, name]) => name)
      expect(used.length).toBeGreaterThan(0)
      for (const name of used) expect(SURFACES, name).toContain(`${name}: `)
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|var\(--(bg|card)\b/)
    }
  })
})
