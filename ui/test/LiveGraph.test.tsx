import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { client } from '../src/api'
import { CARD } from '../src/layout'
import { LiveGraph, POLL_MS } from '../src/LiveGraph'
import { NARROW_STYLES, STYLES } from '../src/styles'
import type { Picture } from '../src/types'
import { fakeBackend, picture } from './sample'
import { setApi } from './sample-app'
import { setLocale } from './sdk-stub'

const ACTIVITY = '/apps/agent-harness-kit/api/activity'
const MOTION = '.ahk-pulse, .ahk-flow, .ahk-appear'

/** The sample picture with one more subagent, started just now by the same chat. */
function withNewcomer(): Picture {
  return {
    ...picture,
    total: 4,
    counts: { running: 3, idle: 0, done: 1 },
    nodes: [...picture.nodes, { id: 'cccc', kind: 'subagent', label: 'ahk-quality', agent: 'ahk-quality', state: 'running', started: '2026-12-17T12:00:01Z', updated: '2026-12-17T12:00:01Z', project: '/tmp/project-a', task_preview: 'Run the tests' }],
    edges: [...picture.edges, { from: 'dashboard_chat-1-100', to: 'cccc', at: '2026-12-17T12:00:01Z' }],
    recent: [{ from: 'dashboard_chat-1-100', to: 'cccc', at: '2026-12-17T12:00:01Z' }],
  }
}

/** A backend whose first picture is the sample and whose later ones have the newcomer, new on the second read only. */
function growingBackend() {
  let reads = 0
  return fakeBackend({ [ACTIVITY]: () => (++reads === 1 ? picture : reads === 2 ? withNewcomer() : { ...withNewcomer(), recent: [] }) })
}

function reducedMotion(matches: boolean) {
  window.matchMedia = ((query: string) =>
    ({
      matches: query.includes('prefers-reduced-motion') && matches,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList) as typeof window.matchMedia
}

describe('LiveGraph', () => {
  it('draws three nodes, two edges and one running subagent for the sample', async () => {
    reducedMotion(false)
    const { api, gets } = fakeBackend()
    render(<LiveGraph client={client(api)} project="/tmp/project-a" shown pollMs={0} />)
    await waitFor(() => expect(screen.getAllByTestId('live-node')).toHaveLength(3))
    const svg = screen.getByTestId('live-graph')
    // One card per node. A subagent's card has round ends, a chat's has rounded corners.
    const cards = [...svg.querySelectorAll('rect[data-testid="live-node"]')]
    expect(cards).toHaveLength(3)
    expect(svg.querySelectorAll('rect')).toHaveLength(3)
    expect(cards.filter((card) => card.getAttribute('data-kind') === 'subagent' && card.getAttribute('rx') === String(CARD.height / 2))).toHaveLength(2)
    expect(cards.filter((card) => card.getAttribute('data-kind') === 'chat' && card.getAttribute('rx') === '12')).toHaveLength(1)
    expect(svg.querySelectorAll('path[data-testid="live-edge"]')).toHaveLength(2) // two curves, parent to child
    expect(svg.querySelectorAll('line')).toHaveLength(0)
    expect(svg.querySelectorAll('[data-state="running"]')).toHaveLength(2) // the chat in a turn and the running subagent
    expect(svg.querySelectorAll('circle.ahk-pulse')).toHaveLength(2) // a ring pulses on each running card
    expect(svg.querySelectorAll('rect.ahk-pulse')).toHaveLength(0) // the card itself never changes size
    expect(svg.querySelectorAll('.ahk-flow')).toHaveLength(1) // the recent spawn flows
    expect(svg.querySelectorAll('[data-live="true"]')).toHaveLength(1) // the edge to the running child is marked
    // The state is told by a shape, not only by colour: a dot runs, a tick is done.
    expect(svg.querySelectorAll('[data-mark="running"]')).toHaveLength(2)
    expect(svg.querySelectorAll('path[data-mark="done"]')).toHaveLength(1)
    // Each card carries the agent's name and one second line, and the whole text as a title.
    expect([...svg.querySelectorAll('.ahk-label')].map((line) => line.textContent)).toEqual(['kirocrew', 'ahk-developer', 'ghost-agent'])
    expect([...svg.querySelectorAll('.ahk-sublabel')].map((line) => line.textContent)).toEqual(['Project A chat', 'Review the page of the project', 'Summarize the test results.'])
    expect(svg.querySelectorAll('title')).toHaveLength(3)
    // The parent stands left of its children, and no two cards share a place.
    const at = (card: Element) => [Number(card.getAttribute('x')), Number(card.getAttribute('y'))]
    const [chat, first, second] = cards.map(at)
    expect(chat[0]).toBeLessThan(first[0])
    expect(first[0]).toBe(second[0])
    expect(Math.abs(first[1] - second[1])).toBeGreaterThanOrEqual(CARD.height)
    // The numbers above the picture are of everything, drawn or not.
    expect(screen.getByTestId('live-count-running').textContent).toContain('2')
    expect(screen.getByTestId('live-count-done').textContent).toContain('1')
    expect(screen.queryByTestId('live-hidden')).toBeNull()
    expect(gets[0]).toContain('/apps/agent-harness-kit/api/activity?project=%2Ftmp%2Fproject-a')
    // The same facts stand in the table for a screen reader.
    expect(screen.getByTestId('live-table').querySelectorAll('tbody tr')).toHaveLength(3)
  })

  it('stops the animation classes when the person prefers reduced motion', async () => {
    reducedMotion(true)
    const { api } = fakeBackend()
    render(<LiveGraph client={client(api)} project="" shown pollMs={0} />)
    await waitFor(() => expect(screen.getAllByTestId('live-node')).toHaveLength(3))
    const svg = screen.getByTestId('live-graph')
    expect(svg.querySelectorAll('.ahk-pulse')).toHaveLength(0)
    expect(svg.querySelectorAll('.ahk-flow')).toHaveLength(0)
    expect(svg.querySelectorAll('[data-state="running"]')).toHaveLength(2) // the state is still told by colour
    expect(svg.querySelectorAll('[data-mark="running"]')).toHaveLength(2) // and by the mark's shape
    expect(svg.getAttribute('data-reduced-motion')).toBe('true')
  })

  it('lets a new card appear and its call flow, and does neither under reduced motion', async () => {
    for (const reduced of [false, true]) {
      reducedMotion(reduced)
      vi.useFakeTimers()
      try {
        const { api } = growingBackend()
        const view = render(<LiveGraph client={client(api)} project="" shown pollMs={50} />)
        await act(async () => {
          await vi.advanceTimersByTimeAsync(0)
        })
        expect(screen.getAllByTestId('live-node')).toHaveLength(3)
        expect(document.querySelectorAll('.ahk-appear')).toHaveLength(0) // the first picture does not "appear"
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60)
        })
        expect(screen.getAllByTestId('live-node')).toHaveLength(4)
        if (reduced) {
          expect(document.querySelectorAll(MOTION)).toHaveLength(0) // no motion class at all, the new ones included
        } else {
          expect(document.querySelectorAll('.ahk-appear')).toHaveLength(1)
          expect(document.querySelectorAll('.ahk-flow')).toHaveLength(2) // the newcomer's call, and the first picture's, which flows for six seconds
          expect(document.querySelectorAll('.ahk-pulse')).toHaveLength(3)
          await act(async () => {
            await vi.advanceTimersByTimeAsync(7000)
          })
          expect(document.querySelectorAll('.ahk-appear, .ahk-flow')).toHaveLength(0) // both end; only the running rings go on
          expect(document.querySelectorAll('.ahk-pulse')).toHaveLength(3)
        }
        view.unmount()
      } finally {
        vi.useRealTimers()
      }
    }
  })

  it('reads again within two seconds', async () => {
    reducedMotion(false)
    expect(POLL_MS).toBeLessThanOrEqual(2000)
    vi.useFakeTimers()
    try {
      const { api, gets } = fakeBackend()
      render(<LiveGraph client={client(api)} project="" shown />)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(gets).toHaveLength(1)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(POLL_MS - 1)
      })
      expect(gets).toHaveLength(1)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000 - (POLL_MS - 1))
      })
      expect(gets).toHaveLength(2) // 2,000 ms after the first read, the second has been asked for
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000)
      })
      expect(gets).toHaveLength(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it('asks for everything when "all" is pressed, and for what is recent otherwise', async () => {
    reducedMotion(false)
    const { api, gets } = fakeBackend()
    render(<LiveGraph client={client(api)} project="" shown pollMs={0} />)
    await waitFor(() => expect(screen.getAllByTestId('live-node')).toHaveLength(3))
    expect(gets[0]).not.toContain('show=')
    expect(screen.getByTestId('live-show-recent').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('live-show-all').getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(screen.getByTestId('live-show-all'))
    await waitFor(() => expect(gets[gets.length - 1]).toContain('show=all'))
    expect(screen.getByTestId('live-show-all').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('live-show-recent').getAttribute('aria-pressed')).toBe('false')
    const asked = gets.length
    fireEvent.click(screen.getByTestId('live-show-recent'))
    await waitFor(() => expect(gets.length).toBeGreaterThan(asked))
    expect(gets[gets.length - 1]).not.toContain('show=')
  })

  it('says how many are not shown when some are hidden', async () => {
    reducedMotion(false)
    const { api } = fakeBackend({ [ACTIVITY]: () => ({ ...picture, total: 20, hidden: 17, counts: { running: 2, idle: 12, done: 6 } }) })
    render(<LiveGraph client={client(api)} project="" shown pollMs={0} />)
    await waitFor(() => expect(screen.getByTestId('live-hidden').textContent).toContain('ほか 17 件は出していません'))
    expect(screen.getByTestId('live-count-idle').textContent).toContain('12') // the counts are of all twenty
    expect(screen.getByTestId('live-table').querySelectorAll('tbody tr')).toHaveLength(3)
  })

  it('says so when nothing is recent, and offers everything', async () => {
    reducedMotion(false)
    const quiet: Picture = { ...picture, nodes: [], edges: [], recent: [], total: 5, hidden: 5, counts: { running: 0, idle: 4, done: 1 } }
    const { api, gets } = fakeBackend({ [ACTIVITY]: (path) => (path.includes('show=all') ? { ...picture, show: 'all' } : quiet) })
    render(<LiveGraph client={client(api)} project="" shown pollMs={0} />)
    await waitFor(() => expect(screen.getByTestId('live-empty').textContent).toContain('直近に動いたものはありません'))
    expect(screen.queryByTestId('live-graph')).toBeNull()
    expect(screen.getByTestId('live-hidden').textContent).toContain('5')
    fireEvent.click(screen.getByTestId('live-empty-show-all'))
    await waitFor(() => expect(screen.getAllByTestId('live-node')).toHaveLength(3))
    expect(gets[gets.length - 1]).toContain('show=all')
    expect(screen.queryByTestId('live-empty')).toBeNull()
  })

  it('says there are no records at all when there are none', async () => {
    reducedMotion(false)
    const none: Picture = { ...picture, nodes: [], edges: [], recent: [], total: 0, hidden: 0, counts: { running: 0, idle: 0, done: 0 } }
    const { api } = fakeBackend({ [ACTIVITY]: () => none })
    render(<LiveGraph client={client(api)} project="" shown pollMs={0} />)
    await waitFor(() => expect(screen.getByTestId('live-empty').textContent).toContain('記録がまだありません'))
    expect(screen.queryByTestId('live-empty-show-all')).toBeNull()
  })

  it('cuts a long name to fit its card and keeps the whole name in the title', async () => {
    reducedMotion(false)
    const name = 'an-agent-with-a-name-far-too-long-for-any-card-'.repeat(2)
    const long: Picture = { ...picture, nodes: picture.nodes.map((node) => (node.id === 'aaaa' ? { ...node, agent: name, label: name } : node)) }
    const { api } = fakeBackend({ [ACTIVITY]: () => long })
    render(<LiveGraph client={client(api)} project="" shown pollMs={0} />)
    await waitFor(() => expect(screen.getAllByTestId('live-node')).toHaveLength(3))
    const shown = [...screen.getByTestId('live-graph').querySelectorAll('.ahk-label')].map((line) => line.textContent ?? '')[1]
    expect(shown.endsWith('…')).toBe(true)
    expect(shown.length).toBeLessThan(40)
    expect(screen.getByTestId('live-graph').querySelectorAll('title')[1].textContent).toContain(name.trim())
  })

  it('speaks English when the dashboard does, and changes when the language is switched', async () => {
    reducedMotion(false)
    setLocale('en')
    const { api } = fakeBackend({ [ACTIVITY]: () => ({ ...picture, hidden: 17, total: 20 }) })
    render(<LiveGraph client={client(api)} project="" shown pollMs={0} />)
    await waitFor(() => expect(screen.getByTestId('live-hidden').textContent).toContain('17 more not shown.'))
    expect(screen.getByTestId('live-show-all').textContent).toBe('All')
    expect(screen.getByTestId('live-count-running').textContent).toContain('Running')
    act(() => setLocale('ja'))
    expect(screen.getByTestId('live-show-all').textContent).toBe('すべて')
    expect(screen.getByTestId('live-count-running').textContent).toContain('動作中')
  })

  it('shows the chosen node with its last task, and reads again on the poll', async () => {
    reducedMotion(false)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { api, gets } = fakeBackend()
      render(<LiveGraph client={client(api)} project="" shown pollMs={50} />)
      await waitFor(() => expect(screen.getAllByTestId('live-node')).toHaveLength(3))
      fireEvent.click(screen.getByTestId('live-row-aaaa'))
      await waitFor(() => expect(screen.getByTestId('live-task').textContent).toBe('Review the page of the project'))
      const before = gets.length
      await vi.advanceTimersByTimeAsync(120)
      expect(gets.length).toBeGreaterThan(before)
      expect(gets[gets.length - 1]).toContain('since=2026-12-17T12%3A00%3A00Z') // the last picture's time marks what is new
    } finally {
      vi.useRealTimers()
    }
  })

  it('reads nothing while the tab is not shown', async () => {
    reducedMotion(false)
    const { api, gets } = fakeBackend()
    render(<LiveGraph client={client(api)} project="" shown={false} pollMs={0} />)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(gets).toHaveLength(0)
  })

  it('says what went wrong when the backend fails', async () => {
    reducedMotion(false)
    const { api } = fakeBackend({ '/apps/agent-harness-kit/api/activity': () => Promise.reject(Object.assign(new Error('x'), { status: 500, body: '{"error":"server_error"}' })) })
    render(<LiveGraph client={client(api)} project="" shown pollMs={0} />)
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('バックエンドで問題'))
    act(() => setLocale('en')) // what went wrong is said again in the new language
    expect(screen.getByRole('alert').textContent).toContain('Something went wrong in the backend')
  })
})

const at = (id: string) => screen.getByTestId(id)
const press = (id: string) => fireEvent.click(at(id))
const inOrder = (...all: Element[]) => all.slice(1).every((one, index) => !!(all[index].compareDocumentPosition(one) & Node.DOCUMENT_POSITION_FOLLOWING))
/** New objects at each reading, as a real answer is, so that everything is drawn again. */
const again = (over: Partial<Picture> = {}) => ({ [ACTIVITY]: () => structuredClone({ ...picture, ...over }) })
const NOTHING: Partial<Picture> = { nodes: [], edges: [], recent: [], total: 0, counts: { running: 0, idle: 0, done: 0 } }

type Props = Partial<Parameters<typeof LiveGraph>[0]>
/** The sample picture, drawn, with `over` in place of any property. */
async function draw(over: Props = {}, answers: Parameters<typeof fakeBackend>[0] = again()) {
  const { api, gets } = fakeBackend(answers)
  const view = render(<LiveGraph client={client(api)} project="" shown pollMs={0} {...over} />)
  await waitFor(() => expect(gets.length).toBeGreaterThan(0))
  await act(async () => undefined)
  /** Wait until the picture was read twice more: the first of the two has been drawn by then. */
  const reread = async () => {
    const before = gets.length
    await waitFor(() => expect(gets.length).toBeGreaterThanOrEqual(before + 2))
  }
  return { ...view, gets, reread }
}

describe('from what was chosen to its definition', () => {
  const known = new Set(['ahk-developer', ''])
  const open = () => screen.queryByTestId('live-open-agent')

  it('leads there for an agent the list has, whether it was chosen in the picture or in the table, and says whose it is', async () => {
    const onOpen = vi.fn()
    await draw({ known, onOpen })
    expect(open()).toBeNull() // nothing is chosen yet
    fireEvent.click(screen.getAllByTestId('live-node')[1])
    expect(screen.getByRole('button', { name: '定義を開く（ahk-developer）' })).toBe(open())
    expect(inOrder(screen.getByRole('heading', { name: '選んだもの' }), open()!, at('live-task'))).toBe(true)
    press('live-open-agent')
    expect(onOpen.mock.calls).toEqual([['ahk-developer']])
    press('live-row-bbbb')
    expect(open()).toBeNull()
    press('live-row-aaaa')
    act(() => setLocale('en'))
    expect(open()!.textContent).toBe('Open definition (ahk-developer)')
  })

  it('is not offered for an agent the list has not, for one without a name, and where there is no list or nowhere to go', async () => {
    const onOpen = () => undefined
    const nameless = again({ nodes: picture.nodes.map((node) => (node.id === 'aaaa' ? { ...node, agent: '' } : node)) })
    const cases: [string, Props, Parameters<typeof fakeBackend>[0]?][] = [
      ['not in the list', { known: new Set(['kirocrew']), onOpen }],
      ['no name', { known, onOpen }, nameless],
      ['no list', { onOpen }],
      ['nowhere to go', { known }],
    ]
    for (const [why, props, answers] of cases) {
      const { unmount } = await draw(props, answers)
      press('live-row-aaaa')
      expect(at('live-task').textContent, why).toBe('Review the page of the project')
      expect(open(), why).toBeNull()
      unmount()
    }
  })

  it('stays the same button, with the focus on it, when the picture is read again, and goes when the agent leaves the picture', async () => {
    let gone = false
    const { reread } = await draw({ known, onOpen: () => undefined, pollMs: 20 }, { [ACTIVITY]: () => structuredClone(gone ? { ...picture, ...NOTHING } : picture) })
    press('live-row-aaaa')
    const button = open()!
    button.focus()
    await reread()
    expect(open()).toBe(button)
    expect(document.activeElement).toBe(button)
    gone = true
    await waitFor(() => expect(open()).toBeNull())
    expect(at('live-detail').textContent).toContain('図の中のものを選ぶと')
  })

  it('stays, with the picture and the tables, when a later reading fails', async () => {
    let broken = false
    const failed = () => Promise.reject(Object.assign(new Error('x'), { status: 500, body: '{"error":"server_error"}' }))
    await draw({ known, onOpen: () => undefined, pollMs: 20 }, { [ACTIVITY]: () => (broken ? failed() : structuredClone(picture)) })
    press('live-row-aaaa')
    broken = true
    await screen.findByRole('alert')
    expect([open() !== null, screen.getAllByTestId('live-node').length, (at('live-tables') as HTMLDetailsElement).hidden]).toEqual([true, 3, false])
  })

  it('opens the agents at that agent, with the focus on its heading, and what was chosen is there on the way back', async () => {
    const { api, gets } = fakeBackend()
    setApi(api)
    render(<App />)
    await screen.findByTestId('agent-table')
    press('live-show-all')
    fireEvent.click((await screen.findAllByTestId('live-node'))[1])
    ;(at('live-tables') as HTMLDetailsElement).open = false // what a press on the summary does in a browser
    press('live-open-agent')
    expect(at('tab-agents').getAttribute('aria-current')).toBe('page')
    expect(at('agents-panel').dataset.show).toBe('detail')
    expect([document.activeElement, at('agent-heading').textContent]).toEqual([at('agent-heading'), '能力: ahk-developer'])
    await screen.findByTestId('agent-description')
    expect(gets.some((path) => path.includes('/agents/detail') && path.includes('ahk-developer.json'))).toBe(true)
    press('tab-live')
    expect(at('live-open-agent').textContent).toContain('ahk-developer')
    expect([at('live-show-all').getAttribute('aria-pressed'), (at('live-tables') as HTMLDetailsElement).open]).toEqual(['true', false])
  })
})

describe('the picture first, and the rest after it', () => {
  const tables = () => at('live-tables') as HTMLDetailsElement

  it('has both tables folded in one place under the picture, open at first, and closed for as long as the person has them closed', async () => {
    const { reread } = await draw({ pollMs: 20 })
    expect([tables().open, tables().hidden, tables().querySelector('summary')!.textContent]).toEqual([true, false, '図と同じ内容の表'])
    expect([...tables().querySelectorAll('table')].map((table) => table.getAttribute('aria-label'))).toEqual(['図と同じ内容の表', '呼び出しの一覧'])
    expect(tables().contains(screen.getByRole('region', { name: '図と同じ内容の表' }))).toBe(true)
    expect(inOrder(at('live-graph'), at('live-detail'), tables())).toBe(true)
    const box = tables()
    box.open = false // what a press on the summary does in a browser
    await reread()
    press('live-show-all')
    await reread()
    expect([tables() === box, box.open]).toEqual([true, false])
  })

  it('hides the tables while there is nothing in the picture, and has them as they were left when there is', async () => {
    let empty = true
    await draw({ pollMs: 20 }, { [ACTIVITY]: () => structuredClone(empty ? { ...picture, ...NOTHING } : picture) })
    expect([at('live-empty') !== null, tables().hidden]).toEqual([true, true])
    empty = false
    await waitFor(() => expect(tables().hidden).toBe(false))
    tables().open = false
    empty = true
    await waitFor(() => expect(tables().hidden).toBe(true))
    empty = false
    await waitFor(() => expect(tables().hidden).toBe(false))
    expect(tables().open).toBe(false)
  })

  it('hides the tables before the first picture was read', () => {
    const { api } = fakeBackend({ [ACTIVITY]: () => new Promise(() => undefined) })
    render(<LiveGraph client={client(api)} project="" shown pollMs={0} />)
    expect(screen.getByText('読み込んでいます…')).toBeTruthy()
    expect(tables().hidden).toBe(true)
  })

  it('has the legend, and why nothing moves, right under the frame of the picture', async () => {
    reducedMotion(true)
    await draw()
    const column = at('live-frame').parentElement!
    const [legend, still] = [screen.getByRole('list', { name: '凡例' }), screen.getByText(/^「動きを減らす」設定のため/)]
    expect([...column.children]).toEqual([at('live-frame'), legend, still])
  })

  it('marks the one chosen, in the picture and in the table, for a screen reader too, which can reach into the picture', async () => {
    await draw()
    const marked = () => [...document.querySelectorAll<HTMLElement>('[aria-current]')].map((one) => [one.dataset.testid, one.getAttribute('aria-current')])
    expect(marked()).toEqual([])
    const nodes = screen.getAllByTestId('live-node')
    fireEvent.keyDown(nodes[1], { key: 'Enter' })
    expect(marked()).toEqual([['live-node', 'true'], ['live-row-aaaa', 'true']])
    expect(nodes[1].getAttribute('aria-current')).toBe('true')
    press('live-row-bbbb')
    expect(marked()).toEqual([['live-node', 'true'], ['live-row-bbbb', 'true']])
    expect(nodes[2].getAttribute('aria-current')).toBe('true')
    // An image would be read as one thing, and the buttons in it left out.
    expect(at('live-graph').getAttribute('role')).toBe('group')
    expect(screen.getByRole('group', { name: 'いま動いているもの' })).toBe(at('live-graph'))
  })

  it('has the rules for a narrow page, where the detail comes under the picture, and for a seen focus on what opens', () => {
    expect(STYLES).toMatch(/\.ahk-graphwrap \{[^}]*max-height: 560px;/)
    const narrow = NARROW_STYLES.slice(NARROW_STYLES.indexOf('@container ahk-page (max-width: 719px)'))
    expect(narrow).toContain('.ahk-graphwrap { max-height: min(560px, 50vh); }')
    for (const summary of ['.ahk-live-tables > summary', '.ahk-parts summary', '.ahk-screen-more summary']) {
      const rule = STYLES.split('\n').find((line) => line.includes(`${summary}:focus-visible`))
      expect(rule, summary).toContain('outline: 2px solid var(--accent)')
    }
  })
})
