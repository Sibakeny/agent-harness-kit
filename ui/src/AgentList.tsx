// Every agent in one table, with filters by origin and by tag. A row's button opens it.

import { Badge } from '@kirocrew/app-sdk/ui'
import { useMemo, useState } from 'react'
import type { AgentRow, Problem } from './types'
import { useWords, when, type Words } from './words'

export interface AgentListProps {
  rows: AgentRow[]
  problems: Problem[]
  project: string
  selected: string | null
  onSelect: (row: AgentRow) => void
}

export function stateOf(row: AgentRow, words: Words): { label: string; variant: 'ok' | 'err' | 'warn' | 'aim' | 'muted' } {
  if (!row.defined) return { label: words.state.undefined, variant: 'err' }
  if (row.running) return { label: words.state.running, variant: 'ok' }
  if (row.dormant) return { label: words.state.dormant, variant: 'warn' }
  return { label: words.state.idle, variant: 'muted' }
}

export function AgentList({ rows, problems, project, selected, onSelect }: AgentListProps) {
  const words = useWords()
  const [origin, setOrigin] = useState('')
  const [tag, setTag] = useState('')
  const origins = useMemo(() => Array.from(new Set(rows.map((row) => row.origin))).sort(), [rows])
  const tags = useMemo(() => Array.from(new Set(rows.flatMap((row) => row.tags))).sort(), [rows])
  const shown = rows.filter((row) => (!origin || row.origin === origin) && (!tag || row.tags.includes(tag)))

  return (
    <div className="ahk-card">
      <h2>{words.list.heading}</h2>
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
        <span className="ahk-note ahk-grow">{words.list.pickOne}</span>
      </div>
      {rows.length === 0 ? <p className="ahk-muted">{project ? words.list.emptyInProject : words.list.empty}</p> : null}
      {rows.length > 0 ? (
        <div className="ahk-scroll" role="region" aria-label={words.list.heading} tabIndex={0}>
          <table className="ahk-table" data-testid="agent-table">
            <thead>
              <tr>
                <th scope="col">{words.list.name}</th>
                <th scope="col">{words.list.status}</th>
                <th scope="col">{words.list.origin}</th>
                <th scope="col">{words.list.model}</th>
                <th scope="col">{words.list.lastActive}</th>
                <th scope="col">{words.list.runs}</th>
                <th scope="col">{words.list.tags}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const state = stateOf(row, words)
                return (
                  <tr key={`${row.origin}:${row.name}`} aria-selected={selected === row.name} data-testid={`agent-row-${row.name}`}>
                    <td>
                      <button type="button" className="ahk-rowbtn" onClick={() => onSelect(row)} aria-current={selected === row.name ? 'true' : undefined} data-testid={`agent-open-${row.name}`}>
                        {row.name}
                      </button>
                    </td>
                    <td className="ahk-nowrap">
                      <Badge variant={state.variant} data-testid={`agent-state-${row.name}`}>
                        {state.label}
                      </Badge>
                    </td>
                    <td>{words.origin[row.origin] ?? row.origin}</td>
                    <td className="ahk-mono">{row.model}</td>
                    <td className="ahk-nowrap">{when(row.last_active, words)}</td>
                    <td className="ahk-nowrap">{row.run_count}</td>
                    <td>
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
}
