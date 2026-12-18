// Where each card of the live picture is drawn, and how its text is cut to fit.
//
// The picture reads from left to right: a parent in one column, the things it
// started in the next column, their own children in the one after. Every node
// is one card of a fixed size. Each leaf takes a row of its own and a parent
// sits level with the middle of its children's rows, so two cards can never
// overlap, whatever the input. The same input always gives the same layout,
// and the picture is exactly as wide and as tall as its content.

import type { GraphEdge, GraphNode } from './types'

/** The card and the room around it, in px of the picture's own coordinates. */
export const CARD = {
  width: 264,
  height: 60,
  /** Between a column and the next: room for the curve of an edge. */
  gapX: 56,
  /** Between a row and the next. */
  gapY: 14,
  /** Around the whole picture. */
  pad: 16,
  /** Where the state mark sits, from the card's left edge. */
  markX: 22,
  /** Where the text starts, from the card's left edge. */
  textX: 42,
  /** Kept free at the card's right edge; a pill's end is round there. */
  textRight: 12,
  /** Baselines of the two lines, from the card's top edge. */
  labelY: 25,
  sublabelY: 44,
} as const

export const LABEL_PX = 13
export const SUBLABEL_PX = 11

// Text is measured in "units". One unit is the room a narrow half-width
// character is given, UNIT_EM of the font size; a full-width character is two.
// The room per kind of character (see `unitsOfChar`) was set against glyph
// widths measured in a browser, in the dashboard's own font and in the common
// system fonts: full-width and narrow characters get at least their widest
// glyph, the others a little more than their average. Real names and
// sentences therefore fit when they are said to fit. A line that a browser
// still measures wider than its room (a font wider than those, a run of the
// widest letters) is drawn narrower by the page, never past the card's edge.
const UNIT_EM = 0.52
/** The widest a line of a card may be drawn, in px. */
export const TEXT_PX = CARD.width - CARD.textX - CARD.textRight

/** How many units each line of a card may hold. */
export const LABEL_UNITS = Math.floor(TEXT_PX / (LABEL_PX * UNIT_EM))
export const SUBLABEL_UNITS = Math.floor(TEXT_PX / (SUBLABEL_PX * UNIT_EM))

const ELLIPSIS = '…'
const ELLIPSIS_UNITS = 2 // the system fonts draw it as wide as a full-width character

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface Placed {
  width: number
  height: number
  at: Map<string, Box>
  /** Column of each node: 0 for a root, 1 for its children, and so on. */
  depth: Map<string, number>
}

/**
 * The room one character is given, in units: 1 for a narrow half-width one
 * (`i`, `l`, `-`, a space), 1.1 for other lower-case letters and digits, 1.4
 * for capitals, 1.8 for the widest Latin ones (`m`, `w`, `@`), and 2 for every
 * full-width character.
 */
function unitsOfChar(char: string): number {
  const code = char.codePointAt(0) ?? 0
  if (code < 0x80) {
    if (/[ijlI.,:;'!| ftr()[\]/\\-]/.test(char)) return 1
    if (/[mwMW@%&]/.test(char)) return 1.8
    if (/[A-Z]/.test(char)) return 1.4
    return 1.1
  }
  if (code >= 0xff61 && code <= 0xff9f) return 1 // half-width kana
  return 2 // full-width: kana, ideographs, Hangul, emoji; and anything unknown is given the same room
}

/** One line: line breaks, tabs and runs of spaces become single spaces. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** The room a text takes on one line, in units. A full-width character counts as two half-width ones. */
export function units(text: string): number {
  let total = 0
  for (const char of oneLine(text)) total += unitsOfChar(char)
  return total
}

/** An upper bound, in px, of the width `text` is drawn at in a font of `fontPx`. */
export function estimateWidth(text: string, fontPx: number): number {
  return units(text) * fontPx * UNIT_EM
}

/** `text` on one line, cut to at most `maxUnits` with an ellipsis when it is longer. The whole text belongs in a `<title>`. */
export function fit(text: string, maxUnits: number): string {
  const line = oneLine(text)
  if (units(line) <= maxUnits) return line
  const room = maxUnits - ELLIPSIS_UNITS
  let used = 0
  let kept = ''
  for (const char of line) {
    const next = unitsOfChar(char)
    if (used + next > room) break
    used += next
    kept += char
  }
  return kept.trimEnd() + ELLIPSIS
}

/** Running first, then the newest start, then the id: the order of roots and of the children under one parent. */
function inOrder(a: GraphNode, b: GraphNode): number {
  const running = Number(b.state === 'running') - Number(a.state === 'running')
  if (running) return running
  const started = (time(b.started) ?? -Infinity) - (time(a.started) ?? -Infinity)
  if (started) return started
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

function time(iso: string | null): number | null {
  if (!iso) return null
  const value = Date.parse(iso)
  return Number.isNaN(value) ? null : value
}

/**
 * Each node's parent, from the edges. An edge to or from a node that is not in
 * the picture, an edge from a node to itself, and a second parent for the same
 * child are ignored; a ring of nodes that name each other is opened at one
 * place, so what is left is always a forest.
 */
function parents(nodes: GraphNode[], edges: GraphEdge[]): Map<string, string> {
  const ids = new Set(nodes.map((node) => node.id))
  const parentOf = new Map<string, string>()
  for (const edge of edges) {
    if (edge.from === edge.to || !ids.has(edge.from) || !ids.has(edge.to) || parentOf.has(edge.to)) continue
    parentOf.set(edge.to, edge.from)
  }
  const settled = new Set<string>()
  for (const id of [...ids].sort()) {
    const path = new Set<string>()
    let at: string | undefined = id
    while (at !== undefined && !settled.has(at)) {
      if (path.has(at)) {
        parentOf.delete(at) // the ring closes here: this node becomes a root
        break
      }
      path.add(at)
      at = parentOf.get(at)
    }
    for (const seen of path) settled.add(seen)
  }
  return parentOf
}

export function place(nodes: GraphNode[], edges: GraphEdge[]): Placed {
  const at = new Map<string, Box>()
  const depth = new Map<string, number>()
  // Two nodes under one id would be one card twice: the first stands.
  const unique = nodes.filter((node, index) => nodes.findIndex((other) => other.id === node.id) === index)
  if (!unique.length) return { width: 0, height: 0, at, depth }

  const parentOf = parents(unique, edges)
  const children = new Map<string, GraphNode[]>()
  const roots: GraphNode[] = []
  for (const node of unique) {
    const parent = parentOf.get(node.id)
    if (parent === undefined) roots.push(node)
    else children.set(parent, [...(children.get(parent) ?? []), node])
  }
  roots.sort(inOrder)
  for (const kids of children.values()) kids.sort(inOrder)

  // Walk the forest without recursion (a chain may be long): a node is placed
  // after all of its children, level with the middle of the first and the last.
  const row = new Map<string, number>()
  let nextRow = 0
  let deepest = 0
  const stack: { node: GraphNode; depth: number; done: boolean }[] = roots.map((node) => ({ node, depth: 0, done: false })).reverse()
  while (stack.length) {
    const top = stack[stack.length - 1]
    const kids = children.get(top.node.id) ?? []
    if (!top.done && kids.length) {
      top.done = true
      for (let index = kids.length - 1; index >= 0; index--) stack.push({ node: kids[index], depth: top.depth + 1, done: false })
      continue
    }
    stack.pop()
    depth.set(top.node.id, top.depth)
    deepest = Math.max(deepest, top.depth)
    if (kids.length) row.set(top.node.id, ((row.get(kids[0].id) ?? 0) + (row.get(kids[kids.length - 1].id) ?? 0)) / 2)
    else row.set(top.node.id, nextRow++)
  }

  for (const node of unique) {
    at.set(node.id, {
      x: CARD.pad + (depth.get(node.id) ?? 0) * (CARD.width + CARD.gapX),
      y: CARD.pad + (row.get(node.id) ?? 0) * (CARD.height + CARD.gapY),
      width: CARD.width,
      height: CARD.height,
    })
  }
  return {
    width: CARD.pad * 2 + (deepest + 1) * CARD.width + deepest * CARD.gapX,
    height: CARD.pad * 2 + nextRow * CARD.height + Math.max(nextRow - 1, 0) * CARD.gapY,
    at,
    depth,
  }
}

/** The curve of an edge: from the middle of the parent's right side to the middle of the child's left side. */
export function curve(from: Box, to: Box): string {
  const x1 = from.x + from.width
  const y1 = from.y + from.height / 2
  const x2 = to.x
  const y2 = to.y + to.height / 2
  const bend = Math.max((x2 - x1) / 2, 12)
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`
}
