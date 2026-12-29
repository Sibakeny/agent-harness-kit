// Every QA run in one table, one row each: the target and what started it,
// the five stages as marks that say where each stands and why a due one waits,
// when the run last moved, the head it is pinned to, its state and why it
// stopped if it did, the whole run's verdict, what it cost, and when it was
// last written. The order is the backend's: the runs that need a person first,
// then the newest. A row opens the run.

import type { QaList as QaListAnswer } from '../factoryTypes'
import { Empty } from '../Screen'
import type { Words } from '../words'
import { at, costText, Detail, Outward, qaTone, saysMore, StateBadge } from './parts'
import { boardOf, LastMove, QaMarks, shortHead, targetOf, verdictOf } from './qaParts'
import { nameOf, type FactoryWords } from './words'

export interface QaListProps {
  list: QaListAnswer
  words: FactoryWords
  base: Words
  /** The label that asks for QA on a pull request, for the empty list; null while it is not known. */
  qaLabel: string | null
  onOpen: (id: string) => void
}

export function QaList({ list, words, base, qaLabel, onOpen }: QaListProps) {
  const rows = list.runs
  if (rows.length === 0) {
    return (
      <Empty data-testid="factory-qa-empty">
        <p>{words.qa.empty}</p>
        <p>{words.qa.emptyNext(qaLabel)}</p>
      </Empty>
    )
  }
  return (
    <div className="ahk-scroll" role="region" aria-label={words.qa.listHeading} tabIndex={0}>
      <table className="ahk-table ahk-f-list ahk-f-qa-list" data-testid="factory-qa-table">
        <thead>
          <tr>
            <th scope="col">{words.qa.colTarget}</th>
            <th scope="col">{words.qa.colHead}</th>
            <th scope="col">{words.qa.colState}</th>
            <th scope="col">{words.qa.colVerdict}</th>
            <th scope="col" className="ahk-num">{words.qa.colCost}</th>
            <th scope="col">{words.qa.colWhen}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const { run, cost } = row
            const attention = run.attention
            const known = attention && Object.hasOwn(words.attention, attention.reason) ? words.attention[attention.reason] : null
            const verdict = verdictOf(run, words)
            const target = targetOf(run, words)
            // The title says more than the target for a pull request; for a tag or a page target it is the same name again.
            const titled = run.title && run.title !== target && run.title !== run.source.tag && run.title !== run.source.ref
            return (
              // Keyed by place as well as id: the backend never repeats an id, but an example list may show one run twice.
              <tr key={`${run.id}-${index}`} className="ahk-f-row" data-attention={attention ? 'true' : undefined} data-testid={`factory-qa-row-${run.id}`}>
                <td className="ahk-f-cell-title">
                  <button type="button" className="ahk-rowbtn ahk-f-title" onClick={() => onOpen(run.id)} title={run.title} aria-label={words.qa.openTitle(titled ? `${target} ${run.title}` : target)} data-testid={`factory-qa-open-${run.id}`}>
                    <span data-testid={`factory-qa-target-${run.id}`}>{target}</span>
                    {titled ? <span className="ahk-f-sub ahk-f-qa-title"> {run.title}</span> : null}
                  </button>
                  <div className="ahk-f-sub">
                    {words.list.source}: <span data-testid={`factory-qa-source-${run.id}`}>{nameOf(words.qaSource, run.source.kind)}</span>
                    {run.source.url ? (
                      <>
                        {' · '}
                        <Outward href={run.source.url} words={words} testId={`factory-qa-link-${run.id}`}>
                          {words.qa.openTarget}
                        </Outward>
                      </>
                    ) : null}
                  </div>
                  <QaMarks run={run} board={boardOf(run, row.board, row.stages)} now={list.now} words={words} testId={`factory-qa-marks-${run.id}`} />
                  <LastMove run={run} now={list.now} words={words} base={base} testId={`factory-qa-moved-${run.id}`} />
                </td>
                <td className="ahk-mono ahk-nowrap" title={run.head} data-testid={`factory-qa-head-${run.id}`}>
                  {shortHead(run.head)}
                </td>
                <td className="ahk-f-cell-now">
                  <StateBadge name={run.state} table={words.qaState} tone={qaTone(run.state)} testId={`factory-qa-state-${run.id}`} />
                  {attention ? (
                    <div className="ahk-f-why" data-testid={`factory-qa-attention-${run.id}`}>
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
                <td className="ahk-nowrap">
                  <span className="ahk-f-state" data-tone={verdict.tone} data-verdict={run.verdict ?? undefined} data-testid={`factory-qa-verdict-${run.id}`}>
                    {verdict.text}
                  </span>
                </td>
                <td className="ahk-num ahk-f-cell-cost" data-testid={`factory-qa-cost-${run.id}`}>
                  {costText(cost, base)}
                </td>
                <td className="ahk-nowrap ahk-f-sub" data-testid={`factory-qa-when-${run.id}`}>
                  {at(run.updated_at, base)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
