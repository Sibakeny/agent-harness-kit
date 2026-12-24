// The shape every view and every page of the factory has, the parts that say "reading", "nothing" and "failed" in it, and
// which controls stand on which view. What it looks like at a width is seen in a browser only: jsdom lays nothing out.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { CSSProperties } from 'react'
import { describe, expect, it } from 'vitest'
import App from '../src/App'
import { FACTORY_STYLES } from '../src/factory/styles'
import type { FactoryStatus, Settings } from '../src/factoryTypes'
import { Dock, Empty, Failure, Loading, Screen } from '../src/Screen'
import { STYLES } from '../src/styles'
import { example, fakeFactory, NO_ACTIONS, refusal } from './factorySample'
import { fakeBackend, setApi } from './sample-app'
import { setLocale } from './sdk-stub'

const APP = '/apps/agent-harness-kit/api'
const REQUEST = 'req-00000000cafe'
const FACTORY_PAGES = ['list', 'create', 'settings', 'status'] as const

/** The page on the example answers, with `over` in place of any of them. */
function open(over: Parameters<typeof fakeBackend>[0] = {}) {
  const { client } = fakeFactory()
  const id = (path: string) => new URLSearchParams(path.split('?')[1]).get('id')!
  const { api, posts } = fakeBackend({
    [`${APP}/factory/requests`]: () => client.requests(),
    [`${APP}/factory/requests/detail`]: (path) => client.detail(id(path)),
    [`${APP}/factory/requests/text`]: (path) => client.text(id(path), 'plan'),
    [`${APP}/factory/status`]: () => example<FactoryStatus>('status.json'),
    [`${APP}/factory/settings`]: () => example<Settings>('settings.json'),
    [`${APP}/factory/actions`]: () => NO_ACTIONS,
    ...over,
  })
  setApi(api)
  render(<App />)
  return posts
}
const press = (id: string) => fireEvent.click(screen.getByTestId(id))
const there = (id: string) => screen.queryByTestId(id) !== null
const field = (id: string) => screen.getByTestId(id) as HTMLInputElement
/** Whether each stands after the one before it, in what is read and in the order Tab goes. */
const inOrder = (...all: Element[]) => all.slice(1).every((one, index) => !!(all[index].compareDocumentPosition(one) & Node.DOCUMENT_POSITION_FOLLOWING))
/** The five places of the factory one after the other, each once it is drawn. */
async function eachFactoryPage(look: (page: string) => unknown) {
  press('tab-factory')
  for (const page of FACTORY_PAGES) {
    press(`factory-page-${page}`)
    await screen.findByTestId(`factory-${page}`)
    await look(page)
  }
  press('factory-page-list')
  fireEvent.click(await screen.findByTestId(`factory-open-${REQUEST}`))
  await screen.findByTestId('factory-detail-title')
  await look('detail')
}

describe('the controls above a view', () => {
  it('narrow by a project on the three views that a project narrows, and set the dormant days on the agents alone', async () => {
    open()
    const seen: Record<string, [boolean, boolean]> = {}
    for (const view of ['live', 'agents', 'spend', 'kit']) {
      press(`tab-${view}`)
      seen[view] = [there('project-path'), there('settings-days')]
    }
    expect(seen).toEqual({ live: [true, false], agents: [true, true], spend: [true, false], kit: [false, false] })
    for (const control of ['project-pick', 'factory-bar']) expect(there(control), control).toBe(false) // the kit has nothing above it
    const pages: string[] = []
    await eachFactoryPage((page) => {
      pages.push(page)
      expect([there('project-path'), there('project-pick'), there('settings-days'), there('settings-save')], page).toEqual([false, false, false, false])
    })
    expect(pages).toEqual([...FACTORY_PAGES, 'detail'])
  })

  it('keep what was typed for the dormant days, and that it was saved, over a visit to another view', async () => {
    const posts = open()
    press('tab-agents')
    await waitFor(() => expect(field('settings-days').value).toBe('30'))
    fireEvent.change(field('settings-days'), { target: { value: '45' } })
    for (const view of ['live', 'factory', 'spend', 'kit']) {
      press(`tab-${view}`)
      press('tab-agents')
      expect(field('settings-days').value, view).toBe('45')
    }
    expect(posts).toEqual([])
    fireEvent.submit(screen.getByTestId('settings-form'))
    const said = () => within(screen.getByTestId('settings-form')).queryByRole('status')?.textContent
    await waitFor(() => expect(said()).toBe('保存しました。'))
    press('tab-kit')
    press('tab-agents')
    expect([field('settings-days').value, said()]).toEqual(['45', '保存しました。'])
  })

  it('say that the dormant days were not saved as a failure under them, and take it back with the next try', async () => {
    let refuse = true
    open({ [`${APP}/settings`]: (_path, body) => (body && refuse ? Promise.reject(refusal(500, 'server_error', 'x')) : (body ?? { dormant_days: 30 })) })
    press('tab-agents')
    await waitFor(() => expect(field('settings-days').value).toBe('30'))
    fireEvent.submit(screen.getByTestId('settings-form'))
    const failed = await screen.findByTestId('settings-error')
    expect([failed.getAttribute('role'), failed.dataset.tone]).toEqual(['alert', 'error'])
    expect(failed.textContent).toContain('バックエンドで問題')
    expect(inOrder(screen.getByTestId('settings-form'), failed)).toBe(true)
    expect(screen.getByTestId('settings-form').contains(failed)).toBe(false)
    refuse = false
    fireEvent.submit(screen.getByTestId('settings-form'))
    await waitFor(() => expect(there('settings-error')).toBe(false))
    await waitFor(() => screen.getByText('保存しました。'))
  })
})

describe('what the factory is', () => {
  const INTRO = /^issue か、この画面から出した依頼を、10 の役が.*PR のマージに人の承認はありません。PR は、テストとレビューが通ると既定ブランチに入ります。$/

  it('is said in short and whole on each of its four pages and on a request, and on no other view', async () => {
    open()
    const seen: string[] = []
    await eachFactoryPage((page) => {
      const about = screen.getByTestId('factory-about') as HTMLDetailsElement
      expect(screen.getByTestId('factory-bar').textContent, page).toContain('選んだプロジェクトに関係なく')
      expect([about.tagName, about.open, about.closest('[hidden]')], page).toEqual(['DETAILS', false, null])
      expect(about.querySelector('summary')!.textContent, page).toBe('工場のしくみ')
      expect(about.querySelector('p')!.textContent, page).toMatch(INTRO)
      expect(inOrder(screen.getByTestId('factory-bar'), about, screen.getByTestId('factory-panel')), page).toBe(true)
      seen.push(page)
    })
    expect(seen).toHaveLength(5)
    press('tab-spend')
    expect(there('factory-bar')).toBe(false)
    expect(screen.getByTestId('factory-about').closest('[hidden]')).not.toBeNull()
  })

  it('stays open once it was opened, on the next page and after a visit to another view, and is in English too', async () => {
    open()
    press('tab-factory')
    const about = () => screen.getByTestId('factory-about') as HTMLDetailsElement
    about().open = true // what a press on the summary does in a browser
    await eachFactoryPage((page) => expect(about().open, page).toBe(true))
    press('tab-live')
    press('tab-factory')
    expect(about().open).toBe(true)
    act(() => setLocale('en'))
    expect(about().open).toBe(true)
    expect(about().querySelector('summary')!.textContent).toBe('How the factory works')
    expect(about().querySelector('p')!.textContent).toMatch(/^Ten roles plan, build and check .* Merging a pull request needs no approval\. .* the review says READY\.$/)
  })
})

describe('every view and page', () => {
  /** Of what is shown, the one screen, and its parts by their names. */
  const parts = () => {
    const shown = [...document.querySelectorAll('.ahk-screen')].filter((one) => !one.closest('[hidden]'))
    expect(shown).toHaveLength(1)
    return { whole: shown[0], names: [...shown[0].children].map((one) => one.className), heading: shown[0].querySelector('.ahk-screen-title')!.children }
  }

  it('begins with its heading, once, then what can be done there, the cards, and the notes', async () => {
    open()
    await waitFor(() => screen.getByTestId('agent-table'))
    const HEAD = 'ahk-screen-head'
    const seen: Record<string, [string, number, number, boolean]> = {}
    const look = (name: string) => {
      const { whole, names, heading } = parts()
      expect(names.slice(0, 2), name).toEqual([HEAD, 'ahk-screen-body'])
      expect(heading[0].tagName, name).toBe('H2')
      // Said once: no card says the name of the screen again.
      expect([...whole.querySelectorAll('h2')].filter((one) => one.textContent === heading[0].textContent), name).toHaveLength(1)
      expect(whole.querySelector('.ahk-screen-body > .ahk-card, .ahk-screen-body > .ahk-layout > .ahk-card'), name).not.toBeNull()
      seen[name] = [heading[0].textContent!, heading.length - 1, whole.querySelectorAll('.ahk-screen-actions button, .ahk-screen-actions select, .ahk-screen-actions input').length, names.includes('ahk-screen-more')]
    }
    for (const view of ['live', 'agents', 'spend', 'kit']) {
      press(`tab-${view}`)
      if (view === 'spend') await screen.findByTestId('spend-table')
      if (view === 'kit') await screen.findByTestId('kit-select-missing')
      look(view)
    }
    press('tab-factory')
    for (const page of FACTORY_PAGES) {
      press(`factory-page-${page}`)
      if (page === 'list') await screen.findByTestId('factory-table')
      look(page)
    }
    // The heading, how many paragraphs under it, how many controls beside it, and whether there are notes after the cards.
    expect(seen).toEqual({
      live: ['いま動いているもの', 1, 2, false],
      agents: ['エージェントの一覧', 0, 2, false],
      spend: ['エージェントごとの費用', 1, 4, true],
      kit: ['キットの 11 エージェント', 2, 1, false],
      list: ['依頼の一覧', 1, 3, true],
      create: ['依頼を作る', 1, 0, false],
      settings: ['設定', 1, 0, false],
      status: ['工場の状態', 1, 1, false],
    })
  })

  it('has the parts in that order on the spend and on the factory’s list, with the main button last of the controls', async () => {
    open()
    press('tab-spend')
    await screen.findByTestId('spend-table')
    const spend = within(screen.getByTestId('spend-panel'))
    const heading = (of: typeof spend) => of.getAllByRole('heading', { level: 2 })[0]
    expect(inOrder(heading(spend), spend.getByText(/^費用の多い順です。/), spend.getByTestId('spend-days-7'), spend.getByTestId('spend-reload'), spend.getByTestId('spend-total'), spend.getByTestId('spend-table'), spend.getByText(/usage\/tokens/))).toBe(true)
    press('tab-factory')
    await screen.findByTestId('factory-table')
    const list = within(screen.getByTestId('factory-list'))
    expect(inOrder(heading(list), list.getByText(/^要注意の依頼が上/), list.getByTestId('factory-filter-state'), list.getByTestId('factory-list-reload'), list.getByTestId('factory-list-create'), list.getByTestId('factory-table'), list.getByTestId('factory-list-refreshed'))).toBe(true)
    expect([...document.querySelectorAll('.ahk-screen-actions')].filter((one) => !one.closest('[hidden]')).map((one) => (one.lastElementChild as HTMLElement).dataset.testid)).toEqual(['factory-list-create'])
  })

  it('says its heading and its text while it is read and when that fails, and then the failure before anything else', async () => {
    const refused = () => Promise.reject(refusal(500, 'server_error', 'x'))
    const never = () => new Promise(() => undefined)
    const routes = ['activity', 'agents', 'spend', 'kit', 'factory/requests', 'factory/settings', 'factory/status', 'factory/actions'].map((route) => `${APP}/${route}`)
    const all = (answer: () => unknown) => Object.fromEntries(routes.map((route) => [route, answer]))
    const SEEN = ['live', 'agents', 'spend', 'kit', 'list', 'settings', 'status']
    const go = (name: string) => {
      const page = (FACTORY_PAGES as readonly string[]).includes(name)
      press(page ? 'tab-factory' : `tab-${name}`)
      if (page) press(`factory-page-${name}`)
      return parts().whole
    }
    setApi(fakeBackend(all(never)).api)
    const reading = render(<App />)
    for (const name of SEEN) {
      const whole = go(name)
      expect(whole.querySelector('.ahk-screen-title h2')!.textContent, name).not.toBe('')
      expect(within(whole as HTMLElement).getByText('読み込んでいます…').className, name).toBe('ahk-muted')
      expect(whole.querySelector('[role="alert"], .ahk-screen-more'), name).toBeNull()
    }
    reading.unmount()
    setApi(fakeBackend(all(refused)).api)
    render(<App />)
    for (const name of SEEN) {
      const whole = go(name) as HTMLElement
      const failed = await within(whole).findByRole('alert')
      expect(failed.matches('.ahk-notice.ahk-failure[data-tone="error"]'), name).toBe(true)
      expect(failed.textContent, name).not.toBe('')
      const body = whole.querySelector('.ahk-screen-body')!
      expect([body, body.firstElementChild], name).toContain(failed.parentElement)
      expect(failed.parentElement!.firstElementChild, name).toBe(failed)
      expect(whole.querySelector('.ahk-screen-title h2')!.textContent, name).not.toBe('')
      expect(within(whole).queryByText('読み込んでいます…'), name).toBeNull()
    }
  })
})

describe('the shared parts', () => {
  it('say what they are given and no word more, and carry the attributes they are given', () => {
    render(
      <>
        <Loading data-testid="loading">A</Loading>
        <Empty data-testid="empty">
          <p>B</p>
          <button type="button">C</button>
        </Empty>
        <Empty small data-testid="small" aria-label="S">
          D
        </Empty>
        <Failure data-testid="failure">
          E <button type="button">F</button>
        </Failure>
        <Failure role="status" data-state="failed" data-testid="quiet">
          G
        </Failure>
      </>,
    )
    const at = (id: string) => screen.getByTestId(id)
    expect(['loading', 'empty', 'small', 'failure', 'quiet'].map((id) => at(id).textContent)).toEqual(['A', 'BC', 'D', 'E F', 'G'])
    expect(['loading', 'empty', 'small', 'failure', 'quiet'].map((id) => at(id).getAttribute('role'))).toEqual([null, null, null, 'alert', 'status'])
    expect([at('empty').dataset.size, at('small').dataset.size, at('small').getAttribute('aria-label')]).toEqual([undefined, 'small', 'S'])
    for (const id of ['failure', 'quiet']) expect([at(id).classList.contains('ahk-notice'), at(id).dataset.tone]).toEqual([true, 'error'])
    expect(at('quiet').dataset.state).toBe('failed')
  })

  it('stand in one order, leave out what is not there, and add no landmark of their own', () => {
    const { container, rerender } = render(
      <Screen title="T" intro="I" actions={<button type="button">go</button>} supplement={<p>more</p>} dock={<Dock notice={<p>said</p>}>buttons</Dock>} data-testid="whole">
        <div>body</div>
      </Screen>,
    )
    const whole = screen.getByTestId('whole')
    expect([...whole.children].map((one) => one.className)).toEqual(['ahk-screen-head', 'ahk-screen-body', 'ahk-screen-more', 'ahk-dock'])
    expect(whole.textContent).toBe('TIgobodymoresaidbuttons')
    expect(container.querySelector('header, footer, main, section, nav')).toBeNull()
    rerender(
      <Screen title="T">
        <div>body</div>
      </Screen>,
    )
    expect(container.querySelector('.ahk-screen-actions, .ahk-screen-more, .ahk-dock, p')).toBeNull()
    expect(container.textContent).toBe('Tbody')
  })

  it('look as the design has them: a dashed box, a small one, a bar at the lower edge, and a seen focus on what opens the text', () => {
    render(
      <div className="ahk-page" style={{ '--ahk-line': 'rgb(3, 3, 3)' } as CSSProperties}>
        <style>{STYLES}</style>
        <div className="ahk-card">
          <Empty data-testid="empty">
            <p data-testid="line">A</p>
          </Empty>
          <Empty small data-testid="small">
            B
          </Empty>
        </div>
        <Dock data-testid="dock">C</Dock>
      </div>,
    )
    const style = (id: string) => getComputedStyle(screen.getByTestId(id))
    expect([style('empty').borderTopStyle, style('empty').textAlign, style('empty').padding]).toEqual(['dashed', 'center', '24px 16px'])
    expect([style('small').borderTopStyle, style('small').textAlign, style('small').padding]).toEqual(['dashed', 'left', '10px 12px'])
    expect(style('line').marginTop).toBe('0px')
    expect(style('dock').position).toBe('sticky')
    // The bar covers the page's own padding, all of it: with less, the cards would show under it.
    const [, , side, below] = /\.ahk-page \{[^}]*padding: (\d+)px (\d+)px (\d+)px;/.exec(STYLES)!
    expect(STYLES).toMatch(new RegExp(`\\.ahk-dock \\{[^}]*bottom: -${below}px;[^}]*margin: 12px -${side}px -${below}px;`))
    expect(STYLES).toMatch(/@media \(max-height: 479px\) \{ \.ahk-dock \{ position: static; \}/)
    expect(FACTORY_STYLES).toMatch(/\.ahk-f-about > summary:focus-visible \{ outline: 2px solid var\(--accent\)/)
  })

  it('look as the design has them on the factory’s pages: a line between two groups, a bar as wide as its card, a square mark', () => {
    render(
      <div className="ahk-page" style={{ '--ahk-line': 'rgb(3, 3, 3)', '--accent': 'rgb(4, 4, 4)' } as CSSProperties}>
        <style>{STYLES}</style>
        <div className="ahk-f-tab">
          <style>{FACTORY_STYLES}</style>
          <form className="ahk-card" data-testid="card">
            <div className="ahk-f-group" data-testid="first">
              <h3 data-testid="heading">A</h3>
            </div>
            <div className="ahk-f-group" data-testid="second" />
            <Dock data-testid="dock">C</Dock>
          </form>
          <span className="ahk-f-state" data-testid="state" />
          <span className="ahk-f-turn" data-testid="turn" />
        </div>
      </div>,
    )
    const style = (id: string) => getComputedStyle(screen.getByTestId(id))
    expect([style('first').borderTopStyle, style('second').borderTopStyle, style('second').borderTopColor]).toEqual(['none', 'solid', 'rgb(3, 3, 3)'])
    expect([style('heading').fontSize, style('heading').fontWeight]).toEqual(['14px', '600'])
    // The bar covers the card's own padding, and stays where a bar of a page stays.
    const card = style('card')
    expect([style('dock').marginRight, style('dock').marginBottom, style('dock').marginLeft]).toEqual([card.paddingRight, card.paddingBottom, card.paddingLeft].map((one) => `-${one}`))
    expect(style('dock').paddingLeft).toBe(card.paddingLeft)
    expect([style('dock').position, style('dock').bottom]).toEqual(['sticky', '-40px'])
    // Told from the round badge of a state by its shape, not by its colour alone.
    expect([style('turn').borderTopLeftRadius, style('turn').borderTopStyle, style('state').borderTopLeftRadius]).toEqual(['3px', 'solid', '999px'])
    expect(FACTORY_STYLES).toMatch(/\.ahk-card:focus-visible \{ outline: 2px solid var\(--accent\)/)
  })
})
