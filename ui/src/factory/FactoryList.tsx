// Every request in one table, one row each, what matters most first: its title
// and where it came from; its state, whether it is the person's turn, and where
// it is on its path; what is running now and by which role, and why it stopped
// if it did; then each unit's state and pull request, and what it cost.
// Requests that need attention come first, then those waiting for the person's
// approval or permission, then the newest. Read again every five seconds.
//
// The mark for the person's turn, the number of those over the table, the order
// and the number in the nav all go by `waitsForPerson`.

import { Btn } from '@kirocrew/app-sdk/ui'
import { useState } from 'react'
import { REQUEST_STATES, type FactoryStatus, type RequestList, type RequestRow } from '../factoryTypes'
import { Empty, Failure, Loading, Screen } from '../Screen'
import { clock, type Words } from '../words'
import type { FactoryClient } from './api'
import { asksToStart, costNotes, costText, Detail, filled, NotRunning, nowOf, Outward, RequestSteps, requestTone, said, saysMore, StateBadge, UnitSteps, useEvery, useInOrder, useSettings, useStatus, waitsForPerson } from './parts'
import { nameOf, type FactoryWords } from './words'

export interface FactoryListProps {
  client: FactoryClient
  words: FactoryWords
  base: Words
  /** Read while the page is the one on screen. */
  shown: boolean
  onOpen: (id: string) => void
  onCreate: () => void
  /** Open the factory status page. */
  onStatus: () => void
}

/** Needs attention first, then waiting for approval or for the permission to start a role, then the newest first. */
export function order(rows: RequestRow[], status: FactoryStatus | null = null): RequestRow[] {
  const rank = ({ request }: RequestRow) => (request.state === 'needs_attention' ? 0 : waitsForPerson(request, status) ? 1 : 2)
  return [...rows].sort((a, b) => rank(a) - rank(b) || b.request.updated_at - a.request.updated_at)
}

export function FactoryList({ client, words, base, shown, onOpen, onCreate, onStatus }: FactoryListProps) {
  const [list, setList] = useState<RequestList | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  const [filter, setFilter] = useState('')
  const [busy, setBusy] = useState(false)
  const begin = useInOrder()

  const read = async () => {
    const lands = begin()
    setBusy(true)
    try {
      const next = await client.requests()
      if (!lands()) return
      setList({ ...next, requests: (next.requests ?? []).map(filled) })
      setThrown(null)
    } catch (error) {
      if (lands()) setThrown(error ?? new Error('unknown'))
    } finally {
      setBusy(false)
    }
  }
  useEvery(shown, read, [client])
  const status = useStatus(client, shown)
  // For the name of the label that starts a request, said only where there is none yet.
  const settings = useSettings(client, shown && list?.requests.length === 0)

  const rows = list ? order(list.requests, status) : []
  // A state the page does not know is still offered in the filter, by its own name.
  const states = Array.from(new Set([...REQUEST_STATES, ...rows.map((row) => row.request.state)]))
  // Of every request, not of the rows the filter leaves: one that waits must not go unseen.
  const turns = rows.filter(({ request }) => waitsForPerson(request, status)).length
  const shownRows = filter ? rows.filter((row) => row.request.state === filter) : rows

  return (
    <Screen
      data-testid="factory-list"
      title={words.list.heading}
      intro={words.list.intro}
      actions={
        <>
          <label className="ahk-note">
            {words.list.filterState}{' '}
            <select className="ahk-select" value={filter} onChange={(event) => setFilter(event.target.value)} data-testid="factory-filter-state">
              <option value="">{words.list.all}</option>
              {states.map((state) => (
                <option key={state} value={state}>
                  {nameOf(words.requestState, state)}
                </option>
              ))}
            </select>
          </label>
          <Btn onClick={() => void read()} busy={busy} data-testid="factory-list-reload">
            {base.reload}
          </Btn>
          <Btn primary onClick={onCreate} data-testid="factory-list-create">
            {words.list.create}
          </Btn>
        </>
      }
      supplement={
        list ? (
          <p className="ahk-note" data-testid="factory-list-refreshed">
            {words.list.refreshed(clock(list.now, base))} · {words.list.autoRefresh}
          </p>
        ) : null
      }
    >
      <div className="ahk-card">
        <NotRunning status={status} words={words} onStatus={onStatus} />
        {thrown ? <Failure data-testid="factory-list-error">{said(thrown, words, base)}</Failure> : null}
        {!list && !thrown ? <Loading>{base.loading}</Loading> : null}
        {list && rows.length === 0 ? <Empty data-testid="factory-list-empty">{words.list.empty(settings?.labels?.trigger || null)}</Empty> : null}
        {list && rows.length > 0 && shownRows.length === 0 ? <Empty data-testid="factory-list-empty">{words.list.emptyFiltered}</Empty> : null}
        {/* No live region: it is read again every five seconds. */}
        {turns ? (
          <p className="ahk-f-turns" data-testid="factory-turns">
            {words.list.turns(turns)}
          </p>
        ) : null}
        {shownRows.length > 0 ? (
          <div className="ahk-scroll" role="region" aria-label={words.list.heading} tabIndex={0}>
            <table className="ahk-table ahk-f-list" data-testid="factory-table">
              <thead>
                <tr>
                  <th scope="col">{words.list.title}</th>
                  <th scope="col">{words.list.state}</th>
                  <th scope="col">{words.list.nowNext}</th>
                  <th scope="col">{words.list.units}</th>
                  <th scope="col" className="ahk-num">{words.list.cost}</th>
                </tr>
              </thead>
              <tbody>
                {shownRows.map(({ request, cost, current }, index) => {
                  const attention = request.attention
                  const known = attention && Object.hasOwn(words.attention, attention.reason) ? words.attention[attention.reason] : null
                  const asks = asksToStart(request, status)
                  return (
                    // Keyed by place as well as id: the backend never repeats an id, but the example list shows one request at two moments.
                    <tr key={`${request.id}-${index}`} className="ahk-f-row" data-attention={attention ? 'true' : undefined} data-approval={request.state === 'awaiting_approval' || asks ? 'true' : undefined} data-testid={`factory-row-${request.id}`}>
                      <td className="ahk-f-cell-title">
                        <button type="button" className="ahk-rowbtn ahk-f-title" onClick={() => onOpen(request.id)} title={request.title} aria-label={words.list.openTitle(request.title)} data-testid={`factory-open-${request.id}`}>
                          {request.title}
                        </button>
                        <div className="ahk-f-sub">
                          {words.list.source}:{' '}
                          <span data-testid={`factory-source-${request.id}`}>
                            {request.source.kind === 'issue' && request.source.issue_number !== null ? (
                              <Outward href={request.source.url} words={words}>
                                {words.list.issue(request.source.issue_number)}
                              </Outward>
                            ) : (
                              words.list.page
                            )}
                          </span>
                        </div>
                      </td>
                      <td className="ahk-nowrap">
                        <StateBadge name={request.state} table={words.requestState} tone={requestTone(request.state)} testId={`factory-state-${request.id}`} />
                        {waitsForPerson(request, status) ? (
                          <div style={{ marginTop: 6 }}>
                            <span className="ahk-f-turn" data-testid={`factory-turn-${request.id}`}>
                              {words.list.yourTurn}
                            </span>
                          </div>
                        ) : null}
                        <div style={{ marginTop: 6 }}>
                          <RequestSteps request={request} words={words} testId={`factory-steps-${request.id}`} />
                        </div>
                      </td>
                      <td className="ahk-f-cell-now">
                        <div data-testid={`factory-now-${request.id}`}>
                          {nowOf(request, current, words, list?.now ?? '', status)}
                          {asks ? (
                            <div className="ahk-f-ask" data-testid={`factory-ask-${request.id}`}>
                              {words.now.askingHint}
                            </div>
                          ) : null}
                        </div>
                        {attention ? (
                          <div className="ahk-f-why" data-testid={`factory-attention-${request.id}`}>
                            <span className="ahk-warn">{known ? known.what : words.attentionUnknown.what}</span>
                            {!known ? <div className="ahk-mono">{attention.reason}</div> : null}
                            {saysMore(attention) ? (
                              <div className="ahk-note">
                                <Detail text={attention.detail} words={words} base={base} />
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </td>
                      <td data-testid={`factory-units-${request.id}`}>
                        {request.units.length === 0 ? <span className="ahk-f-sub">{request.plan_units.length ? words.list.planned(request.plan_units.length) : words.list.noUnits}</span> : null}
                        {request.units.map((unit) => (
                          <div key={unit.spec.id} className="ahk-f-unit" title={`${unit.spec.id}: ${nameOf(words.unitState, unit.state)}`}>
                            <span className="ahk-mono">{unit.spec.id}</span>
                            <UnitSteps unit={unit} request={request} words={words} />
                            {unit.pr ? (
                              <Outward href={unit.pr.url} words={words} testId={`factory-pr-${request.id}-${unit.spec.id}`}>
                                {words.list.pr(unit.pr.number)}
                              </Outward>
                            ) : null}
                            <span className="ahk-f-sub">{nameOf(words.unitState, unit.state)}</span>
                          </div>
                        ))}
                      </td>
                      <td className="ahk-num ahk-f-cell-cost" data-testid={`factory-cost-${request.id}`}>
                        {costText(cost, base)}
                        {costNotes(request, cost, words).map((note) => (
                          <div key={note} className="ahk-note">
                            {note}
                          </div>
                        ))}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </Screen>
  )
}
