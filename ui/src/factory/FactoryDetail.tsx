// One request whole, what a person needs first at the top: where it is on its
// path and what they are to decide (why it stopped and what to do next, or the
// whole plan and its approval button), then each unit's pull request and state,
// the plan, what it cost and what was approved, and the history: every run, every
// event, and the results of the buttons pressed here. Read again every five seconds.

import { Btn } from '@kirocrew/app-sdk/ui'
import { Fragment, useEffect, useRef, useState } from 'react'
import type { Action, Event as FactoryEvent, Outcome, Request, RequestDetail, Stage, TextOf, Unit, UnitSpec } from '../factoryTypes'
import { Empty, Failure, Loading } from '../Screen'
import { dollars, type Words } from '../words'
import type { FactoryClient } from './api'
import type { ApprovalsClient } from './approvals'
import { marked } from './marked'
import { at, costNotes, costText, Detail, Each, filled, isLive, NotRunning, nowOf, Outward, RequestSteps, requestTone, said, saysMore, short, startNoteId, StartPermissionNote, StateBadge, UnitSteps, unitTone, useEvery, useInOrder, useSettings, useStatus, Waiting } from './parts'
import { useText, WholeText, type TextRead } from './FactoryText'
import { StartApprovals } from './StartApprovals'
import { nameOf, README_BEFORE, type FactoryWords } from './words'

export interface FactoryDetailProps {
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

/** What the factory notes of every run that went well: the badge beside it says so already. */
const IN_FORM = 'ended with its outputs in form'

/** Failed reads in a row after which the plan on screen is too old to approve. */
const UNREAD = 2

/** The events that are a stop or a failure are drawn in the danger colour; the ones that finish something, in the ok colour. */
function eventTone(kind: string): 'warn' | 'ok' | undefined {
  if (/not_ready|failed|timed_out|blocked|cancelled|cost_ceiling|not_possible|unavailable|pr_closed|ci_red|input_changed/.test(kind)) return 'warn'
  if (/ready|passed|merged|approved|done|green|resumed/.test(kind)) return 'ok'
  return undefined
}

/** The plan's units as the person approved them, or as they were planned before approval. */
const specsOf = ({ units, plan_units }: Request): UnitSpec[] => (units?.length ? units.map((unit) => unit.spec) : (plan_units ?? []))

/** Which stages left the findings that a stop of this name tells the person to read. */
const FINDINGS: Record<string, readonly Stage[]> = {
  review_not_ready_twice: ['review'],
  plan_not_ready_twice: ['plan_check_product', 'plan_check_architecture'],
  verify_failed_repeatedly: ['verify', 'security'],
}

/** The files with the reason of a stop, from the last run of each stage that wrote some. */
function findingsOf({ attention, runs }: Request): string[] {
  const stages = attention && Object.hasOwn(FINDINGS, attention.reason) ? FINDINGS[attention.reason] : []
  return stages.flatMap((stage) => runs.filter((run) => run.stage === stage && run.unit_id === attention!.unit_id && run.outputs?.length).at(-1)?.outputs ?? [])
}

/** A path as a shell takes it: in quotes when it has a blank or another letter that means something there. */
const pasted = (path: string) => (/^[\w@%+=:,./-]+$/.test(path) ? path : `'${path.replaceAll("'", "'\\''")}'`)

/** Who did a thing, in words: `person:<login>`, `person:page`, `factory`, `role:<name>`, `github` or `clock`. */
function whoSaid(who: string, words: FactoryWords): string {
  if (who === 'person:page') return words.detail.who.page
  if (who.startsWith('person:')) return words.detail.who.person(who.slice('person:'.length))
  if (who.startsWith('role:')) return words.detail.who.role(who.slice('role:'.length))
  if (who === 'factory' || who === 'github' || who === 'clock') return words.detail.who[who]
  return who
}

export function FactoryDetail({ client, approvals = null, words, base, id, shown, onBack, onStatus }: FactoryDetailProps) {
  /** The answer as it may be shown, with how many marks the table of the plan has (`marked.ts`). */
  const [detail, setDetail] = useState<(RequestDetail & { hidden: number }) | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  const [failures, setFailures] = useState(0)
  // The button the factory has yet to answer, as the inbox holds it, and what the factory then said of it.
  const [held, setHeld] = useState<{ action: Action; outcome?: Outcome | null } | null>(null)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState<'approve' | 'resume' | 'cancel' | null>(null)
  const [pressFailed, setPressFailed] = useState<unknown>(null)
  /** The last button pressed here. */
  const pressed = useRef<Action['kind'] | null>(null)
  // The plan last shown for approval, to say so when a read brings another.
  const planShown = useRef<string | null>(null)
  const [planChanged, setPlanChanged] = useState(false)
  const begin = useInOrder()

  const read = async () => {
    const lands = begin()
    try {
      // Both together: a button pressed before this page was opened must not be offered again for a moment.
      const [answer, list] = await Promise.all([client.detail(id), client.actions().catch(() => null)])
      if (!lands() || answer.request.id !== id) return
      const next = { ...filled(answer), hidden: marked(specsOf(answer.request)).hidden }
      next.outcomes ??= []
      const { state, plan_hash } = next.request
      if (state === 'awaiting_approval') {
        if (planShown.current && planShown.current !== plan_hash) setPlanChanged(true)
        planShown.current = plan_hash
      }
      const pending = list?.pending.find((one) => one.request_id === id)
      if (pending) {
        setHeld((now) => (!now || (now.outcome !== undefined && now.action.id !== pending.id) ? { action: pending } : now))
      }
      // It reached the factory after all: only the answer to the press was lost. An action of another kind is somebody else's press.
      if (list?.pending.some((one) => one.request_id === id && one.kind === pressed.current)) setPressFailed(null)
      setDetail(next)
      setThrown(null)
      setFailures(0)
    } catch (error) {
      if (!lands()) return
      setThrown(error ?? new Error('unknown'))
      setFailures((count) => count + 1)
    }
  }
  useEvery(shown, read, [client, id])

  const awaiting = detail?.request.state === 'awaiting_approval'
  // For the ceiling in the approve box, and the label in the line on a changed issue.
  const settings = useSettings(client, shown && (awaiting || !!detail?.request.edited_after_approval))
  const status = useStatus(client, shown)

  // The whole texts, by the hashes the request holds. The plan is read at once while it waits for approval; else each when it is opened.
  const [opened, setOpened] = useState<Record<TextOf, boolean>>({ plan: false, input: false })
  const planText = useText(client, id, 'plan', detail?.request.plan_hash ?? null, shown && (awaiting || opened.plan))
  const inputText = useText(client, id, 'input', (detail?.request.frozen ?? detail?.request.input)?.hash ?? null, shown && (awaiting || opened.input))
  const approveBox = useRef<HTMLDivElement>(null)

  // The question takes the focus; "keep it" gives it back to the button that asked.
  const question = useRef<HTMLDivElement>(null)
  const asker = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (asking) question.current?.focus()
    else asker.current?.focus()
  }, [asking])

  const press = async (kind: 'approve' | 'resume' | 'cancel', send: () => Promise<{ action: Action }>) => {
    setBusy(kind)
    pressed.current = kind
    setPressFailed(null)
    setAsking(false)
    setPlanChanged(false)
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
      <div className="ahk-card" data-testid="factory-detail">
        <div className="ahk-f-head">
          <Btn onClick={onBack} data-testid="factory-detail-back">
            {words.back}
          </Btn>
        </div>
        <Failure data-testid="factory-detail-error">{said(thrown, words, base)}</Failure>
      </div>
    )
  }
  if (!detail) {
    return (
      <div className="ahk-card" data-testid="factory-detail">
        <Loading>{words.detail.loading}</Loading>
      </div>
    )
  }

  const { request, cost, current, outcomes } = detail
  const attention = request.attention
  const known = attention && Object.hasOwn(words.attention, attention.reason) ? words.attention[attention.reason] : words.attentionUnknown
  const stoppedPr = request.units.find((unit) => unit.spec.id === attention?.unit_id)?.pr
  // Buttons are offered while no press waits for its answer.
  const free = !held || held.outcome !== undefined
  // This answer is of one plan: no press can approve it, so its button goes. Beside another plan, or once nothing waits for
  // approval, the answer would have a person cancel for nothing.
  const refused = held?.outcome?.code === 'plan_files_changed'
  const cannotApprove = refused && awaiting && held.action.data.plan_hash === request.plan_hash
  // From the press on, unless the factory refuses it: once it is taken, or its result is not found, the page may still show the request as it was.
  const cancelling = busy === 'cancel' || (held?.action.kind === 'cancel' && held.outcome?.ok !== false)
  // A backend from before an update does not say the whole path: then the one inside the app's data stands, which no shell finds.
  const folder = detail.folder_path || request.folder
  /** The whole path of a file the factory names. What it wrote itself is in its record, beside the requests' folders. */
  const pathOf = (file: string) => `${file.startsWith('record/') ? folder.slice(0, -request.folder.length - 1) : folder}/${file}`
  const findings = detail.folder_path ? findingsOf(request) : []
  const specs = specsOf(request)
  const taken = request.frozen ?? request.input
  // What the approval is of, place by place: a person who has to look for the marks is told where they are.
  const places = ([[words.hidden.table, detail.hidden], [words.text.plan.heading, planText.hidden], [words.text.input.heading, inputText.hidden]] as const).filter(([, count]) => count > 0)
  const hidden = places.reduce((sum, [, count]) => sum + count, 0)
  const byUnit = (unit: Unit) => {
    const counts = [
      [words.detail.counts.ci_red, unit.ci_red_count],
      [words.detail.counts.not_ready, unit.not_ready_count],
      [words.detail.counts.verify_failed, unit.verify_failed_count],
      [words.detail.counts.merge_failed, unit.merge_failed_count],
      [words.detail.counts.stage_failures, unit.stage_failures],
    ] as const
    return counts.filter(([, count]) => count > 0)
  }
  const nowSeconds = Date.parse(detail.now) / 1000
  const seconds = (started: number, ended: number | null) => (ended ?? nowSeconds) - started
  // How long something has been in its state; nothing for a backend that does not say.
  // `state_since` is the clock of the work, and a stop does not have to restart it: a stop is counted from the stop.
  const requestSince = request.state === 'needs_attention' ? (request.attention?.since ?? request.state_since) : request.state_since
  const unitSince = (unit: Unit) => (unit.state === 'failed' ? (unit.finished_at ?? unit.state_since) : unit.state_since)
  const inState = (state: string, since: unknown) => (typeof since === 'number' && Number.isFinite(nowSeconds) ? words.detail.inState(state, words.time.duration(Math.max(0, nowSeconds - since))) : '')
  const merged = request.units.filter((unit) => unit.state === 'merged')

  return (
    <div className="ahk-f-stack" data-testid="factory-detail">
      <div className="ahk-card">
        {/* The waiting box says the same of the press it waits for, so the line gives way to it. */}
        {free ? <NotRunning status={status} words={words} onStatus={onStatus} /> : null}
        <div className="ahk-f-head ahk-f-headline">
          <Btn onClick={onBack} data-testid="factory-detail-back">
            {words.back}
          </Btn>
          <div className="ahk-grow">
            <h2 className="ahk-f-title" title={request.title} data-testid="factory-detail-title">
              {request.title}
            </h2>
            <p className="ahk-f-sub" data-testid="factory-detail-source">
              {request.source.kind === 'issue' && request.source.issue_number !== null ? (
                <Outward href={request.source.url} words={words}>
                  {request.source.repo} {words.list.issue(request.source.issue_number)}
                </Outward>
              ) : (
                <>
                  {words.list.page} · {request.source.repo}
                </>
              )}{' '}
              · <span className="ahk-mono">{request.id}</span>
            </p>
          </div>
          <StateBadge name={request.state} table={words.requestState} tone={requestTone(request.state)} testId="factory-detail-state" />
        </div>
        <RequestSteps request={request} words={words} size="large" showNames testId="factory-detail-steps" />
        {request.state === 'done' ? (
          <p data-testid="factory-detail-summary">
            {merged.length ? words.detail.donePulls(merged.length) : ''}
            {costText(cost, base) === base.spend.noAmount ? '' : ` ${words.detail.doneCost(costText(cost, base))}`}
            {typeof request.state_since === 'number' ? ` ${words.detail.doneTook(words.time.duration(Math.max(0, request.state_since - request.created_at)))}` : ''}
            {merged.map(({ spec, pr }) =>
              pr ? (
                <Fragment key={spec.id}>
                  {' · '}
                  <Outward href={pr.url} words={words} testId={`factory-summary-pr-${spec.id}`}>
                    {words.list.pr(pr.number)}
                  </Outward>
                </Fragment>
              ) : null,
            )}
          </p>
        ) : (
          <div className="ahk-f-nowline">
            {request.state === 'cancelled' ? null : (
              <p className="ahk-muted" data-testid="factory-detail-now">
                {words.list.now}: {nowOf(request, current, words, detail.now, status)}
              </p>
            )}
            {inState('', requestSince) ? (
              <p className="ahk-muted" data-testid="factory-detail-since">
                {inState(nameOf(words.requestState, request.state), requestSince)}
              </p>
            ) : null}
          </div>
        )}
        <StartApprovals approvals={approvals} request={request} status={status} words={words} base={base} shown={shown} cancelling={cancelling} />

        {attention ? (
          <div className="ahk-f-attention" role="alert" data-testid="factory-detail-attention" data-reason={attention.reason}>
            <h3>
              {words.detail.attentionHeading}: {known.what}
            </h3>
            {known === words.attentionUnknown ? <p className="ahk-mono">{attention.reason}</p> : null}
            <p className="ahk-f-sub">
              {words.detail.attentionSince(at(attention.since, base))}
              {attention.unit_id ? ` · ${words.detail.attentionUnit(attention.unit_id)}` : ''} · {words.detail.attentionResumeTo(nameOf(words.requestState, attention.resume_to))}
            </p>
            <p data-testid="factory-detail-before">
              <strong>{words.detail.attentionBefore}:</strong> {(request.source.kind === 'page' && known.beforeFromPage) || known.before}
            </p>
            {known.readme ? (
              <p>
                <Outward href={README_BEFORE} words={words} testId="factory-detail-readme">
                  {known.readme}
                </Outward>
              </p>
            ) : null}
            {stoppedPr ? (
              <p>
                <strong>{words.detail.attentionPr}:</strong>{' '}
                <Outward href={stoppedPr.url} words={words} testId="factory-detail-attention-pr">
                  {words.list.pr(stoppedPr.number)}
                </Outward>
              </p>
            ) : null}
            {findings.length ? (
              <div data-testid="factory-detail-files">
                <strong>{words.detail.attentionFiles}:</strong>
                {findings.map((file) => (
                  <div key={file} className="ahk-mono">
                    {pasted(pathOf(file))}
                  </div>
                ))}
              </div>
            ) : null}
            {free ? (
              <div className="ahk-foot">
                {attention.actions.includes('resume') ? (
                  <Btn primary busy={busy === 'resume'} onClick={() => void press('resume', () => client.resume(id))} data-testid="factory-detail-resume">
                    {busy === 'resume' ? words.detail.working : words.detail.resume}
                  </Btn>
                ) : null}
                {attention.actions.includes('cancel') ? cancelButton() : null}
              </div>
            ) : null}
            {/* After the buttons: it can be long, and would push them out of the first screen. */}
            {saysMore(attention) ? (
              <p data-testid="factory-detail-why">
                <strong>{words.detail.attentionDetail}:</strong> <Detail text={attention.detail} words={words} />
              </p>
            ) : null}
          </div>
        ) : null}

        {/* The plan comes before the button that approves it, all of it; the way past it to the button is at its top. */}
        {awaiting ? (
          <>
            <div className="ahk-f-head ahk-f-planhead">
              <h2 className="ahk-grow" data-testid="factory-detail-plan-heading">
                {words.detail.plan}
              </h2>
              <Btn onClick={() => approveBox.current?.focus()} data-testid="factory-detail-to-approval">
                {words.detail.toApproval}
              </Btn>
            </div>
            {plan()}
            <h3>{words.text.plan.heading}</h3>
            <WholeText of="plan" read={planText} words={words} base={base} />
            {taken ? closedText('input', inputText) : null}
            <div ref={approveBox} tabIndex={-1} className="ahk-f-approve" role="region" aria-label={words.requestState.awaiting_approval} data-testid="factory-detail-approve-box">
              <h3>{words.requestState.awaiting_approval}</h3>
              {planChanged && held?.outcome?.code !== 'plan_changed' ? (
                <p className="ahk-warn" role="alert" data-testid="factory-detail-plan-changed">
                  {words.detail.planChanged}
                </p>
              ) : null}
              <p>{words.detail.approveNote(specs.length)}</p>
              {hidden > 0 ? (
                <p className="ahk-warn" role="alert" data-testid="factory-detail-hidden">
                  {words.hidden.found(hidden, places.map(([place, count]) => `${place} ${count}`).join(words.hidden.and))}
                </p>
              ) : null}
              {taken && inputText.state !== 'recorded' && inputText.state !== 'reading' ? (
                <p className="ahk-warn" data-testid="factory-detail-input-unread">
                  {words.hidden.inputUnread}
                </p>
              ) : null}
              {settings === undefined ? null : <p>{settings === null ? words.detail.approveCeilingUnread : words.detail.approveCeiling(dollars(settings.cost_ceiling_usd, base))}</p>}
              <StartPermissionNote status={status} words={words} where="approve" />
              {failures >= UNREAD ? (
                <p className="ahk-warn" data-testid="factory-detail-plan-unread">
                  {words.detail.planUnread}
                </p>
              ) : planText.hash === null ? (
                <p className="ahk-warn" data-testid="factory-detail-text-first">
                  {words.detail.textFirst}
                </p>
              ) : null}
              {free ? (
                <div className="ahk-foot">
                  {planText.hash !== null && failures < UNREAD && !cannotApprove ? (
                    // What is approved is the text on screen: its own hash is sent, which is the one the request holds or there is no text.
                    // Keyed by it: a press begun on one plan never lands on the button of the next.
                    <Btn key={planText.hash} primary busy={busy === 'approve'} onClick={() => void press('approve', () => client.approve(id, planText.hash!))} aria-describedby={startNoteId(status, 'approve')} data-testid="factory-detail-approve">
                      {busy === 'approve' ? words.detail.approving : words.detail.approvePlan}
                    </Btn>
                  ) : null}
                  {cancelButton()}
                </div>
              ) : null}
            </div>
          </>
        ) : null}

        {request.edited_after_approval ? (
          <p className="ahk-notice" data-tone="error" role="status" data-testid="factory-detail-edited">
            {words.detail.editedAfterApproval(settings?.labels?.trigger || null)}
          </p>
        ) : null}

        {!attention && !awaiting && request.state !== 'done' && request.state !== 'cancelled' && free ? (
          <div className="ahk-foot">
            {cancelButton()}
          </div>
        ) : null}

        {asking ? (
          <div ref={question} tabIndex={-1} className="ahk-notice" data-tone="error" role="alertdialog" aria-label={words.detail.cancel} data-testid="factory-detail-cancel-ask">
            <p>{words.detail.cancelConfirm}</p>
            <div className="ahk-foot">
              <Btn danger busy={busy === 'cancel'} onClick={() => void press('cancel', () => client.cancel(id))} data-testid="factory-detail-cancel-yes">
                {words.detail.cancelYes}
              </Btn>
              <Btn onClick={() => setAsking(false)} data-testid="factory-detail-cancel-no">
                {words.detail.cancelNo}
              </Btn>
            </div>
          </div>
        ) : null}
        {pressFailed ? <Failure data-testid="factory-detail-press-error">{said(pressFailed, words, base)}</Failure> : null}
        {held && (!refused || cannotApprove) ? <Waiting key={held.action.id} client={client} action={held.action} words={words} base={base} shown={shown} onStatus={onStatus} onSettled={(outcome) => void settled(outcome)} /> : null}
        {thrown ? <Failure data-testid="factory-detail-error">{said(thrown, words, base)}</Failure> : null}
      </div>

      <div className="ahk-card">
        <h2>{words.detail.units}</h2>
        {request.units.length ? (
          request.units.map((unit) => (
            <div key={unit.spec.id} className="ahk-kitrow ahk-f-unitrow" data-testid={`factory-unit-${unit.spec.id}`}>
              <span className="ahk-mono">{unit.spec.id}</span>
              <div>
                <div className="ahk-f-head" style={{ marginBottom: 6 }}>
                  <strong>{unit.spec.title}</strong>
                  <StateBadge name={unit.state} table={words.unitState} tone={unitTone(unit.state)} testId={`factory-unit-state-${unit.spec.id}`} />
                </div>
                <UnitSteps unit={unit} request={request} words={words} size="large" showNames testId={`factory-unit-steps-${unit.spec.id}`} />
                <p className="ahk-f-sub" data-testid={`factory-unit-pr-${unit.spec.id}`}>
                  {unit.pr ? (
                    <>
                      <Outward href={unit.pr.url} words={words} testId={`factory-unit-pr-link-${unit.spec.id}`}>
                        {words.list.pr(unit.pr.number)}
                      </Outward>
                      {unit.pr.draft ? ` · ${words.detail.draft}` : ''}
                      {unit.pr.merged_sha ? ` · ${words.detail.mergedAs(short(unit.pr.merged_sha))}` : ` · ${short(unit.pr.head)}`}
                    </>
                  ) : (
                    words.detail.unitNoPr
                  )}
                  {' · '}
                  {words.detail.branch} <span className="ahk-mono">{unit.branch}</span>
                </p>
                {byUnit(unit).length ? (
                  <p className="ahk-warn" data-testid={`factory-unit-counts-${unit.spec.id}`}>
                    {byUnit(unit)
                      .map(([name, count]) => `${name} ${count}`)
                      .join(' · ')}
                  </p>
                ) : null}
              </div>
              <span className="ahk-f-sub ahk-nowrap ahk-f-since" data-testid={`factory-unit-since-${unit.spec.id}`}>
                {unit.started_at ? at(unit.started_at, base) : words.time.notYet}
                {inState('', unitSince(unit)) ? <><br />{inState(nameOf(words.unitState, unit.state), unitSince(unit))}</> : null}
              </span>
            </div>
          ))
        ) : (
          <Empty small data-testid="factory-detail-units-none">
            {words.detail.unitsNone}
          </Empty>
        )}
      </div>

      {awaiting ? null : (
        <div className="ahk-card">
          <h2>{words.detail.plan}</h2>
          {plan()}
          {request.plan_hash ? closedText('plan', planText) : null}
        </div>
      )}

      <div className="ahk-f-two">
        <div className="ahk-card">
          <h2>{words.cost.heading}</h2>
          <p className="ahk-f-big" data-testid="factory-detail-cost">
            {costText(cost, base)}
          </p>
          <p className="ahk-note">
            {[words.cost.turns(cost.turns), words.cost.runs(cost.runs_counted)].join(' · ')}
          </p>
          {costNotes(request, cost, words).map((note) => (
            <p key={note} className="ahk-note" data-testid="factory-detail-cost-note">
              {note}
            </p>
          ))}
          {cost.estimated > 0 ? <p className="ahk-note">{base.spend.estimatedNote(dollars(cost.estimated, base))}</p> : null}
          <p className="ahk-note">{words.cost.ceilingNote}</p>
        </div>
        <div className="ahk-card">
          <h2>{words.detail.approval}</h2>
          {request.approval ? (
            <p data-testid="factory-detail-approval">{words.detail.approvedBy(request.approval.by, nameOf(words.via, request.approval.via), at(request.approval.at, base))}</p>
          ) : (
            <Empty small data-testid="factory-detail-approval">
              {words.detail.approvalNone}
            </Empty>
          )}
          <h3>{request.frozen ? words.detail.frozen : words.detail.input}</h3>
          {taken ? (
            <dl className="ahk-f-facts" data-testid="factory-detail-input">
              <dt>{words.detail.folder}</dt>
              <dd className="ahk-mono">
                {pathOf(taken.body_path)}
              </dd>
              <dt>{words.detail.hash}</dt>
              <dd className="ahk-mono" title={taken.hash}>
                {short(taken.hash)}
              </dd>
              <dt>{words.detail.input}</dt>
              <dd>{words.detail.inputTaken(at(taken.taken_at, base))}</dd>
            </dl>
          ) : (
            <Empty small data-testid="factory-detail-input">
              {words.detail.inputNone}
            </Empty>
          )}
          {taken && !awaiting ? closedText('input', inputText) : null}
        </div>
      </div>

      <div className="ahk-card">
        {/* `open` is only where it starts: it never changes, so a read leaves what the person closed closed. */}
        <details open className="ahk-f-history" data-testid="factory-detail-history">
          <summary>{words.detail.history}</summary>
          <h2>{words.detail.runs}</h2>
          <p className="ahk-note" data-testid="factory-detail-runs-folder">
            {words.detail.folder}: <span className="ahk-mono">{folder}</span>
          </p>
          {request.runs.length ? (
            <div className="ahk-scroll" role="region" aria-label={words.detail.runs} tabIndex={0}>
              <table className="ahk-table" data-testid="factory-detail-runs">
                <thead>
                  <tr>
                    <th scope="col">{words.detail.eventUnit}</th>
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
                  {request.runs.map((run) => (
                    <tr key={run.id} data-testid={`factory-run-${run.id}`}>
                      <td className="ahk-mono">{run.unit_id ?? words.now.nothing}</td>
                      <td className="ahk-nowrap">
                        {nameOf(words.stage, run.stage)}
                        {run.attempt > 1 ? <span className="ahk-note"> ({words.detail.runAttempt(run.attempt)})</span> : null}
                      </td>
                      <td className="ahk-mono ahk-f-cell-name">{run.role}</td>
                      <td className="ahk-mono ahk-f-cell-name">{run.model}</td>
                      <td className="ahk-mono ahk-f-cell-name">{run.effort || words.now.nothing}</td>
                      <td className="ahk-nowrap">
                        <StateBadge name={run.status} table={words.runStatus} tone={isLive(run) ? 'aim' : run.status === 'finished' ? 'ok' : (['failed', 'timed_out', 'blocked_on_approval', 'lost'] as string[]).includes(run.status) ? 'warn' : 'unknown'} />
                      </td>
                      <td className="ahk-nowrap">{at(run.started_at, base)}</td>
                      <td className="ahk-num">{run.ended_at === null && isLive(run) ? run.status === 'starting' ? words.time.notYet : words.time.soFar(words.time.duration(Math.max(0, seconds(run.started_at, null)))) : words.time.duration(Math.max(0, seconds(run.started_at, run.ended_at)))}</td>
                      <td className="ahk-mono ahk-f-cell-files"><Each texts={run.outputs} by=", " /></td>
                      <td className="ahk-f-cell-text">{run.note && run.note !== IN_FORM ? <Detail text={run.note} words={words} /> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty small data-testid="factory-detail-runs">
              {words.detail.runsNone}
            </Empty>
          )}

          <div className="ahk-f-two">
            <div>
              <h2>{words.detail.events}</h2>
              {request.events.length ? (
                <ol className="ahk-f-timeline" data-testid="factory-detail-events">
                  {[...request.events].reverse().map((event: FactoryEvent, index) => (
                    <li key={`${event.at}-${event.kind}-${index}`} data-tone={eventTone(event.kind)}>
                      <span className="ahk-f-sub">{at(event.at, base)}</span> · <strong>{nameOf(words.eventKind, event.kind)}</strong> · {whoSaid(event.who, words)}
                      {event.unit_id ? (
                        <>
                          {' '}
                          · <span className="ahk-mono">{event.unit_id}</span>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : (
                <Empty small data-testid="factory-detail-events">
                  {words.detail.eventsNone}
                </Empty>
              )}
            </div>
            <div>
              <h2>{words.detail.outcomes}</h2>
              {outcomes.length ? (
                <ul className="ahk-f-timeline" data-testid="factory-detail-outcomes">
                  {outcomes.map((one) => (
                    <li key={one.action_id} data-tone={one.ok ? 'ok' : 'warn'}>
                      <span className="ahk-f-sub">{at(one.at, base)}</span> · {nameOf(words.outcomes, one.code)} <span className="ahk-mono">{one.action_id}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty small data-testid="factory-detail-outcomes">
                  {words.detail.outcomesNone}
                </Empty>
              )}
            </div>
          </div>
        </details>
      </div>
    </div>
  )

  /** A whole text behind its heading, read once it is opened. */
  function closedText(of: TextOf, read: TextRead) {
    return (
      <details className="ahk-f-whole" open={read.hidden > 0 || undefined} onToggle={({ currentTarget: { open } }) => setOpened((before) => ({ ...before, [of]: open }))} data-testid={`factory-detail-whole-${of}`}>
        <summary>
          {words.text[of].heading}
          {read.hidden ? <span className="ahk-warn"> {words.hidden.count(read.hidden)}</span> : null}
        </summary>
        <WholeText of={of} read={read} words={words} base={base} />
      </details>
    )
  }

  /** The plan's units as a table: above the approve button while it waits, in its own card after that. */
  function plan() {
    return specs.length ? (
      <>
        <p className="ahk-note">
          {words.detail.folder}: <span className="ahk-mono">{folder}</span>
        </p>
        <div className="ahk-scroll" role="region" aria-label={words.detail.plan} tabIndex={0}>
          <table className="ahk-table ahk-f-plan" data-testid="factory-detail-plan">
            <thead>
              <tr>
                <th scope="col">{words.detail.planId}</th>
                <th scope="col">{words.detail.planTitle}</th>
                <th scope="col">{words.detail.planKind}</th>
                <th scope="col">{words.detail.planDependsOn}</th>
                <th scope="col">{words.detail.planFiles}</th>
                <th scope="col">{words.detail.planDoneWhen}</th>
              </tr>
            </thead>
            <tbody>
              {specs.map((spec) => (
                <tr key={spec.id} data-testid={`factory-plan-${spec.id}`}>
                  <td className="ahk-mono" data-label={words.detail.planId}>{spec.id}</td>
                  <td className="ahk-f-cell-text" data-label={words.detail.planTitle}>{spec.title}</td>
                  <td className="ahk-nowrap" data-label={words.detail.planKind}>{nameOf(words.unitKind, spec.kind)}</td>
                  <td className="ahk-mono" data-label={words.detail.planDependsOn}>{spec.depends_on.length ? <Each texts={spec.depends_on} by=", " /> : words.now.nothing}</td>
                  <td className="ahk-mono ahk-f-cell-files" data-label={words.detail.planFiles}><Each texts={spec.files} by=", " /></td>
                  <td className="ahk-f-cell-text" data-label={words.detail.planDoneWhen}><Each texts={spec.done_when} by="; " /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    ) : (
      <Empty small data-testid="factory-detail-plan">
        {words.detail.planNone}
      </Empty>
    )
  }

  /** The same button in three places: plain, so React keeps it as one element and never remounts it. */
  function cancelButton() {
    return (
      <Btn
        onClick={(event) => {
          asker.current = event.currentTarget
          setAsking(true)
        }}
        disabled={asking}
        data-testid="factory-detail-cancel"
      >
        {words.detail.cancel}
      </Btn>
    )
  }
}
