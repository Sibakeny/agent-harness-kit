// Every agent in one table, with filters by origin and by tag. A row's button opens it.

import { Badge } from '@kirocrew/app-sdk/ui'
import { forwardRef, useMemo, useState } from 'react'
import { Avatar } from './Avatar'
import { Empty } from './Screen'
import type { AgentRow, Problem } from './types'
import { useWords, when, type Words } from './words'

export interface AgentListProps {
  rows: AgentRow[]
  problems: Problem[]
  project: string
  selected: AgentRow | null
  onSelect: (row: AgentRow) => void
}

export function stateOf(row: AgentRow, words: Words): { label: string; variant: 'ok' | 'err' | 'warn' | 'aim' | 'muted' } {
  if (!row.defined) return { label: words.state.undefined, variant: 'err' }
  if (row.running) return { label: words.state.running, variant: 'ok' }
  if (row.dormant) return { label: words.state.dormant, variant: 'warn' }
  return { label: words.state.idle, variant: 'muted' }
}

export const AgentList = forwardRef<HTMLDivElement, AgentListProps>(function AgentList({ rows, problems, project, selected, onSelect }, ref) {
  const words = useWords()
  const [origin, setOrigin] = useState('')
  const [tag, setTag] = useState('')
  const origins = useMemo(() => Array.from(new Set(rows.map((row) => row.origin))).sort(), [rows])
  const tags = useMemo(() => Array.from(new Set(rows.flatMap((row) => row.tags))).sort(), [rows])
  // Two origins may each have an agent of one name.
  const isSelected = (row: AgentRow) => selected?.name === row.name && selected.origin === row.origin
  const shown = rows.filter((row) => (!origin || row.origin === origin) && (!tag || row.tags.includes(tag)))
  // How many agents are in each state, of all of them and not only of those the filters leave: the states in the order `stateOf` tries them.
  const counts = useMemo(() => {
    const all = new Map<string, { label: string; variant: string; count: number }>()
    for (const row of rows) {
      const { label, variant } = stateOf(row, words)
      all.set(variant, { label, variant, count: (all.get(variant)?.count ?? 0) + 1 })
    }
    return ['ok', 'muted', 'warn', 'err'].flatMap((variant) => all.get(variant) ?? [])
  }, [rows, words])

  return (
    <div className="ahk-card" ref={ref}>
      {rows.length ? (
        <ul className="ahk-pills" aria-label={words.list.status} data-testid="agent-counts">
          {counts.map((one) => (
            <li key={one.variant} className="ahk-pill" data-tone={one.variant}>
              {one.label} <strong>{one.count}</strong>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="ahk-bar">
        <label className="ahk-note">
          {words.list.filterOrigin}{' '}
          <select className="ahk-select" value={origin} onChange={(event) => setOrigin(event.target.value)} data-testid="agent-filter-origin">
            <option value="">{words.list.all}</option>
            {origins.map((one) => (
              <option key={one} value={one}>
                {words.origin[one] ?? one}
              </option>
            ))}
          </select>
        </label>
        <label className="ahk-note">
          {words.list.filterTag}{' '}
          <select className="ahk-select" value={tag} onChange={(event) => setTag(event.target.value)} data-testid="agent-filter-tag">
            <option value="">{words.list.all}</option>
            {tags.map((one) => (
              <option key={one} value={one}>
                {one}
              </option>
            ))}
          </select>
        </label>
        {/* Seen on a narrow page only: on a wide one the place of the detail says it. */}
        {rows.length ? <span className="ahk-note ahk-grow ahk-agents-hint">{words.list.pickOne}</span> : null}
      </div>
      {rows.length === 0 ? <Empty>{project ? words.list.emptyInProject : words.list.empty}</Empty> : null}
      {rows.length > 0 ? (
        <div className="ahk-scroll" role="region" aria-label={words.list.heading} tabIndex={0}>
          <table className="ahk-table ahk-pick" data-testid="agent-table">
            <thead>
              <tr>
                <th scope="col">{words.list.name}</th>
                <th scope="col">{words.list.status}</th>
                <th scope="col">{words.list.origin}</th>
                <th scope="col">{words.list.model}</th>
                <th scope="col">{words.list.lastActive}</th>
                <th scope="col" className="ahk-num">
                  {words.list.runs}
                </th>
                <th scope="col">{words.list.tags}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const state = stateOf(row, words)
                return (
                  <tr key={`${row.origin}:${row.name}`} aria-selected={isSelected(row)} data-testid={`agent-row-${row.name}`}>
                    <td className="ahk-name">
                      <span className="ahk-named">
                        <Avatar name={row.name} size="small" />
                        <button type="button" className="ahk-rowbtn" onClick={() => onSelect(row)} aria-current={isSelected(row) ? 'true' : undefined} data-testid={`agent-open-${row.name}`}>
                          {row.name}
                        </button>
                      </span>
                    </td>
                    <td className="ahk-nowrap">
                      <Badge variant={state.variant} data-testid={`agent-state-${row.name}`}>
                        {state.label}
                      </Badge>
                    </td>
                    <td className="ahk-origin">{words.origin[row.origin] ?? row.origin}</td>
                    {/* A model's name stays whole; an agent's name (above) breaks after a hyphen when the table must fit, and the table scrolls in its frame when even that is not enough. */}
                    <td className="ahk-model">{row.model ? <span className="ahk-chip ahk-mono">{row.model}</span> : null}</td>
                    <td className="ahk-nowrap">{when(row.last_active, words)}</td>
                    <td className="ahk-num">{row.run_count}</td>
                    <td className="ahk-tagcell">
                      {row.tags.map((one) => (
                        <span key={one} className="ahk-chip">
                          {one}
                        </span>
                      ))}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      <p className="ahk-note" data-testid="ledger-note">
        {words.list.ledgerNote}
      </p>
      {problems.length ? (
        <details>
          <summary className="ahk-warn">
            {words.list.problems} ({problems.length})
          </summary>
          <ul className="ahk-mono">
            {problems.map((problem) => (
              <li key={problem.name}>
                {problem.name}: {problem.reason}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
})
