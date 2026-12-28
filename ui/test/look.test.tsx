// The page's look, as far as a jsdom can tell: the marks before the names, the pictures in the side list, the tiles and
// bars that say a number once more for the eye. Each of them adds nothing to what is read out, and none of them moves
// where less motion is wanted. How it looks is seen in a browser only.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from '../src/App'
import { client } from '../src/api'
import { stateOf } from '../src/AgentList'
import { Avatar, initials, tint, tintOf, TINTS } from '../src/Avatar'
import { FACTORY_STYLES } from '../src/factory/styles'
import { Icon } from '../src/icons'
import { KitPanel } from '../src/KitPanel'
import { LiveGraph } from '../src/LiveGraph'
import { Empty } from '../src/Screen'
import { SpendPanel } from '../src/SpendPanel'
import { NARROW_STYLES, STYLES } from '../src/styles'
import { TABLES } from '../src/words'
import { fakeBackend, kitRows, picture, rows, spend } from './sample'
import { setApi } from './sample-app'

const API = '/apps/agent-harness-kit/api'

describe('the mark before a name', () => {
  it('takes its letters from the name, without the kit\'s "ahk-" in front: the first of two parts, the first and the last of one', () => {
    expect(initials('ahk-developer')).toBe('DR')
    expect(initials('ahk-design')).toBe('DN')
    expect(initials('ahk-delivery')).toBe('DY')
    expect(initials('ahk-pipeline-deploy')).toBe('PD')
    expect(initials('kirocrew-worker')).toBe('KW')
    expect(initials('kirocrew')).toBe('KW')
    expect(initials('my_helper.v2')).toBe('MH')
    expect(initials('x')).toBe('X')
    expect(initials('設計レビュー')).toBe('設ー')
    expect(initials('ahk-')).toBe('')
    expect(initials('')).toBe('')
    expect(initials('--')).toBe('')
  })

  it("gives each of the kit's roles, and Kiro Crew's own agent, letters of its own", () => {
    const kit = Object.values(import.meta.glob<{ name: string }>('../../kit/agents/*.json', { eager: true, import: 'default' })).map(({ name }) => name)
    const names = [...kit, 'kirocrew']
    expect(names.length).toBeGreaterThanOrEqual(12)
    expect(new Set(names.map(initials)).size, names.map((name) => `${name}=${initials(name)}`).join(' ')).toBe(names.length)
  })

  it('gives a name the same tint each time, one of those the styles know', () => {
    for (const name of ['ahk-developer', 'kirocrew', 'my-helper', '設計', 'a']) {
      expect(tintOf(name)).toBe(tintOf(name))
      expect(tintOf(name)).toBeGreaterThanOrEqual(0)
      expect(tintOf(name)).toBeLessThan(TINTS)
      expect(tint(name)).toBe(tintOf(name))
    }
    expect(tint('')).toBeUndefined()
    for (let index = 0; index < TINTS; index++) expect(STYLES).toContain(`.ahk-root [data-tint="${index}"] { --agent-tint: `)
    expect(STYLES).not.toContain(`[data-tint="${TINTS}"]`)
  })

  it('is no text of the page and is skipped by a screen reader: the letters are drawn by the styles', () => {
    const { container } = render(<Avatar name="ahk-developer" size="small" />)
    const mark = container.querySelector('.ahk-avatar')!
    expect(mark.textContent).toBe('')
    expect(mark.getAttribute('aria-hidden')).toBe('true')
    expect(mark.getAttribute('data-initials')).toBe('DR')
    expect(mark.getAttribute('data-size')).toBe('small')
    expect(STYLES).toContain('.ahk-avatar::before { content: attr(data-initials); }')
  })

  it('has no tint where a name has no letters', () => {
    const { container } = render(<Avatar name="" />)
    const mark = container.querySelector('.ahk-avatar')!
    expect(mark.getAttribute('data-initials')).toBe('')
    expect(mark.hasAttribute('data-tint')).toBe(false)
    expect(STYLES).toContain('.ahk-avatar[data-initials=""]::before')
  })
})

describe('the pictures', () => {
  it('are hidden from a screen reader and take no focus', () => {
    const { container } = render(<Icon name="folder" />)
    const picture = container.querySelector('svg')!
    expect(picture.getAttribute('aria-hidden')).toBe('true')
    expect(picture.getAttribute('focusable')).toBe('false')
    expect(picture.querySelector('title')).toBeNull()
  })

  it('stand before each view in the side list, and a view is still called by its name alone', () => {
    setApi(fakeBackend().api)
    render(<App />)
    for (const name of ['live', 'factory', 'agents', 'spend', 'kit'] as const) {
      const item = screen.getByTestId(`tab-${name}`)
      expect(item.querySelectorAll('svg[aria-hidden="true"]').length, name).toBe(1)
      expect(item.querySelector('.ahk-navlabel')!.textContent, name).toBe(TABLES.ja.tabs[name])
      expect(item.textContent!.startsWith(TABLES.ja.tabs[name]), name).toBe(true)
    }
  })

  it('stand above the sentence of an empty view, and not in a small one inside a card', () => {
    const { container } = render(
      <>
        <Empty data-testid="large">何もありません</Empty>
        <Empty small data-testid="small">
          何もありません
        </Empty>
      </>,
    )
    expect(screen.getByTestId('large').querySelectorAll('.ahk-empty-icon svg[aria-hidden="true"]').length).toBe(1)
    expect(screen.getByTestId('small').querySelector('svg')).toBeNull()
    expect(screen.getByTestId('large').textContent).toBe('何もありません')
    expect(container.querySelectorAll('.ahk-empty').length).toBe(2)
  })
})

describe('the numbers said once more for the eye', () => {
  it('counts the agents of each state above the list, all of them and not only those a filter leaves', async () => {
    setApi(fakeBackend().api)
    render(<App />)
    fireEvent.click(screen.getByTestId('tab-agents'))
    const counts = await screen.findByTestId('agent-counts')
    const expected = new Map<string, number>()
    for (const row of rows) expected.set(stateOf(row, TABLES.ja).label, (expected.get(stateOf(row, TABLES.ja).label) ?? 0) + 1)
    const said = new Map([...counts.querySelectorAll('li')].map((one) => [one.firstChild!.textContent!.trim(), Number(one.querySelector('strong')!.textContent)]))
    expect(said).toEqual(expected)
    expect([...said.values()].reduce((sum, one) => sum + one, 0)).toBe(rows.length)
    const before = counts.textContent
    const origin = screen.getByTestId('agent-filter-origin') as HTMLSelectElement
    fireEvent.change(origin, { target: { value: origin.options[1].value } })
    expect(screen.getByTestId('agent-counts').textContent).toBe(before)
  })

  it('lights the tile of what runs only while something runs', async () => {
    const tiles = async (running: number) => {
      const { api } = fakeBackend({ [`${API}/activity`]: () => ({ ...picture, counts: { ...picture.counts, running } }) })
      const { unmount } = render(<LiveGraph client={client(api)} project="" shown pollMs={0} />)
      await waitFor(() => screen.getByTestId('live-counts'))
      const lit = ['running', 'idle', 'done'].map((state) => screen.getByTestId(`live-count-${state}`).getAttribute('data-live'))
      unmount()
      return lit
    }
    expect(await tiles(2)).toEqual(['true', null, null])
    expect(await tiles(0)).toEqual([null, null, null])
  })

  it('draws the shares of the spend as one bar a screen reader skips, in the region of the table', async () => {
    const { api } = fakeBackend({ [`${API}/spend`]: () => ({ ...spend, days: 30, project: '' }) })
    render(<SpendPanel client={client(api)} project="" shown known={new Set(['my-helper'])} onOpen={() => undefined} />)
    await waitFor(() => screen.getByTestId('spend-table'))
    const bar = screen.getByTestId('spend-sharebar')
    expect(bar.getAttribute('aria-hidden')).toBe('true')
    expect(bar.textContent).toBe('')
    expect(bar.parentElement).toBe(screen.getByTestId('spend-scroll'))
    expect(bar.nextElementSibling).toBe(screen.getByTestId('spend-table'))
    expect(bar.children.length).toBeGreaterThan(0)
    expect(bar.children.length).toBeLessThanOrEqual(spend.agents.length)
    const grown = [...bar.children].map((one) => Number((one as HTMLElement).style.flexGrow))
    expect(grown.every((one) => one > 0 && one <= 1)).toBe(true)
    // In the order of the table, which is the order of the amounts: no piece is longer than the one before it.
    expect(grown).toEqual([...grown].sort((a, b) => b - a))
  })

  it('says how much of the kit is on this machine, with one piece of the bar for each agent', async () => {
    const { api } = fakeBackend()
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-architect'))
    const there = kitRows.filter((row) => row.state === 'installed' || row.state === 'changed').length
    const sum = screen.getByTestId('kit-sum')
    expect(sum.textContent).toBe(`${TABLES.ja.kit.installed} ${there} / ${kitRows.length}`)
    const pieces = [...sum.querySelectorAll('.ahk-kitbar > span')]
    expect(pieces.map((one) => one.getAttribute('data-state'))).toEqual(kitRows.map((row) => row.state))
    expect(sum.querySelector('.ahk-kitbar')!.getAttribute('aria-hidden')).toBe('true')
  })

  it('lists the tools of each agent of the kit, and a press on its name chooses it', async () => {
    const { api } = fakeBackend()
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-architect'))
    for (const row of kitRows) {
      const tools = screen.queryByTestId(`kit-tools-${row.name}`)
      expect(tools ? [...tools.children].map((one) => one.textContent) : [], row.name).toEqual(row.tools)
      expect(screen.getByTestId(`kit-row-${row.name}`).getAttribute('data-state')).toBe(row.state)
    }
    const box = screen.getByTestId('kit-pick-ahk-architect') as HTMLInputElement
    expect(box.closest('label')!.querySelector('.ahk-kitname')!.textContent).toBe('ahk-architect')
    expect(box.getAttribute('aria-label')).toBe(`${TABLES.ja.kit.select} ahk-architect`)
  })
})

describe('the list of agents', () => {
  it('has the room of a detail nobody opened yet, and one column where the page is narrow', () => {
    // Beside an open detail the list keeps more of the width than the other views' panes do: at 1280px its last columns stay in sight.
    expect(STYLES).toContain('.ahk-agents { grid-template-columns: minmax(0, 3fr) minmax(260px, 1.25fr); }')
    // An agent's name may break after a hyphen, so that every column of the table fits beside the open pane at a laptop's width.
    expect(STYLES).toContain('.ahk-table td.ahk-name { overflow-wrap: normal; word-break: normal; }')
    expect(STYLES).toContain('.ahk-agents:has(> .ahk-agentpane > .ahk-empty) { grid-template-columns: minmax(0, 1fr) minmax(200px, 260px); }')
    // The rule above is stronger than the one column of a narrow page: it is taken back there by name.
    expect(NARROW_STYLES).toContain('.ahk-layout, .ahk-agents:has(> .ahk-agentpane > .ahk-empty) { grid-template-columns: minmax(0, 1fr); }')
  })

  it('breaks no tag and no model in two, and an origin only between its words', () => {
    expect(STYLES).toContain('.ahk-tagcell .ahk-chip { white-space: nowrap; }')
    // The model's chip breaks at a hyphen only; without this the cell's least width folds `sonnet` into "sonne / t".
    expect(STYLES).toContain('.ahk-table td.ahk-model .ahk-chip { overflow-wrap: normal; }')
    expect(STYLES).toContain('.ahk-table td.ahk-origin { min-width: 76px; overflow-wrap: normal; word-break: keep-all; }')
    expect(STYLES).toContain('.ahk-table td.ahk-nowrap { overflow-wrap: normal; }')
    // The tags take the room their chips need and no more, so that the last columns stay in sight beside an open detail.
    expect(STYLES).not.toContain('td.ahk-tagcell { min-width')
  })
})

describe('motion', () => {
  /** The selectors of the rules that set `property`, in the lines outside a media query. */
  const having = (styles: string, property: string) =>
    styles
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('@') && new RegExp(`[{;]\\s*${property}:`).test(line))
      .map((line) => line.slice(0, line.indexOf('{')).trim())

  it('stops every change of colour that takes time where less motion is wanted', () => {
    const still = STYLES.split('\n').find((line) => line.startsWith('@media (prefers-reduced-motion: reduce)'))!
    // The elements named by the rule in that line that sets `transition: none`: each selector of its list, a compound one by its last part.
    const end = still.indexOf('{ transition: none')
    const off = still
      .slice(still.lastIndexOf('}', end) + 1, end)
      .split(',')
      .map((one) => one.trim().split(' ').pop()!)
    const moving = having(STYLES, 'transition')
    expect(moving.length).toBeGreaterThan(4)
    for (const selector of moving) {
      // The rule that stops it names the element the transition is on: the last part of the selector, without its state.
      // A whole name, not a part of one: `.ahk-nav` would not be stopped by `.ahk-navitem`.
      const element = selector
        .split(',')[0]
        .trim()
        .replace(/(:hover|\[[^\]]*\])/g, '')
      const last = element.split(' ').pop()!
      expect(off, selector).toContain(last)
    }
  })

  it('adds no motion to the factory pages', () => {
    expect(having(FACTORY_STYLES, 'transition')).toEqual([])
    expect(having(FACTORY_STYLES, 'animation')).toEqual(['li[data-moving="true"] > .ahk-f-step'])
  })
})
