// One QA run whole, what a person needs first at the top: the whole run's
// verdict, what it is doing now (the roles that run and for how long, the
// stages that wait and why), the factory's own sign of life, and why it
// stopped if it did, with the buttons to resume or cancel; then each stage's
// state, start, time, attempt, verdict and one-line summary, the report the
// factory composed, the pull request's text, what it cost, and the history:
// every run, every event, and the results of the buttons pressed here. Read
// again every five seconds. The run is pinned to one commit, and the page says
// which.

import { Btn } from '@kirocrew/app-sdk/ui'
import { useEffect, useRef, useState } from 'react'
import type { Action, Event as FactoryEvent, Outcome, QaDetail as QaDetailAnswer, QaVerdict, Stage } from '../factoryTypes'
import { Empty, Failure, Loading } from '../Screen'
import { dollars, type Words } from '../words'
import type { FactoryClient } from './api'
import type { ApprovalsClient } from './approvals'
import { at, costNotes, costText, Detail, Each, eventTone, IN_FORM, isLive, NotRunning, Outward, qaTone, said, saysMore, short, STAGE_ROLE, StateBadge, useEvery, useInOrder, useStatus, Waiting, whoSaid } from './parts'
import { boardOf, elapsedText, FactoryPulse, filledQa, liveSays, placeTone, QA_BOARD, QaWholeText, secondsOf, shortHead, startedText, targetOf, useQaText, verdictOf, waitSays } from './qaParts'
import { StartApprovals } from './StartApprovals'
import { nameOf, README_BEFORE, type FactoryWords } from './words'

export interface QaDetailProps {
  client: FactoryClient
  /** What allows a role to start; without it the page says where in the dashboard to do that. */
  approvals?: ApprovalsClient | null
  words: FactoryWords
  base: Words
  id: string
  shown: boolean
  onBack: () => void
  /** Open the factory status page. */
  onStatus: () => void
}

export function QaDetail({ client, approvals = null, words, base, id, shown, onBack, onStatus }: QaDetailProps) {
  const [detail, setDetail] = useState<QaDetailAnswer | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  // The button the factory has yet to answer, as the inbox holds it, and what the factory then said of it.
  const [held, setHeld] = useState<{ action: Action; outcome?: Outcome | null } | null>(null)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState<'resume' | 'cancel' | null>(null)
  const [pressFailed, setPressFailed] = useState<unknown>(null)
  /** The last button pressed here. */
  const pressed = useRef<Action['kind'] | null>(null)
  // The pull request's text is read once its heading is opened.
  const [prOpened, setPrOpened] = useState(false)
  const begin = useInOrder()

  const read = async () => {
    const lands = begin()
    try {
      // Both together: a button pressed before this page was opened must not be offered again for a moment.
      const [answer, list] = await Promise.all([client.qaDetail(id), client.actions().catch(() => null)])
      if (!lands() || answer.run.id !== id) return
      const next = filledQa(answer)
      next.outcomes ??= []
      next.stages ??= []
      const pending = list?.pending.find((one) => one.qa_run_id === id)
      if (pending) {
        setHeld((now) => (!now || (now.outcome !== undefined && now.action.id !== pending.id) ? { action: pending } : now))
      }
      // It reached the factory after all: only the answer to the press was lost. An action of another kind is somebody else's press.
      if (list?.pending.some((one) => one.qa_run_id === id && one.kind === pressed.current)) setPressFailed(null)
      setDetail(next)
      setThrown(null)
    } catch (error) {
      if (!lands()) return
      setThrown(error ?? new Error('unknown'))
    }
  }
  useEvery(shown, read, [client, id])
  const status = useStatus(client, shown)
  const report = useQaText(client, id, 'report', shown && !!detail?.has_report)
  const prText = useQaText(client, id, 'pr', shown && prOpened)

  // The question takes the focus; "keep it" gives it back to the button that asked.
  const question = useRef<HTMLDivElement>(null)
  const asker = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (asking) question.current?.focus()
    else asker.current?.focus()
  }, [asking])

  const press = async (kind: 'resume' | 'cancel', send: () => Promise<{ action: Action }>) => {
    setBusy(kind)
    pressed.current = kind === 'resume' ? 'qa_resume' : 'qa_cancel'
    setPressFailed(null)
    setAsking(false)
    try {
      setHeld({ action: (await send()).action })
    } catch (error) {
      setPressFailed(error ?? new Error('unknown'))
    } finally {
      setBusy(null)
    }
  }

  // Read first: the buttons come back with the state the action left, not with the one before it.
  const settled = async (outcome: Outcome | null) => {
    await read()
    setHeld((now) => now && { ...now, outcome })
  }

  if (thrown && !detail) {
    return (
      <div className="ahk-card" data-testid="factory-qa-detail">
        <div className="ahk-f-head">
          <Btn onClick={onBack} data-testid="factory-qa-detail-back">
            {words.qa.back}
          </Btn>
        </div>
        <Failure data-testid="factory-qa-detail-error">{said(thrown, words, base)}</Failure>
      </div>
    )
  }
  if (!detail) {
    return (
      <div className="ahk-card" data-testid="factory-qa-detail">
        <Loading>{words.detail.loading}</Loading>
      </div>
    )
  }

  const { run, cost, stages, outcomes } = detail
  const { source, attention } = run
  const known = attention && Object.hasOwn(words.attention, attention.reason) ? words.attention[attention.reason] : words.attentionUnknown
  const over = run.state === 'reported' || run.state === 'cancelled'
  // Buttons are offered while no press waits for its answer.
  const free = !held || held.outcome !== undefined
  // From the press on, unless the factory refuses it: once it is taken, or its result is not found, the page may still show the run as it was.
  const cancelling = busy === 'cancel' || (held?.action.kind === 'qa_cancel' && held.outcome?.ok !== false)
  const verdict = verdictOf(run, words)
  const target = targetOf(run, words)
  const ofPull = source.pr_number !== null
  // A backend from before an update does not say the whole path: then the one inside the app's data stands.
  const folder = detail.folder_path || run.folder
  const nowSeconds = secondsOf(detail.now)
  const seconds = (started: number, ended: number | null) => (ended ?? nowSeconds) - started
  // How long the run has been in its state; a stop is counted from the stop.
  const since = run.state === 'needs_attention' ? (attention?.since ?? run.state_since) : run.state_since
  const inState = typeof since === 'number' && Number.isFinite(nowSeconds) ? words.detail.inState(nameOf(words.qaState, run.state), words.time.duration(Math.max(0, nowSeconds - since))) : ''
  /** The verdict a stage's report gave, by stage; a stage a newer backend added is shown after the five. */
  const verdictsBy = new Map<string, QaVerdict>(run.verdicts.map((one) => [one.stage, one]))
  const board: readonly string[] = [...QA_BOARD, ...run.verdicts.map((one) => one.stage).filter((stage) => !(QA_BOARD as readonly string[]).includes(stage))]
  /** The last run of a stage, for its role and its state while there is no verdict yet. */
  const lastRun = (stage: string) => run.runs.filter((one) => one.stage === stage).at(-1)
  /** Where each of the five stands (section 17.15), by stage. */
  const places = new Map(boardOf(run, detail.board, stages).map((place) => [place.stage as string, place]))
  const live = run.runs.filter(isLive)
  const waiting = [...places.values()].filter((place) => place.state === 'waiting')

  return (
    <div className="ahk-f-stack" data-testid="factory-qa-detail">
      <div className="ahk-card">
        {/* The waiting box says the same of the press it waits for, so the line gives way to it. */}
        {free ? <NotRunning status={status} words={words} onStatus={onStatus} /> : null}
        <div className="ahk-f-head ahk-f-headline">
          <Btn onClick={onBack} data-testid="factory-qa-detail-back">
            {words.qa.back}
          </Btn>
          <div className="ahk-grow">
            <h2 className="ahk-f-title" title={run.title} data-testid="factory-qa-detail-title">
              {run.title}
            </h2>
            <p className="ahk-f-sub" data-testid="factory-qa-detail-source">
              {nameOf(words.qaSource, source.kind)} · <span data-testid="factory-qa-detail-target">{target}</span>
              {source.url ? (
                <>
                  {' · '}
                  <Outward href={source.url} words={words} testId="factory-qa-detail-link">
                    {words.qa.openTarget}
                  </Outward>
                </>
              ) : null}{' '}
              · {source.repo} · <span className="ahk-mono">{run.id}</span>
            </p>
          </div>
          <StateBadge name={run.state} table={words.qaState} tone={qaTone(run.state)} testId="factory-qa-detail-state" />
        </div>
        <p className="ahk-f-sub ahk-f-lead">{words.qa.verdictHeading}</p>
        <p className="ahk-f-big" data-tone={verdict.tone === 'muted' ? undefined : verdict.tone} data-verdict={run.verdict ?? undefined} data-testid="factory-qa-detail-verdict">
          {verdict.text}
        </p>
        {over ? null : (
          <div className="ahk-f-now" data-testid="factory-qa-detail-now">
            <h3>{words.list.now}</h3>
            {run.state === 'needs_attention' ? <p className="ahk-muted">{words.now.stopped}</p> : null}
            {run.state === 'received' ? <p className="ahk-muted">{words.now.received}</p> : null}
            {live.length ? (
              <>
                <p className="ahk-f-sub">{words.qa.nowRunning}</p>
                <ul data-testid="factory-qa-detail-now-running">
                  {live.map((one) => (
                    <li key={one.id} data-testid={`factory-qa-detail-now-run-${one.stage}`}>
                      {liveSays(one, words, nowSeconds, status)}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {waiting.length ? (
              <>
                <p className="ahk-f-sub">{words.qa.nowWaiting}</p>
                <ul data-testid="factory-qa-detail-now-waiting">
                  {waiting.map((place) => {
                    const why = waitSays(place, words)
                    const waited = elapsedText(place, nowSeconds, words)
                    return (
                      <li key={place.stage} data-reason={place.waiting ?? undefined} data-testid={`factory-qa-detail-now-wait-${place.stage}`}>
                        <strong>{nameOf(words.stage, place.stage)}</strong>: {why.what}
                        {why.unknown ? <span className="ahk-mono"> {place.waiting}</span> : null}
                        {waited ? <span className="ahk-f-sub"> ({waited})</span> : null}
                      </li>
                    )
                  })}
                </ul>
              </>
            ) : null}
            {!live.length && !waiting.length && run.state !== 'needs_attention' && run.state !== 'received' ? (
              <p className="ahk-muted" data-testid="factory-qa-detail-now-nothing">
                {words.qa.nowNothing}
              </p>
            ) : null}
          </div>
        )}
        <div className="ahk-f-nowline">
          {inState ? (
            <p className="ahk-muted" data-testid="factory-qa-detail-since">
              {inState}
            </p>
          ) : null}
          <FactoryPulse status={status} now={detail.now} words={words} base={base} testId="factory-qa-detail-pulse" banner={free} />
        </div>
        <p className="ahk-note" data-testid="factory-qa-detail-pinned">
          {ofPull ? words.qa.pinned(shortHead(run.head)) : words.qa.checked(shortHead(run.head))} <span className="ahk-mono" title={run.head}>{run.head}</span>
        </p>
        {run.recipe === false ? (
          <p className="ahk-notice" role="note" data-testid="factory-qa-detail-no-recipe">
            {words.qa.noRecipe}
          </p>
        ) : null}
        <StartApprovals approvals={approvals} request={run} status={status} words={words} base={base} shown={shown} cancelling={cancelling} />

        {attention ? (
          <div className="ahk-f-attention" role="alert" data-testid="factory-qa-detail-attention" data-reason={attention.reason}>
            <h3>
              {words.detail.attentionHeading}: {known.what}
            </h3>
            {known === words.attentionUnknown ? <p className="ahk-mono">{attention.reason}</p> : null}
            <p className="ahk-f-sub">
              {words.detail.attentionSince(at(attention.since, base))} · {words.detail.attentionResumeTo(nameOf(words.qaState, attention.resume_to))}
            </p>
            {/* A QA run's own advice where there is one: the shared sentence names the request, or one of the requests' settings. */}
            <p data-testid="factory-qa-detail-before">
              <strong>{words.detail.attentionBefore}:</strong> {known.beforeQa ?? ((source.kind === 'page' && known.beforeFromPage) || known.before)}
            </p>
            {known.readme ? (
              <p>
                <Outward href={README_BEFORE} words={words} testId="factory-qa-detail-readme">
                  {known.readme}
                </Outward>
              </p>
            ) : null}
            {free ? (
              <div className="ahk-foot">
                {/* A stop for cost goes on by itself once the ceiling is raised (`_go_on_for_cost` in backend/factory/resident.py): the button is offered, not urged. */}
                {attention.actions.includes('resume') ? (
                  <Btn primary={attention.reason !== 'cost_ceiling'} busy={busy === 'resume'} onClick={() => void press('resume', () => client.qaResume(id))} data-testid="factory-qa-detail-resume">
                    {busy === 'resume' ? words.detail.working : words.qa.resume}
                  </Btn>
                ) : null}
                {attention.actions.includes('cancel') ? cancelButton() : null}
              </div>
            ) : null}
            {/* After the buttons: it can be long, and would push them out of the first screen. */}
            {saysMore(attention) ? (
              <p data-testid="factory-qa-detail-why">
                <strong>{words.detail.attentionDetail}:</strong> <Detail text={attention.detail} words={words} base={base} />
              </p>
            ) : null}
          </div>
        ) : null}

        {!attention && !over && free ? <div className="ahk-foot">{cancelButton()}</div> : null}

        {asking ? (
          <div ref={question} tabIndex={-1} className="ahk-notice" data-tone="error" role="alertdialog" aria-label={words.qa.cancel} data-testid="factory-qa-detail-cancel-ask">
            <p>{words.qa.cancelConfirm(source.kind)}</p>
            <div className="ahk-foot">
              <Btn danger busy={busy === 'cancel'} onClick={() => void press('cancel', () => client.qaCancel(id))} data-testid="factory-qa-detail-cancel-yes">
                {words.detail.cancelYes}
              </Btn>
              <Btn onClick={() => setAsking(false)} data-testid="factory-qa-detail-cancel-no">
                {words.detail.cancelNo}
              </Btn>
            </div>
          </div>
        ) : null}
        {pressFailed ? <Failure data-testid="factory-qa-detail-press-error">{said(pressFailed, words, base)}</Failure> : null}
        {held ? <Waiting key={held.action.id} client={client} action={held.action} words={words} base={base} shown={shown} onStatus={onStatus} onSettled={(outcome) => void settled(outcome)} /> : null}
        {thrown ? <Failure data-testid="factory-qa-detail-error">{said(thrown, words, base)}</Failure> : null}
      </div>

      <div className="ahk-card">
        <h2>{words.qa.stagesHeading}</h2>
        <div className="ahk-scroll" role="region" aria-label={words.qa.stagesHeading} tabIndex={0}>
          <table className="ahk-table ahk-f-qa-stages" data-testid="factory-qa-detail-stages">
            <thead>
              <tr>
                <th scope="col">{words.qa.colStage}</th>
                <th scope="col">{words.qa.colRole}</th>
                <th scope="col">{words.qa.colState}</th>
                <th scope="col">{words.qa.colStarted}</th>
                <th scope="col">{words.qa.colElapsed}</th>
                <th scope="col">{words.qa.colAttempt}</th>
                <th scope="col">{words.qa.colVerdict}</th>
                <th scope="col">{words.qa.colSummary}</th>
              </tr>
            </thead>
            <tbody>
              {board.map((stage) => {
                const last = lastRun(stage)
                const role = last?.role ?? (Object.hasOwn(STAGE_ROLE, stage) ? STAGE_ROLE[stage as Stage] : '')
                const place = places.get(stage)
                // The verdict on record is of a run that finished; a stage done again has none to show beside its redo.
                const said = place === undefined || place.state === 'finished' ? verdictsBy.get(stage) : undefined
                const why = place?.state === 'waiting' ? waitSays(place, words) : null
                const elapsed = place ? elapsedText(place, nowSeconds, words) : null
                return (
                  <tr key={stage} data-state={place?.state} data-testid={`factory-qa-stage-${stage}`}>
                    <td className="ahk-nowrap" data-label={words.qa.colStage}>
                      {nameOf(words.stage, stage)}
                    </td>
                    <td className="ahk-mono ahk-f-cell-name" data-label={words.qa.colRole}>
                      {role || words.now.nothing}
                    </td>
                    <td className="ahk-f-cell-now" data-label={words.qa.colState}>
                      {place ? (
                        <>
                          <StateBadge name={place.state} table={words.qaStageState} tone={placeTone(place.state)} testId={`factory-qa-stage-state-${stage}`} />
                          {/* How the last run ended, where the state's one word does not say it: timed out, lost, not allowed to start. */}
                          {place.state === 'failed' && place.status && place.status !== 'failed' ? <div className="ahk-f-sub">{nameOf(words.runStatus, place.status)}</div> : null}
                          {why ? (
                            <div className="ahk-f-why" data-reason={place.waiting ?? undefined} data-testid={`factory-qa-stage-why-${stage}`}>
                              {why.what}
                              {why.unknown ? <div className="ahk-mono">{place.waiting}</div> : null}
                            </div>
                          ) : null}
                        </>
                      ) : (
                        <span className="ahk-f-sub">{words.now.nothing}</span>
                      )}
                    </td>
                    <td className="ahk-nowrap" data-label={words.qa.colStarted} data-testid={`factory-qa-stage-started-${stage}`}>
                      {(place && startedText(place, base)) ?? words.now.nothing}
                    </td>
                    <td className="ahk-nowrap" data-label={words.qa.colElapsed} data-testid={`factory-qa-stage-elapsed-${stage}`}>
                      {elapsed ?? words.now.nothing}
                    </td>
                    <td className="ahk-nowrap" data-label={words.qa.colAttempt} data-testid={`factory-qa-stage-attempt-${stage}`}>
                      {place && place.attempt > 0 ? words.detail.runAttempt(place.attempt) : words.now.nothing}
                    </td>
                    <td className="ahk-nowrap" data-label={words.qa.colVerdict}>
                      {said ? (
                        <span className="ahk-f-state" data-tone={said.verdict === 'READY' ? 'ok' : 'warn'} data-verdict={said.verdict} data-testid={`factory-qa-stage-verdict-${stage}`}>
                          {nameOf(words.qaVerdict, said.verdict)}
                        </span>
                      ) : (
                        <span className="ahk-f-sub" data-testid={`factory-qa-stage-verdict-${stage}`}>
                          {words.qa.noSummary}
                        </span>
                      )}
                    </td>
                    <td className="ahk-f-cell-summary" data-label={words.qa.colSummary} data-testid={`factory-qa-stage-summary-${stage}`}>
                      {said?.summary ? <bdi dir="ltr">{said.summary}</bdi> : <span className="ahk-f-sub">{words.qa.noSummary}</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="ahk-card">
        <h2>{words.qa.reportHeading}</h2>
        {/* Where the report stands with GitHub, for a run that writes there: on its way, or given up and here alone. Sent, or nothing to send: no line. */}
        {source.kind !== 'page' && detail.report === 'sending' ? (
          <p className="ahk-note" data-testid="factory-qa-detail-report-sending">
            {words.qa.reportSending}
          </p>
        ) : null}
        {source.kind !== 'page' && detail.report === 'failed' ? (
          <p className="ahk-notice" data-tone="warn" role="note" data-testid="factory-qa-detail-report-failed">
            {words.qa.reportFailed(detail.report_error)}
          </p>
        ) : null}
        {detail.has_report ? (
          <QaWholeText of="report" read={report} words={words} base={base} />
        ) : (
          <Empty small data-testid="factory-qa-text-report">
            {words.qa.noReport}
          </Empty>
        )}
        {ofPull || source.tag ? (
          <details className="ahk-f-whole" onToggle={({ currentTarget: { open } }) => setPrOpened(open)} data-testid="factory-qa-detail-whole-pr">
            <summary>
              {ofPull ? words.qa.prHeading : words.qa.tagHeading}
              {prText.hidden ? <span className="ahk-warn"> {words.hidden.count(prText.hidden)}</span> : null}
            </summary>
            {prOpened ? <QaWholeText of="pr" read={prText} words={words} base={base} /> : null}
          </details>
        ) : null}
        <p className="ahk-note" data-testid="factory-qa-detail-writes">
          {words.qa.writesNote}
          {source.kind === 'page' ? ` ${words.qa.pageWritesNothing}` : ''}
        </p>
      </div>

      <div className="ahk-f-two">
        <div className="ahk-card">
          <h2>{words.cost.heading}</h2>
          <p className="ahk-f-big" data-testid="factory-qa-detail-cost">
            {costText(cost, base)}
          </p>
          <p className="ahk-note">{[words.cost.turns(cost.turns), words.cost.runs(cost.runs_counted)].join(' · ')}</p>
          {costNotes(run, cost, words).map((note) => (
            <p key={note} className="ahk-note" data-testid="factory-qa-detail-cost-note">
              {note}
            </p>
          ))}
          {cost.estimated > 0 ? <p className="ahk-note">{base.spend.estimatedNote(dollars(cost.estimated, base))}</p> : null}
          <p className="ahk-note" data-testid="factory-qa-detail-ceiling">
            {words.qa.ceilingSetting} {words.cost.ceilingNote}
          </p>
        </div>
        <div className="ahk-card">
          <h2>{words.qa.colTarget}</h2>
          <dl className="ahk-f-facts" data-testid="factory-qa-detail-facts">
            <dt>{words.qa.colTarget}</dt>
            <dd>
              {target}
              {ofPull && run.title !== target ? ` · ${run.title}` : ''}
            </dd>
            <dt>{words.qa.colHead}</dt>
            <dd className="ahk-mono">{run.head}</dd>
            <dt>{words.qa.base}</dt>
            <dd className="ahk-mono">{run.base ? <span title={run.base}>{short(run.base)}</span> : words.now.nothing}</dd>
            <dt>{words.qa.startedBy}</dt>
            <dd>{source.kind === 'page' ? words.detail.who.page : source.kind === 'tag' ? words.detail.who.github : <bdi dir="ltr">{source.created_by}</bdi>}</dd>
            <dt>{words.qa.createdAt}</dt>
            <dd>{at(run.created_at, base)}</dd>
          </dl>
        </div>
      </div>

      <div className="ahk-card">
        {/* `open` is only where it starts: it never changes, so a read leaves what the person closed closed. */}
        <details open className="ahk-f-history" data-testid="factory-qa-detail-history">
          <summary>{words.detail.history}</summary>
          <h2>{words.detail.runs}</h2>
          <p className="ahk-note" data-testid="factory-qa-detail-runs-folder">
            {words.detail.folder}: <span className="ahk-mono">{folder}</span>
          </p>
          {run.runs.length ? (
            <div className="ahk-scroll" role="region" aria-label={words.detail.runs} tabIndex={0}>
              <table className="ahk-table" data-testid="factory-qa-detail-runs">
                <thead>
                  <tr>
                    <th scope="col">{words.detail.runStage}</th>
                    <th scope="col">{words.detail.runRole}</th>
                    <th scope="col">{words.detail.runModel}</th>
                    <th scope="col">{words.detail.runEffort}</th>
                    <th scope="col">{words.detail.runStatus}</th>
                    <th scope="col">{words.detail.runStarted}</th>
                    <th scope="col" className="ahk-num">{words.detail.runTook}</th>
                    <th scope="col">{words.detail.runOutputs}</th>
                    <th scope="col">{words.detail.runNote}</th>
                  </tr>
                </thead>
                <tbody>
                  {run.runs.map((one) => (
                    <tr key={one.id} data-testid={`factory-qa-run-${one.id}`}>
                      <td className="ahk-nowrap">
                        {nameOf(words.stage, one.stage)}
                        {one.attempt > 1 ? <span className="ahk-note"> ({words.detail.runAttempt(one.attempt)})</span> : null}
                      </td>
                      <td className="ahk-mono ahk-f-cell-name">{one.role}</td>
                      <td className="ahk-mono ahk-f-cell-name">{one.model}</td>
                      <td className="ahk-mono ahk-f-cell-name">{one.effort || words.now.nothing}</td>
                      <td className="ahk-nowrap">
                        <StateBadge name={one.status} table={words.runStatus} tone={isLive(one) ? 'aim' : one.status === 'finished' ? 'ok' : (['failed', 'timed_out', 'blocked_on_approval', 'lost'] as string[]).includes(one.status) ? 'warn' : 'unknown'} />
                      </td>
                      <td className="ahk-nowrap">{at(one.started_at, base)}</td>
                      <td className="ahk-num">{one.ended_at === null && isLive(one) ? one.status === 'starting' ? words.time.notYet : words.time.soFar(words.time.duration(Math.max(0, seconds(one.started_at, null)))) : words.time.duration(Math.max(0, seconds(one.started_at, one.ended_at)))}</td>
                      <td className="ahk-mono ahk-f-cell-files">
                        <Each texts={one.outputs ?? []} by=", " />
                      </td>
                      <td className="ahk-f-cell-text">{one.note && one.note !== IN_FORM ? <Detail text={one.note} words={words} /> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty small data-testid="factory-qa-detail-runs">
              {words.detail.runsNone}
            </Empty>
          )}

          <div className="ahk-f-two">
            <div>
              <h2>{words.detail.events}</h2>
              {run.events.length ? (
                <ol className="ahk-f-timeline" data-testid="factory-qa-detail-events">
                  {[...run.events].reverse().map((event: FactoryEvent, index) => (
                    <li key={`${event.at}-${event.kind}-${index}`} data-tone={eventTone(event.kind)}>
                      <span className="ahk-f-sub">{at(event.at, base)}</span> · <strong>{event.kind === 'created' ? words.qa.eventCreated : nameOf(words.eventKind, event.kind)}</strong> · {whoSaid(event.who, words)}
                    </li>
                  ))}
                </ol>
              ) : (
                <Empty small data-testid="factory-qa-detail-events">
                  {words.detail.eventsNone}
                </Empty>
              )}
            </div>
            <div>
              <h2>{words.detail.outcomes}</h2>
              {outcomes.length ? (
                <ul className="ahk-f-timeline" data-testid="factory-qa-detail-outcomes">
                  {outcomes.map((one) => (
                    <li key={one.action_id} data-tone={one.ok ? 'ok' : 'warn'}>
                      <span className="ahk-f-sub">{at(one.at, base)}</span> · {nameOf(words.outcomes, one.code)} <span className="ahk-mono">{one.action_id}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty small data-testid="factory-qa-detail-outcomes">
                  {words.detail.outcomesNone}
                </Empty>
              )}
            </div>
          </div>
        </details>
      </div>
    </div>
  )

  /** The same button in two places: plain, so React keeps it as one element and never remounts it. */
  function cancelButton() {
    return (
      <Btn
        onClick={(event) => {
          asker.current = event.currentTarget
          setAsking(true)
        }}
        disabled={asking}
        data-testid="factory-qa-detail-cancel"
      >
        {words.qa.cancel}
      </Btn>
    )
  }
}
