// Where the cards of the live picture go, and how their text is cut (FR4.1, NFR2).
import { describe, expect, it } from 'vitest'
import { CARD, LABEL_PX, LABEL_UNITS, SUBLABEL_PX, SUBLABEL_UNITS, TEXT_PX, curve, estimateWidth, fit, place, units, type Placed } from '../src/layout'
import type { GraphEdge, GraphNode } from '../src/types'

function node(id: string, over: Partial<GraphNode> = {}): GraphNode {
  return { id, kind: 'subagent', label: id, agent: `agent-${id}`, state: 'done', started: '2026-12-17T10:00:00Z', updated: '2026-12-17T10:05:00Z', project: '/work', task_preview: `task of ${id}`, ...over }
}

/** `parents` chats, and `children` subagents dealt out among them in turn. */
function family(parents: number, children: number): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  for (let p = 0; p < parents; p++) nodes.push(node(`chat-${p}`, { kind: 'chat', label: `Chat number ${p}`, agent: 'kirocrew', state: p === 0 ? 'running' : 'idle' }))
  for (let c = 0; c < children; c++) {
    nodes.push(node(`sub-${c}`, { state: c % 5 === 0 ? 'running' : 'done', started: `2026-12-17T10:${String(c % 60).padStart(2, '0')}:00Z` }))
    edges.push({ from: `chat-${c % parents}`, to: `sub-${c}`, at: null })
  }
  return { nodes, edges }
}

/** How many pairs of cards share any area. */
function overlaps(placed: Placed): number {
  const boxes = [...placed.at.values()]
  let count = 0
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]
      const b = boxes[j]
      if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) count++
    }
  }
  return count
}

function outside(placed: Placed): number {
  return [...placed.at.values()].filter((box) => box.x < 0 || box.y < 0 || box.x + box.width > placed.width || box.y + box.height > placed.height).length
}

/** Every card's two lines, cut as the picture cuts them, must be estimated to fit between the text's start and the card's edge. */
function textFits(nodes: GraphNode[]): boolean {
  return nodes.every((one) => estimateWidth(fit(one.agent, LABEL_UNITS), LABEL_PX) <= TEXT_PX && estimateWidth(fit(one.task_preview || one.label, SUBLABEL_UNITS), SUBLABEL_PX) <= TEXT_PX)
}

const chain = {
  nodes: [node('chat', { kind: 'chat' }), node('child'), node('grandchild')],
  edges: [
    { from: 'chat', to: 'child', at: null },
    { from: 'child', to: 'grandchild', at: null },
  ] as GraphEdge[],
}

describe('place', () => {
  const cases: [string, { nodes: GraphNode[]; edges: GraphEdge[] }][] = [
    ['21 nodes: 5 parents and 16 children, as on this machine', family(5, 16)],
    ['40 nodes: 1 parent and 39 children', family(1, 39)],
    ['a chain of three', chain],
  ]

  for (const [name, { nodes, edges }] of cases) {
    it(`${name}: no two cards overlap, every card is inside the picture, and the text fits its card`, () => {
      const placed = place(nodes, edges)
      expect(placed.at.size).toBe(nodes.length)
      expect(overlaps(placed)).toBe(0)
      expect(outside(placed)).toBe(0)
      expect(textFits(nodes)).toBe(true)
      for (const box of placed.at.values()) expect([box.width, box.height]).toEqual([CARD.width, CARD.height])
      // A child stands in the column right of its parent, with room for the curve between them.
      for (const edge of edges) expect(placed.at.get(edge.to)!.x - placed.at.get(edge.from)!.x).toBe(CARD.width + CARD.gapX)
    })

    it(`${name}: the same input gives the same layout, whatever order it comes in`, () => {
      const first = place(nodes, edges)
      const again = place(nodes, edges)
      const shuffled = place([...nodes].reverse(), [...edges].reverse())
      expect([...again.at.entries()].sort()).toEqual([...first.at.entries()].sort())
      expect([...shuffled.at.entries()].sort()).toEqual([...first.at.entries()].sort())
      expect([again.width, again.height, shuffled.width, shuffled.height]).toEqual([first.width, first.height, first.width, first.height])
    })
  }

  it('makes the picture as large as its content: columns by depth, a row per leaf', () => {
    const three = place(chain.nodes, chain.edges)
    expect([three.depth.get('chat'), three.depth.get('child'), three.depth.get('grandchild')]).toEqual([0, 1, 2])
    expect(three.width).toBe(CARD.pad * 2 + CARD.width * 3 + CARD.gapX * 2)
    expect(three.height).toBe(CARD.pad * 2 + CARD.height) // one leaf, one row
    const wide = place(family(1, 39).nodes, family(1, 39).edges)
    expect(wide.height).toBe(CARD.pad * 2 + CARD.height * 39 + CARD.gapY * 38)
    expect(wide.width).toBe(CARD.pad * 2 + CARD.width * 2 + CARD.gapX)
    expect(place([], [])).toEqual({ width: 0, height: 0, at: new Map(), depth: new Map() })
  })

  it('puts a parent level with the middle of its children, and running children first', () => {
    const { nodes, edges } = family(1, 3) // sub-0 runs; sub-1 started 10:01, sub-2 started 10:02
    const placed = place(nodes, edges)
    const y = (id: string) => placed.at.get(id)!.y
    expect(y('sub-0')).toBeLessThan(y('sub-2')) // running first
    expect(y('sub-2')).toBeLessThan(y('sub-1')) // then the newest start
    expect(y('chat-0')).toBe((y('sub-0') + y('sub-1')) / 2)
  })

  it('never overlaps on input of an unknown shape: rings, self-edges, lost parents, doubled ids', () => {
    const nodes = [node('a'), node('b'), node('c'), node('d'), node('d'), node('e')]
    const edges: GraphEdge[] = [
      { from: 'a', to: 'b', at: null },
      { from: 'b', to: 'c', at: null },
      { from: 'c', to: 'a', at: null }, // a ring of three
      { from: 'd', to: 'd', at: null }, // itself
      { from: 'nobody', to: 'e', at: null }, // a parent that is not in the picture
      { from: 'e', to: 'b', at: null }, // a second parent for b
    ]
    const placed = place(nodes, edges)
    expect(placed.at.size).toBe(5)
    expect(overlaps(placed)).toBe(0)
    expect(outside(placed)).toBe(0)
    expect(Math.max(...placed.depth.values())).toBe(2) // the ring was opened into a chain of three
  })

  it('never overlaps on two hundred nodes joined at random', () => {
    let seed = 7
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    for (let round = 0; round < 20; round++) {
      const nodes = Array.from({ length: 200 }, (_, n) => node(`n${n}`, { state: random() < 0.2 ? 'running' : 'idle' }))
      const edges = Array.from({ length: 220 }, () => ({ from: `n${Math.floor(random() * 200)}`, to: `n${Math.floor(random() * 200)}`, at: null }))
      const placed = place(nodes, edges)
      expect(placed.at.size).toBe(200)
      expect(overlaps(placed)).toBe(0)
      expect(outside(placed)).toBe(0)
    }
  })

  it('places a chain of five thousand without running out of stack', () => {
    const nodes = Array.from({ length: 5000 }, (_, n) => node(`n${n}`))
    const edges = Array.from({ length: 4999 }, (_, n) => ({ from: `n${n}`, to: `n${n + 1}`, at: null }))
    const placed = place(nodes, edges)
    expect(placed.depth.get('n4999')).toBe(4999)
    expect(placed.height).toBe(CARD.pad * 2 + CARD.height)
  })

  it('draws an edge from the middle of the parent’s right side to the middle of the child’s left side', () => {
    const placed = place(chain.nodes, chain.edges)
    const from = placed.at.get('chat')!
    const to = placed.at.get('child')!
    const path = curve(from, to)
    expect(path.startsWith(`M ${from.x + from.width} ${from.y + from.height / 2} C `)).toBe(true)
    expect(path.endsWith(`, ${to.x} ${to.y + to.height / 2}`)).toBe(true)
  })
})

describe('fit', () => {
  it('cuts a name of 80 half-width characters and marks the cut', () => {
    const long = 'ahk-very-long-agent-name-'.repeat(4).slice(0, 80)
    const cut = fit(long, LABEL_UNITS)
    expect(long).toHaveLength(80)
    expect(cut.endsWith('…')).toBe(true)
    expect(cut.length).toBeLessThan(80)
    expect(long.startsWith(cut.slice(0, -1))).toBe(true)
    expect(units(cut)).toBeLessThanOrEqual(LABEL_UNITS)
    expect(estimateWidth(cut, LABEL_PX)).toBeLessThanOrEqual(TEXT_PX)
  })

  it('cuts a name of 40 full-width characters, counting each as two half-width ones', () => {
    const long = '設計を見直すエージェント'.repeat(4).slice(0, 40)
    const cut = fit(long, LABEL_UNITS)
    expect(long).toHaveLength(40)
    expect(units('あ')).toBe(2 * units('i'))
    expect(units(long)).toBe(80)
    expect(cut.endsWith('…')).toBe(true)
    expect(cut.length).toBeLessThan(40)
    expect(units(cut)).toBeLessThanOrEqual(LABEL_UNITS)
    expect(estimateWidth(cut, LABEL_PX)).toBeLessThanOrEqual(TEXT_PX)
    expect(estimateWidth(fit(long, SUBLABEL_UNITS), SUBLABEL_PX)).toBeLessThanOrEqual(TEXT_PX)
  })

  it('leaves a text that fits as it is, on one line', () => {
    expect(fit('ahk-developer', LABEL_UNITS)).toBe('ahk-developer')
    expect(fit('ahk-architecture-reviewer', LABEL_UNITS)).toBe('ahk-architecture-reviewer') // the kit's longest name is shown whole
    expect(fit('  two\n lines\tof   text ', LABEL_UNITS)).toBe('two lines of text')
    expect(fit('', LABEL_UNITS)).toBe('')
  })

  it('gives wide letters more room than narrow ones, so the estimate is an upper bound', () => {
    expect(units('WWWW')).toBeGreaterThan(units('iiii'))
    expect(units('mmmm')).toBeGreaterThan(units('aaaa'))
    expect(fit('W'.repeat(60), LABEL_UNITS).length).toBeLessThan(fit('i'.repeat(60), LABEL_UNITS).length)
  })
})
