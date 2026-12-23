// The list of agents and the detail beside it: which of the two is shown, where the focus goes on the way there and back,
// and what is kept. How it looks at a width is seen in a browser only: jsdom knows no container and lays nothing out.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { NARROW_STYLES, STYLES } from '../src/styles'
import type { AgentRow, Inventory } from '../src/types'
import { TABLES } from '../src/words'
import { helperDetail, inventory, rows } from './sample'
import { fakeBackend, setApi } from './sample-app'

const API = '/apps/agent-harness-kit/api'
const helper = rows.find((row) => row.name === 'my-helper')!
type Over = Parameters<typeof fakeBackend>[0]

/** The page at its agents, with `agents` in the list, new objects at each reading, and `over` in place of any answer. */
async function open(over: Over = {}, agents: AgentRow[] = rows) {
  const { api, posts, gets } = fakeBackend({ [`${API}/agents`]: (): Inventory => ({ ...inventory, agents: agents.map((row) => ({ ...row })) }), ...over })
  setApi(api)
  render(<App />)
  fireEvent.click(screen.getByTestId('tab-agents'))
  await screen.findByTestId('agents-panel')
  return { posts, gets }
}
const at = (id: string) => screen.getByTestId(id)
const field = (id: string) => at(id) as HTMLInputElement
const press = (id: string) => fireEvent.click(at(id))
const shows = () => at('agents-panel').dataset.show
const focused = () => (document.activeElement as HTMLElement | null)?.dataset.testid
const inOrder = (...all: Element[]) => all.slice(1).every((one, index) => !!(all[index].compareDocumentPosition(one) & Node.DOCUMENT_POSITION_FOLLOWING))
/** Open an agent that can be changed, and its form. */
async function edit() {
  press('agent-open-my-helper')
  fireEvent.click(await screen.findByTestId('agent-edit'))
}

/** Where things stand, for a jsdom that lays nothing out: the page's own top edge at 100, the detail at 260. */
const placed = () =>
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return { top: this.matches('.ahk-agentpane') ? 260 : this.matches('.ahk-page') ? 100 : 0 } as DOMRect
  })
const scrolled = vi.fn<(this: Element, how?: unknown) => void>()
/** What was brought into sight, as the text of it; jsdom has no such function, so the page works without it too. */
function watchScrolling() {
  const seen: string[] = []
  scrolled.mockImplementation(function (this: Element) {
    seen.push(this.textContent ?? '')
  })
  Element.prototype.scrollIntoView = scrolled
  return seen
}
afterEach(() => {
  delete (Element.prototype as Partial<Element>).scrollIntoView
  scrolled.mockReset()
})

describe('opening an agent', () => {
  it('shows its detail and puts the focus on the heading, before the file is read, and again for the same row', async () => {
    await open({ [`${API}/agents/detail`]: () => new Promise(() => undefined) })
    expect(shows()).toBe('list')
    press('agent-open-my-helper')
    expect([shows(), focused(), at('agent-heading').textContent]).toEqual(['detail', 'agent-heading', '能力: my-helper'])
    expect(within(at('agent-detail')).getByText('読み込んでいます…')).toBeTruthy()
    expect([at('agent-heading').tagName, at('agent-heading').tabIndex]).toEqual(['H2', -1])
    for (const id of ['agent-open-my-helper', 'agent-tag-input']) {
      at(id).focus()
      press('agent-open-my-helper')
      expect(focused(), id).toBe('agent-heading')
    }
    press('agent-open-notes')
    expect([focused(), at('agent-heading').textContent]).toEqual(['agent-heading', '能力: notes'])
  })

  it('starts the detail at its top, and leaves the page where it is while the list is beside it', async () => {
    await open()
    press('agent-open-my-helper')
    const page = document.querySelector('.ahk-page')!
    page.scrollTop = 120
    at('agent-detail').scrollTop = 80
    placed()
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    press('agent-open-my-helper')
    expect([page.scrollTop, at('agent-detail').scrollTop]).toEqual([120, 0])
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]) // the browser's own scrolling could move the dashboard too
  })

  it('moves the page to the detail where the detail does not stay beside the list', async () => {
    await open()
    // What the styles do on a narrow page and on a low one.
    document.body.insertAdjacentHTML('beforeend', '<style id="narrow">.ahk-agentpane { position: static; }</style>')
    placed()
    try {
      const page = document.querySelector('.ahk-page')!
      page.scrollTop = 40
      press('agent-open-my-helper')
      expect(page.scrollTop).toBe(200)
      // From another view the page goes to its top first, and to the detail after that.
      press('tab-spend')
      page.scrollTop = 500
      fireEvent.click(await screen.findByTestId('spend-open-my-helper'))
      expect(page.scrollTop).toBe(160)
    } finally {
      document.getElementById('narrow')!.remove()
    }
  })

  it('from the spend shows the detail with the focus on its heading, not on the nav', async () => {
    await open()
    press('tab-spend')
    fireEvent.click(await screen.findByTestId('spend-open-my-helper'))
    expect([shows(), focused(), at('agents-panel').closest('[hidden]')]).toEqual(['detail', 'agent-heading', null])
  })

  it('marks the one row that was pressed when two origins have an agent of that name', async () => {
    const twin: AgentRow = { ...helper, origin: 'project', path: '/tmp/project-a/.kiro/agents/my-helper.json' }
    await open({}, [helper, twin])
    const marked = () => screen.getAllByTestId('agent-open-my-helper').map((one) => one.getAttribute('aria-current'))
    const lines = () => screen.getAllByTestId('agent-row-my-helper').map((one) => one.getAttribute('aria-selected'))
    fireEvent.click(screen.getAllByTestId('agent-open-my-helper')[1])
    expect([marked(), lines()]).toEqual([[null, 'true'], ['false', 'true']])
    expect(at('agent-detail').textContent).toContain(twin.path)
    press('agent-back')
    expect(document.activeElement).toBe(screen.getAllByTestId('agent-open-my-helper')[1])
    fireEvent.click(screen.getAllByTestId('agent-open-my-helper')[0])
    expect(marked()).toEqual(['true', null])
  })
})

describe('going back to the list', () => {
  it('shows the list with the focus on the row that was chosen, each time it is pressed', async () => {
    await open()
    press('agent-open-notes')
    press('agent-back')
    expect([shows(), focused(), at('agent-open-notes').getAttribute('aria-current')]).toEqual(['list', 'agent-open-notes', 'true'])
    // On a wide page the button is still there, after the list: a second press leads back as well.
    at('agent-back').focus()
    press('agent-back')
    expect(focused()).toBe('agent-open-notes')
    press('agent-open-notes')
    expect([shows(), focused()]).toEqual(['detail', 'agent-heading'])
    expect(inOrder(at('agent-table'), at('agent-back'), at('agent-heading'))).toBe(true)
  })

  it('keeps a half-written change: the same row leads to it again, and so does a visit to another view', async () => {
    const { posts, gets } = await open()
    await edit()
    fireEvent.change(field('agent-field-description'), { target: { value: 'half a sentence' } })
    press('agent-back')
    press('agent-open-my-helper')
    expect([shows(), focused(), field('agent-field-description').value]).toEqual(['detail', 'agent-heading', 'half a sentence'])
    press('tab-kit')
    press('tab-agents')
    expect([shows(), field('agent-field-description').value]).toEqual(['detail', 'half a sentence'])
    expect(posts).toEqual([])
    expect(gets.filter((path) => path.startsWith(`${API}/agents/detail`))).toHaveLength(1)
  })

  it('leads to the filter by origin when the filters have taken the row away', async () => {
    await open()
    press('agent-open-my-helper')
    fireEvent.change(at('agent-filter-origin'), { target: { value: 'kit' } })
    press('agent-back')
    expect([shows(), focused()]).toEqual(['list', 'agent-filter-origin'])
  })
})

describe('the place of the detail', () => {
  it('says how to choose while nothing is chosen, with no word for a place, and nothing when there is no row', async () => {
    await open()
    expect(at('agent-unselected').textContent).toBe(TABLES.ja.list.pickOne)
    expect(at('agent-unselected').className).toBe('ahk-empty')
    expect(TABLES.ja.list.pickOne).not.toMatch(/[右左上下]/)
    expect(TABLES.en.list.pickOne).not.toMatch(/\b(right|left|above|below)\b/i)
    // Said in two places, of which the rules for the width show one.
    expect(screen.getAllByText(TABLES.ja.list.pickOne).map((one) => one.className)).toEqual(['ahk-note ahk-grow ahk-agents-hint', 'ahk-empty'])
    press('agent-open-notes')
    expect(screen.queryByTestId('agent-unselected')).toBeNull()
  })

  it('is not there when there is no agent', async () => {
    await open({}, [])
    expect([...at('agents-panel').children].map((one) => one.className)).toEqual(['ahk-card'])
    expect(screen.queryByText(TABLES.ja.list.pickOne)).toBeNull()
    expect(screen.getByText(TABLES.ja.list.empty)).toBeTruthy()
  })

  it('goes back to the unselected list when the project changes, or the agent is gone after a reading, and moves no focus', async () => {
    let agents = rows
    await open({ [`${API}/agents`]: () => ({ ...inventory, agents }) })
    press('agent-open-my-helper')
    agents = rows.filter((row) => row.name !== 'my-helper')
    at('settings-save').focus()
    fireEvent.submit(at('settings-form'))
    await screen.findByTestId('agent-unselected')
    expect([shows(), focused()]).toEqual(['list', 'settings-save'])
    press('agent-open-notes')
    expect(shows()).toBe('detail')
    press('project-pick')
    fireEvent.click(screen.getByText('pick /work/picked'))
    await screen.findByTestId('agent-unselected')
    expect([shows(), focused()]).not.toContain('agent-heading')
    expect(shows()).toBe('list')
  })

  it('has the rules for both widths: beside the list and scrolled by itself, or in its place', () => {
    expect(STYLES).toMatch(/\.ahk-agentpane \{ position: sticky; top: 0;/)
    expect(STYLES).toMatch(/\.ahk-agentpane > \.ahk-card \{[^}]*max-height: [^}]*overflow-y: auto;/)
    expect(STYLES).toMatch(/@media \(max-height: 479px\) \{ \.ahk-agentpane \{ position: static; \}/)
    expect(STYLES).toContain('.ahk-agents-hint { display: none; }')
    const narrow = NARROW_STYLES.slice(NARROW_STYLES.indexOf('@container ahk-page (max-width: 719px)'))
    for (const rule of ['.ahk-agents[data-show="detail"] > .ahk-card { display: none; }', '.ahk-agents[data-show="list"] > .ahk-agentpane { display: none; }', '.ahk-agentpane { position: static; min-height: ']) expect(narrow).toContain(rule)
  })
})

describe('changing an agent', () => {
  it('has its button beside the heading, before what the definition holds, and none where it cannot be changed here', async () => {
    await open({
      [`${API}/agents/detail`]: (path) => {
        const file = new URLSearchParams(path.split('?')[1]).get('path')!
        return { ...helperDetail, path: file, format: file.endsWith('.md') ? 'markdown' : 'json', readonly: file.includes('/kirocrew.') }
      },
    })
    press('agent-open-my-helper')
    const button = await screen.findByTestId('agent-edit')
    expect(button.parentElement).toBe(at('agent-heading').parentElement)
    expect(inOrder(at('agent-heading'), button, at('agent-description'))).toBe(true)
    for (const name of ['kirocrew', 'notes']) {
      press(`agent-open-${name}`)
      await screen.findByTestId('agent-description')
      expect(screen.queryByTestId('agent-edit'), name).toBeNull()
    }
  })

  it('puts the focus on the first field, and on the button again after a cancel and after a save, with what was said in sight', async () => {
    const seen = watchScrolling()
    const { gets } = await open()
    await edit()
    expect(focused()).toBe('agent-field-description')
    press('agent-cancel')
    await waitFor(() => expect(focused()).toBe('agent-edit'))
    press('agent-edit')
    fireEvent.change(field('agent-field-description'), { target: { value: 'Now tidier.' } })
    expect(seen).toEqual([])
    fireEvent.submit(at('agent-form'))
    await waitFor(() => expect(focused()).toBe('agent-edit'))
    expect(at('agent-said').getAttribute('role')).toBe('status')
    expect(seen).toEqual([TABLES.ja.detail.saved])
    // The list is read again after a save, and `selected` with it: that is no opening.
    await waitFor(() => expect(gets.filter((path) => path === `${API}/agents`)).toHaveLength(2))
    await act(async () => undefined)
    expect(focused()).toBe('agent-edit')
  })

  it('leaves the focus with a person who went on while it was saved', async () => {
    let answer: (value: unknown) => void = () => undefined
    await open({ [`${API}/agents/edit`]: () => new Promise((resolve) => (answer = resolve)) })
    await edit()
    fireEvent.change(field('agent-field-description'), { target: { value: 'Now tidier.' } })
    fireEvent.submit(at('agent-form'))
    press('agent-back')
    expect(focused()).toBe('agent-open-my-helper')
    await act(async () => answer({ ask_dashboard: { name: 'my-helper', changes: { description: 'Now tidier.' } } }))
    await screen.findByTestId('agent-said')
    expect([shows(), focused()]).toEqual(['list', 'agent-open-my-helper'])
  })

  it('brings what went wrong, and that nothing was changed, into sight each time, and moves no focus', async () => {
    const seen = watchScrolling()
    const refused = () => Promise.reject(Object.assign(new Error('x'), { status: 500, body: '{"error":"server_error"}' }))
    await open({ [`${API}/agents/edit`]: refused, [`${API}/tags`]: (_path, body) => (body ? refused() : { tags: {} }) })
    await edit()
    at('agent-save').focus()
    for (const times of [1, 2]) {
      fireEvent.submit(at('agent-form'))
      await waitFor(() => expect(seen).toHaveLength(times))
    }
    expect(seen).toEqual([TABLES.ja.detail.nothing, TABLES.ja.detail.nothing])
    fireEvent.change(field('agent-field-model'), { target: { value: 'auto' } })
    fireEvent.submit(at('agent-form'))
    await screen.findByTestId('agent-error')
    expect(seen).toHaveLength(3)
    expect([focused(), field('agent-field-model').value]).toEqual(['agent-save', 'auto'])
    at('agent-tag-input').focus()
    press('agent-tag-remove-chores')
    await waitFor(() => expect(seen).toHaveLength(4))
    expect(seen[3]).toContain(at('agent-error').textContent)
    expect(focused()).toBe('agent-tag-input')
    expect(scrolled.mock.calls).toEqual(seen.map(() => [{ block: 'nearest' }]))
  })
})
