// What each agent cost: a period, the sums, and one row per agent, the most expensive first.
//
// Dollars and credits are two units and are never added. A dollar sum may hold
// a part the backend worked out from tokens; it is then marked as "about" and
// the part is said on its own.

import { Btn } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { failure, type Client } from './api'
import type { Spend, SpendAmount, SpendDays, SpendPart } from './types'
import { compact, credits, dollars, percent, useWords, when, type Words } from './words'

export interface SpendPanelProps {
  client: Client
  project: string
  /** Read only while the tab is the one on screen, and again each time it comes back. */
  shown: boolean
  /** The agents the list has: only these can be opened. */
  known: ReadonlySet<string>
  onOpen: (name: string) => void
}

const PERIODS: readonly SpendDays[] = [7, 30, 90]

const whole = (one: SpendAmount) => one.cost + one.estimated

export function money(one: SpendAmount, words: Words): string {
  if (whole(one) === 0) return words.spend.noAmount
  const text = dollars(whole(one), words)
  return one.estimated > 0 ? words.spend.about(text) : text
}

export function SpendPanel({ client, project, shown, known, onOpen }: SpendPanelProps) {
  const words = useWords()
  const [days, setDays] = useState<SpendDays>(30)
  const [spend, setSpend] = useState<Spend | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  // Only the answer to the last question counts: a slow one for another period must not replace it.
  const asked = useRef(0)

  const read = useCallback(async () => {
    const mine = ++asked.current
    setBusy(true)
    try {
      const next = await client.spend(project, days)
      if (mine !== asked.current) return
      setSpend(next)
      setThrown(null)
    } catch (error) {
      if (mine !== asked.current) return
      setSpend(null)
      setThrown(error ?? new Error('unknown'))
    } finally {
      if (mine === asked.current) setBusy(false)
    }
  }, [client, project, days])

  useEffect(() => {
    if (shown) void read()
  }, [shown, read])

  // Numbers of another project or period are not shown under this one's name.
  const current = spend && spend.days === days && spend.project === project ? spend : null
  const total = current?.total
  const inDollars = total ? whole(total) > 0 : false
  const hasCredits = total ? total.credits > 0 : false
  // A share of the dollars, or of the credits where nothing was billed in dollars. None for an agent billed only in the other unit.
  const share = (one: SpendAmount): number | null => {
    const [part, all] = inDollars ? [whole(one), total ? whole(total) : 0] : [one.credits, total?.credits ?? 0]
    return part > 0 && all > 0 ? part / all : null
  }

  return (
    <div className="ahk-card" data-testid="spend-panel">
      <div className="ahk-livehead">
        <div className="ahk-grow">
          <h2>{words.spend.heading}</h2>
          <p className="ahk-note">{words.spend.intro}</p>
        </div>
        <div className="ahk-seg" role="group" aria-label={words.spend.period}>
          {PERIODS.map((one) => (
            <button key={one} type="button" className="ahk-segbtn" aria-pressed={days === one} onClick={() => setDays(one)} data-testid={`spend-days-${one}`}>
              {words.spend.days(one)}
            </button>
          ))}
        </div>
        <Btn onClick={() => void read()} busy={busy} data-testid="spend-reload">
          {words.reload}
        </Btn>
      </div>
      {thrown ? (
        <p className="ahk-notice" data-tone="error" role="alert">
          {failure(thrown, words).message}
        </p>
      ) : null}
      {!current && !thrown ? <p className="ahk-muted">{words.loading}</p> : null}
      {current && total ? (
        <>
          {current.agents.length ? (
            <>
              <dl className="ahk-sums" data-testid="spend-total">
                {inDollars || !hasCredits ? (
                  <div>
                    <dt>{words.spend.dollars}</dt>
                    <dd>{money(total, words)}</dd>
                  </div>
                ) : null}
                {hasCredits ? (
                  <div>
                    <dt>{words.spend.credits}</dt>
                    <dd>{credits(total.credits, words)}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>{words.spend.turns}</dt>
                  <dd>{total.turns.toLocaleString(words.locale)}</dd>
                </div>
              </dl>
              {total.estimated > 0 ? (
                <p className="ahk-note" data-testid="spend-estimated">
                  {words.spend.estimatedNote(dollars(total.estimated, words))}
                </p>
              ) : null}
              {total.unpriced > 0 ? (
                <p className="ahk-note" data-testid="spend-unpriced">
                  {words.spend.unpricedNote(total.unpriced)}
                </p>
              ) : null}
              <div className="ahk-scroll">
                <table className="ahk-table" data-testid="spend-table">
                  <thead>
                    <tr>
                      <th scope="col">{words.list.name}</th>
                      <th scope="col">{words.spend.share}</th>
                      {inDollars || !hasCredits ? <th scope="col" className="ahk-num">{words.spend.dollars}</th> : null}
                      {hasCredits ? <th scope="col" className="ahk-num">{words.spend.credits}</th> : null}
                      <th scope="col" className="ahk-num">{words.spend.turns}</th>
                      <th scope="col" className="ahk-num">{words.spend.perTurn}</th>
                      <th scope="col" className="ahk-num">{words.spend.tokens}</th>
                      <th scope="col">{words.list.lastActive}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {current.agents.map((row) => (
                      <tr key={row.name} data-testid={`spend-row-${row.name || 'unnamed'}`}>
                        <td className="ahk-who">
                          {row.name && known.has(row.name) ? (
                            <button type="button" className="ahk-rowbtn" onClick={() => onOpen(row.name)} data-testid={`spend-open-${row.name}`}>
                              {row.name}
                            </button>
                          ) : (
                            row.name || words.spend.unnamed
                          )}
                          <details className="ahk-parts">
                            <summary>{words.spend.parts}</summary>
                            <Parts title={words.spend.uses} parts={row.uses} label={(name) => words.spend.use[name] ?? (name || words.spend.unknown)} words={words} />
                            <Parts title={words.list.model} parts={row.models} label={(name) => name || words.spend.unknown} words={words} />
                            {row.estimated > 0 ? <p className="ahk-note">{words.spend.recorded(dollars(row.cost, words), dollars(row.estimated, words))}</p> : null}
                          </details>
                        </td>
                        <td className="ahk-nowrap">
                          <Share value={share(row)} words={words} />
                        </td>
                        {inDollars || !hasCredits ? <td className="ahk-num">{money(row, words)}</td> : null}
                        {hasCredits ? <td className="ahk-num">{row.credits > 0 ? credits(row.credits, words) : words.spend.noAmount}</td> : null}
                        <td className="ahk-num">{row.turns.toLocaleString(words.locale)}</td>
                        <td className="ahk-num">{perTurn(row, words)}</td>
                        <td className="ahk-num">{compact(row.tokens, words)}</td>
                        <td className="ahk-nowrap">{when(row.last, words)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="ahk-muted" data-testid="spend-empty">
              {current.problems.length && !current.recorded ? words.spend.unreadable : current.recorded ? (project ? words.spend.emptyInProject : words.spend.empty) : words.spend.never}
            </p>
          )}
          {current.elsewhere.turns > 0 ? (
            <p className="ahk-note" data-testid="spend-elsewhere">
              {words.spend.elsewhere([whole(current.elsewhere) > 0 ? money(current.elsewhere, words) : '', current.elsewhere.credits > 0 ? words.spend.inCredits(credits(current.elsewhere.credits, words)) : ''].filter(Boolean).join(' + ') || words.spend.noAmount)}
            </p>
          ) : null}
          <p className="ahk-note">{words.spend.source}</p>
          {current.problems.length ? (
            <details>
              <summary className="ahk-warn">
                {words.spend.problems} ({current.problems.length})
              </summary>
              <ul className="ahk-mono">
                {current.problems.map((problem) => (
                  <li key={problem.name}>
                    {problem.name}: {problem.reason}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}
    </div>
  )
}

function Share({ value, words }: { value: number | null; words: Words }) {
  if (value === null) return <>{words.spend.noAmount}</>
  return (
    <>
      <span className="ahk-meter" aria-hidden="true">
        <span style={{ width: `${Math.min(100, value * 100)}%` }} />
      </span>
      {percent(value, words)}
    </>
  )
}

/** One answer's average, in the unit the agent was billed in. With both units there is no one average to give. */
function perTurn(row: SpendAmount, words: Words): string {
  const turns = row.turns - row.unpriced
  if (turns <= 0 || (whole(row) > 0 && row.credits > 0)) return words.spend.noAmount
  if (whole(row) > 0) return money({ ...row, cost: row.cost / turns, estimated: row.estimated / turns }, words)
  return row.credits > 0 ? words.spend.inCredits(credits(row.credits / turns, words)) : words.spend.noAmount
}

function Parts({ title, parts, label, words }: { title: string; parts: SpendPart[]; label: (name: string) => string; words: Words }) {
  return (
    <dl className="ahk-partlist">
      <dt>{title}</dt>
      {parts.map((part) => (
        <dd key={part.name}>
          {label(part.name)}: {[whole(part) > 0 ? money(part, words) : '', part.credits > 0 ? words.spend.inCredits(credits(part.credits, words)) : ''].filter(Boolean).join(' + ') || words.spend.noAmount} · {words.spend.times(part.turns)}
        </dd>
      ))}
    </dl>
  )
}
