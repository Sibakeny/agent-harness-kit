// The live picture: chats and the subagents they started, read again every two
// seconds while the tab is on screen.
//
// Each node is one card: a state mark, the agent's name, and one quiet second
// line. A parent stands to the left of what it started and a curve joins them.
// Motion carries information and nothing else: a new call flows along its
// curve, a new card fades in, and a ring pulses around the mark of a card that
// is running (the card itself never changes size). When the person asked
// their OS for less motion none of that runs; the state is then told by the
// mark's shape, by colour, and by the table under the picture.
//
// The picture and what was chosen in it stand first. The same facts as tables
// come after them, open to begin with, since they stand in for the picture.

import { Badge, Btn } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { failure, type Client } from './api'
import { Avatar } from './Avatar'
import { Empty, Failure, Loading, Screen } from './Screen'
import { CARD, LABEL_UNITS, SUBLABEL_UNITS, TEXT_PX, curve, fit, place } from './layout'
import type { GraphNode, NodeState, Picture, Show } from './types'
import { clock, useWords, when, type Words } from './words'

/** How often the picture is read again. A change is on screen within three seconds; two leaves room for the read and the draw. */
export const POLL_MS = 2000
/** How long a new call keeps flowing, and how long a new card takes to appear. */
const FLOW_MS = 6000
const APPEAR_MS = 700
const STATES: readonly NodeState[] = ['running', 'idle', 'done']

export interface LiveGraphProps {
  client: Client
  project: string
  /** Whether the tab that holds the picture is on screen; nothing is read while it is not. */
  shown: boolean
  /** How often to read again; tests pass a small number or 0 for never. */
  pollMs?: number
  /** The agents the list has: only the definition of one of these can be opened, and only with `onOpen`. */
  known?: ReadonlySet<string>
  onOpen?: (name: string) => void
}

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function tone(state: NodeState): 'ok' | 'muted' | 'aim' {
  return state === 'running' ? 'ok' : state === 'done' ? 'muted' : 'aim'
}

/** The second line of a card: a chat's title, a subagent's instruction, and the kind of thing when there is neither. */
function secondLine(node: GraphNode, words: Words): string {
  const kind = words.kind[node.kind] ?? node.kind
  if (node.kind === 'subagent') return node.task_preview || kind
  return node.label && node.label !== node.agent && node.label !== node.id ? node.label : kind
}

/**
 * The state as a shape, so it reads without colour: a filled dot is running,
 * an open ring is idle, a tick is done.
 */
function Mark({ state, cx, cy }: { state: NodeState; cx: number; cy: number }) {
  if (state === 'running') return <circle className="ahk-mark" data-mark="running" cx={cx} cy={cy} r={5} />
  if (state === 'idle') return <circle className="ahk-mark" data-mark="idle" cx={cx} cy={cy} r={4.25} />
  return <path className="ahk-mark" data-mark="done" d={`M ${cx - 4.5} ${cy + 0.5} L ${cx - 1.25} ${cy + 3.75} L ${cx + 4.75} ${cy - 3.5}`} />
}

export function LiveGraph({ client, project, shown, pollMs = POLL_MS, known, onOpen }: LiveGraphProps) {
  const words = useWords()
  const [picture, setPicture] = useState<Picture | null>(null)
  // What was thrown, not a sentence: the sentence is made when drawing, in the language of that moment.
  const [error, setError] = useState<unknown>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [show, setShow] = useState<Show>('recent')
  const [reduced] = useState(prefersReducedMotion)
  const since = useRef<string | null>(null)
  // Calls that flowed recently and cards that just appeared, each with the time it stops: both outlive one poll.
  const flowing = useRef(new Map<string, number>())
  const fresh = useRef(new Map<string, number>())
  // The ids of the last picture; null until one was read, so the first picture does not "appear" all at once.
  const drawn = useRef<Set<string> | null>(null)
  const [, bump] = useState(0)
  const graph = useRef<SVGSVGElement>(null)
  const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden'

  const read = useCallback(async () => {
    try {
      const next = await client.activity(project, since.current, show)
      since.current = next.now
      const now = Date.now()
      for (const edge of next.recent) flowing.current.set(edge.to, now + FLOW_MS)
      if (drawn.current) for (const node of next.nodes) if (!drawn.current.has(node.id)) fresh.current.set(node.id, now + APPEAR_MS)
      drawn.current = new Set(next.nodes.map((node) => node.id))
      for (const marks of [flowing.current, fresh.current]) for (const [id, until] of marks) if (until <= now) marks.delete(id)
      setPicture(next)
      setError(null)
    } catch (thrown) {
      setError(thrown ?? new Error('unknown'))
    }
  }, [client, project, show])

  useEffect(() => {
    since.current = null
    flowing.current.clear()
    fresh.current.clear()
    drawn.current = null
    setSelected(null)
    setPicture(null)
  }, [project])

  // Switching between "recent" and "all" swaps most of the picture: that is not news, so nothing appears or flows for it.
  useEffect(() => {
    fresh.current.clear()
    drawn.current = null
  }, [show])

  useEffect(() => {
    if (!shown) return
    let stopped = false
    const tick = () => {
      if (!stopped && visible()) void read()
    }
    tick()
    const timer = pollMs > 0 ? window.setInterval(tick, pollMs) : 0
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    // The flow and appear marks expire on their own clock; redraw once they should go.
    const fade = pollMs > 0 ? window.setInterval(() => bump((n) => n + 1), 1000) : 0
    return () => {
      stopped = true
      if (timer) window.clearInterval(timer)
      if (fade) window.clearInterval(fade)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [shown, read, pollMs])

  // The lines of a card are cut by an estimate of their width (see layout.ts).
  // Should a font be wider than the estimate allows, the line is drawn narrower
  // rather than past the card's edge. A browser measures; where nothing can
  // (a test without layout), the estimate stands.
  useLayoutEffect(() => {
    for (const line of graph.current?.querySelectorAll<SVGTextElement>('.ahk-label, .ahk-sublabel') ?? []) {
      line.removeAttribute('textLength')
      line.removeAttribute('lengthAdjust')
      if (typeof line.getComputedTextLength !== 'function') continue
      if (line.getComputedTextLength() > TEXT_PX) {
        line.setAttribute('textLength', String(TEXT_PX))
        line.setAttribute('lengthAdjust', 'spacingAndGlyphs')
      }
    }
  })

  const nodes = picture?.nodes ?? []
  const edges = picture?.edges ?? []
  const placed = useMemo(() => place(nodes, edges), [nodes, edges])
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes])
  const chosen = selected ? byId.get(selected) ?? null : null
  // The agent whose definition can be opened from here, if any.
  const listed = chosen && onOpen && known?.has(chosen.agent) ? chosen.agent : ''
  const now = Date.now()
  const flows = (to: string) => !reduced && (flowing.current.get(to) ?? 0) > now
  const appears = (id: string) => !reduced && (fresh.current.get(id) ?? 0) > now
  const hidden = picture?.hidden ?? 0
  const total = picture?.total ?? nodes.length
  const minutes = Math.max(1, Math.round((picture?.window_seconds ?? 3600) / 60))
  const seconds = Math.max(1, Math.round((pollMs > 0 ? pollMs : POLL_MS) / 1000))

  return (
    <Screen
      title={words.live.heading}
      intro={words.live.intro(seconds)}
      actions={
        <div className="ahk-seg" role="group" aria-label={words.live.showLabel}>
          <button type="button" className="ahk-segbtn" aria-pressed={show === 'recent'} onClick={() => setShow('recent')} data-testid="live-show-recent">
            {words.live.showRecent}
          </button>
          <button type="button" className="ahk-segbtn" aria-pressed={show === 'all'} onClick={() => setShow('all')} data-testid="live-show-all">
            {words.live.showAll}
          </button>
        </div>
      }
    >
      <div className="ahk-card">
        {error ? <Failure>{failure(error, words).message}</Failure> : null}
        {picture ? (
          <div className="ahk-stats">
            <ul className="ahk-counts" aria-label={words.live.countsLabel} data-testid="live-counts">
              {STATES.map((state) => {
                const count = picture.counts?.[state] ?? 0
                return (
                  // Only what runs is lit, and only while something does.
                  <li key={state} className="ahk-count" data-state={state} data-live={state === 'running' && count > 0 ? 'true' : undefined} data-testid={`live-count-${state}`}>
                    <span className="ahk-count-label">
                      <svg className="ahk-markicon" viewBox="0 0 14 14" width={14} height={14} aria-hidden="true">
                        <Mark state={state} cx={7} cy={7} />
                      </svg>
                      {words.state[state]}
                    </span>{' '}
                    <strong>{count}</strong>
                  </li>
                )
              })}
            </ul>
            <div className="ahk-liveline">
              <p className="ahk-note" data-testid="live-scope">
                {show === 'recent' ? words.live.recentHint(minutes) : words.live.allHint(picture.limit ?? nodes.length)}
                {hidden > 0 ? <span data-testid="live-hidden"> {words.live.hidden(hidden)}</span> : null}
              </p>
              <span className="ahk-note" data-testid="live-updated">
                {words.live.updatedAt(clock(picture.now, words))}
              </span>
            </div>
          </div>
        ) : null}
        {!picture && !error ? <Loading>{words.loading}</Loading> : null}
        <div className="ahk-layout">
          <div className="ahk-graphcol">
            {picture && nodes.length === 0 ? (
              <Empty data-testid="live-empty">
                {total === 0 ? (
                  words.live.empty
                ) : (
                  <>
                    <p>{words.live.emptyRecent}</p>
                    {show === 'recent' ? (
                      <Btn onClick={() => setShow('all')} data-testid="live-empty-show-all">
                        {words.live.emptyRecentAction}
                      </Btn>
                    ) : null}
                  </>
                )}
              </Empty>
            ) : null}
            {nodes.length > 0 ? (
              // The picture is drawn at its natural size; what does not fit scrolls inside the frame, by mouse or by keys.
              <div className="ahk-graphwrap" role="group" aria-label={words.live.frameLabel} tabIndex={0} data-testid="live-frame">
                <svg
                  ref={graph}
                  className="ahk-graph"
                  width={placed.width}
                  height={placed.height}
                  viewBox={`0 0 ${placed.width} ${placed.height}`}
                  role="group"
                  aria-label={words.live.heading}
                  data-testid="live-graph"
                  data-reduced-motion={reduced ? 'true' : undefined}
                >
                  {edges.map((edge) => {
                    const a = placed.at.get(edge.from)
                    const b = placed.at.get(edge.to)
                    if (!a || !b) return null
                    return (
                      <path
                        key={`${edge.from}->${edge.to}`}
                        className={flows(edge.to) ? 'ahk-edge ahk-flow' : 'ahk-edge'}
                        data-live={byId.get(edge.to)?.state === 'running' ? 'true' : undefined}
                        data-testid="live-edge"
                        d={curve(a, b)}
                      />
                    )
                  })}
                  {nodes.map((node) => {
                    const box = placed.at.get(node.id)
                    if (!box) return null
                    const name = node.agent || node.label || node.id
                    const second = secondLine(node, words)
                    const running = node.state === 'running'
                    const cx = box.x + CARD.markX
                    const cy = box.y + box.height / 2
                    const pick = () => setSelected(node.id)
                    return (
                      <g key={node.id} className={appears(node.id) ? 'ahk-cardg ahk-appear' : 'ahk-cardg'}>
                        <title>{`${name}\n${second}`}</title>
                        <rect
                          className="ahk-node"
                          data-state={node.state}
                          data-kind={node.kind}
                          data-selected={selected === node.id ? 'true' : undefined}
                          data-testid="live-node"
                          x={box.x}
                          y={box.y}
                          width={box.width}
                          height={box.height}
                          rx={node.kind === 'subagent' ? box.height / 2 : node.kind === 'chat' ? 12 : 4}
                          tabIndex={0}
                          role="button"
                          aria-label={`${words.live.select(name)}: ${words.kind[node.kind] ?? node.kind}, ${words.state[node.state]}`}
                          aria-current={selected === node.id ? 'true' : undefined}
                          onClick={pick}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault()
                              pick()
                            }
                          }}
                        />
                        {running && !reduced ? <circle className="ahk-ring ahk-pulse" cx={cx} cy={cy} r={5} /> : null}
                        <Mark state={node.state} cx={cx} cy={cy} />
                        <text className="ahk-label" x={box.x + CARD.textX} y={box.y + CARD.labelY}>
                          {fit(name, LABEL_UNITS)}
                        </text>
                        <text className="ahk-sublabel" x={box.x + CARD.textX} y={box.y + CARD.sublabelY}>
                          {fit(second, SUBLABEL_UNITS)}
                        </text>
                      </g>
                    )
                  })}
                </svg>
              </div>
            ) : null}
            <ul className="ahk-legend" aria-label={words.live.legend}>
              {STATES.map((state) => (
                <li key={state}>
                  <svg className="ahk-markicon" viewBox="0 0 14 14" width={14} height={14} aria-hidden="true">
                    <Mark state={state} cx={7} cy={7} />
                  </svg>
                  {words.state[state]}
                </li>
              ))}
              <li>{words.live.legendChat}</li>
              <li>{words.live.legendSub}</li>
              <li>{words.live.legendEdge}</li>
            </ul>
            {reduced ? <p className="ahk-note">{words.live.reduced}</p> : null}
          </div>
          <aside className="ahk-card ahk-inset" aria-live="polite" data-testid="live-detail">
            <div className="ahk-agenthead">
              {chosen?.agent ? <Avatar name={chosen.agent} /> : null}
              <h2>{words.live.detail}</h2>
              {listed ? (
                <Btn onClick={() => onOpen?.(listed)} data-testid="live-open-agent">
                  {words.live.openAgent}
                  <span className="ahk-hidden">{words.live.openAgentOf(listed)}</span>
                </Btn>
              ) : null}
            </div>
            {chosen ? <NodeDetail node={chosen} nodes={nodes} words={words} /> : <p className="ahk-muted">{words.live.pickNode}</p>}
          </aside>
        </div>
        {/* Always drawn, `open` never changed and only hidden: whether the person closed it is kept by the browser, over every reading. */}
        <details className="ahk-live-tables" open hidden={nodes.length === 0} data-testid="live-tables">
          <summary>{words.live.tableLabel}</summary>
          <div className="ahk-scroll" role="region" aria-label={words.live.tableLabel} tabIndex={0}>
            <table className="ahk-table ahk-pick" aria-label={words.live.tableLabel} data-testid="live-table">
              <thead>
                <tr>
                  <th scope="col">{words.list.name}</th>
                  <th scope="col">{words.live.kind}</th>
                  <th scope="col">{words.live.agent}</th>
                  <th scope="col">{words.live.state}</th>
                  <th scope="col">{words.live.started}</th>
                </tr>
              </thead>
              <tbody>
                {nodes.map((node) => (
                  <tr key={node.id} aria-selected={selected === node.id}>
                    <td>
                      <button type="button" className="ahk-rowbtn" onClick={() => setSelected(node.id)} aria-current={selected === node.id ? 'true' : undefined} data-testid={`live-row-${node.id}`}>
                        {node.label}
                      </button>
                    </td>
                    <td className="ahk-nowrap">{words.kind[node.kind] ?? node.kind}</td>
                    <td>
                      {node.agent ? <Avatar name={node.agent} size="small" /> : null}
                      {node.agent}
                    </td>
                    <td className="ahk-nowrap">
                      <Badge variant={tone(node.state)}>{words.state[node.state]}</Badge>
                    </td>
                    <td className="ahk-nowrap">{when(node.started, words)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {edges.length ? (
              <table className="ahk-table" aria-label={words.live.edgesLabel}>
                <thead>
                  <tr>
                    <th scope="col">{words.live.from}</th>
                    <th scope="col">{words.live.to}</th>
                    <th scope="col">{words.live.at}</th>
                  </tr>
                </thead>
                <tbody>
                  {edges.map((edge) => (
                    <tr key={`${edge.from}->${edge.to}`}>
                      <td>{byId.get(edge.from)?.label ?? edge.from}</td>
                      <td>{byId.get(edge.to)?.label ?? edge.to}</td>
                      <td className="ahk-nowrap">{when(edge.at, words)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
        </details>
      </div>
    </Screen>
  )
}

function NodeDetail({ node, nodes, words }: { node: GraphNode; nodes: GraphNode[]; words: Words }) {
  const running = nodes.filter((other) => other.agent === node.agent && other.state === 'running')
  return (
    <dl className="ahk-facts">
      <dt className="ahk-note">{words.list.name}</dt>
      <dd>{node.label}</dd>
      <dt className="ahk-note">{words.live.kind}</dt>
      <dd>{words.kind[node.kind] ?? node.kind}</dd>
      <dt className="ahk-note">{words.live.agent}</dt>
      <dd>{node.agent || words.detail.none}</dd>
      <dt className="ahk-note">{words.live.state}</dt>
      <dd>
        <Badge variant={tone(node.state)}>{words.state[node.state]}</Badge>
      </dd>
      <dt className="ahk-note">{words.live.started}</dt>
      <dd>{when(node.started, words)}</dd>
      <dt className="ahk-note">{words.live.updated}</dt>
      <dd>{when(node.updated, words)}</dd>
      {node.project ? (
        <>
          <dt className="ahk-note">{words.live.project}</dt>
          <dd className="ahk-mono">{node.project}</dd>
        </>
      ) : null}
      {node.task_preview ? (
        <>
          <dt className="ahk-note ahk-wide">{words.live.task}</dt>
          <dd className="ahk-wide" data-testid="live-task">
            {node.task_preview}
          </dd>
        </>
      ) : null}
      <dt className="ahk-note">{words.live.sessions}</dt>
      <dd>{running.length ? running.map((other) => other.label).join(', ') : words.detail.none}</dd>
    </dl>
  )
}
