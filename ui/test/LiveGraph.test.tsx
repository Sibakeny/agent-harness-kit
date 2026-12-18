import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { client } from '../src/api'
import { CARD } from '../src/layout'
import { LiveGraph, POLL_MS } from '../src/LiveGraph'
import type { Picture } from '../src/types'
import { fakeBackend, picture } from './sample'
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
