// Whether the resident process is alive and what it saw on its last round:
// the gateway, the tool approval setting, how it starts the roles, whether it
// can go on without a person and if not why, the GitHub token, the writes in
// the last hour against the limit, the default branch's protection, its
// warnings, and how many requests wait in the inbox. When it is not running,
// that and the command to start it come first, then what to know before the
// first start: the line right before the command sends a person who never
// started it there. When it runs, what it saw and its warnings come first.

import { Btn } from '@kirocrew/app-sdk/ui'
import { useState } from 'react'
import type { FactoryStatus as Status, Settings } from '../factoryTypes'
import { Empty, Failure, Loading, Screen } from '../Screen'
import type { Words } from '../words'
import type { FactoryClient } from './api'
import { marked } from './marked'
import { at, Outward, said, unattendedCause, useEvery, useInOrder } from './parts'
import { isRepo, nameOf, README, README_BY_APP, README_STOP, README_UNASKED, startCommand, type FactoryWords } from './words'

export interface FactoryStatusProps {
  client: FactoryClient
  words: FactoryWords
  base: Words
  shown: boolean
}

/** The warnings that ask for something now, the most pressing first. One this page does not know comes after them. */
const PRESSING = ['runs_waiting_for_start_approval', 'gateway_unreachable', 'default_branch_mismatch', 'inbox_unreadable', 'timed_out_run_cannot_be_stopped', 'timed_out_run_still_alive', 'github_unreachable', 'request_step_failed']
/** The ones to know of: they pass by themselves, or stay for as long as the person leaves things so. Last, and not in the danger colour. */
const CALM = ['start_way_now_cli', 'start_way_now_app', 'kiro_crew_busy', 'github_writes_waiting', 'token_is_owner_login', 'default_branch_unprotected']
const rank = (warning: string) => (CALM.includes(warning) ? PRESSING.length + 1 + CALM.indexOf(warning) : PRESSING.includes(warning) ? PRESSING.indexOf(warning) : PRESSING.length)

export function FactoryStatus({ client, words, base, shown }: FactoryStatusProps) {
  const [status, setStatus] = useState<Status | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const begin = useInOrder()

  const read = async () => {
    const lands = begin()
    setBusy(true)
    try {
      const next = await client.status()
      if (!lands()) return
      setStatus({ ...next, warnings: next.warnings ?? [] })
      setThrown(null)
    } catch (error) {
      if (lands()) setThrown(error ?? new Error('unknown'))
    } finally {
      setBusy(false)
    }
    // The limit the writes are counted against; the page does without it when the settings cannot be read.
    const limits = await client.settings().catch(() => null)
    if (lands()) setSettings(limits)
  }
  useEvery(shown, read, [client])

  // The way the factory was started last, also of one that stopped: pasted, the command starts it as it was.
  const way = status?.start_with ?? null
  // Nothing has looked at anything yet: what the answer holds then are blanks, not findings.
  const never = !!status && !status.alive && status.last_tick === null
  const warnings = [...(status?.warnings ?? [])].sort((a, b) => rank(a) - rank(b))
  // The warnings of a factory that stopped are its last round's, but for the inbox: the backend looks at that itself.
  const past = status && !status.alive && !never ? warnings.filter((warning) => warning !== 'inbox_unreadable') : []
  const present = warnings.filter((warning) => !past.includes(warning))
  // Both names of a default branch that do not agree. A setting saved a moment ago may agree by now, before the next round says so.
  const [ours, theirs] = marked([settings?.default_branch, status?.github_default_branch]).value
  const listed = (some: string[], testId: string) => (
    <ul className="ahk-f-points" data-testid={testId}>
      {some.map((warning) => (
        <li key={warning} className={CALM.includes(warning) ? undefined : 'ahk-warn'}>
          {Object.hasOwn(words.warnings, warning) ? words.warnings[warning] : <span className="ahk-mono">{warning}</span>}
          {warning === 'default_branch_mismatch' && ours && theirs && ours !== theirs ? (
            <div data-testid="factory-status-branches">
              {words.status.branchOurs} <bdi className="ahk-mono">{ours}</bdi> · {words.status.branchTheirs} <bdi className="ahk-mono">{theirs}</bdi>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  )
  const yesNo = (value: boolean | null, yes: string, no: string) => (value === null ? words.status.unknown : value ? yes : no)
  const cause = unattendedCause(status)

  // The parts of the page, put in the order that fits whether it runs.
  const start = (
    <div className="ahk-f-group">
      <h3>{words.status.startCommand}</h3>
      {never ? <p data-testid="factory-status-read-first">{words.status.readFirst}</p> : null}
      <pre className="ahk-pre" data-testid="factory-status-command">
        {startCommand(settings?.repo, way)}
      </pre>
      <p className="ahk-note" data-testid="factory-status-command-python">
        {words.status.startPython}
      </p>
      {!isRepo(settings?.repo ?? '') ? (
        <p className="ahk-note" data-testid="factory-status-command-repo">
          {words.status.startRepo}
        </p>
      ) : null}
      <p className="ahk-note" data-testid="factory-status-other-way">
        {words.status.otherWay[way ?? 'cli']}{' '}
        <Outward href={README_BY_APP} words={words}>
          {words.status.otherWay.readme}
        </Outward>
      </p>
      <p className="ahk-note" data-testid="factory-status-start-note">
        {words.status.startNote}
      </p>
    </div>
  )
  // Open before the first start; a factory that ran before is started again without reading it all.
  const before = (
    <details className="ahk-f-before" open={never || undefined} data-testid="factory-status-before">
      <summary>{words.status.before.heading}</summary>
      <p>{words.status.before.what}</p>
      <h3>{words.status.before.needsLabel}</h3>
      <ul className="ahk-f-points">
        {words.status.before.needs.map((one) => (
          <li key={one}>{one}</li>
        ))}
      </ul>
      <h3>{words.status.before.careLabel}</h3>
      <ul className="ahk-f-points">
        {words.status.before.care.map((one) => (
          <li key={one}>{one}</li>
        ))}
      </ul>
      <p>
        <Outward href={README} words={words}>
          {words.status.before.readme}
        </Outward>
      </p>
    </details>
  )
  const stop = (
    <div className="ahk-f-group">
      <h3>{words.status.stop}</h3>
      <p data-testid="factory-status-stop">
        {words.status.stopNote}{' '}
        <Outward href={README_STOP} words={words}>
          {words.status.stopReadme}
        </Outward>
      </p>
    </div>
  )
  const facts = (status: Status) => (
    <div className="ahk-f-group">
      <h3>{words.status.facts}</h3>
      <dl className="ahk-f-facts" data-testid="factory-status-facts">
        <dt>{words.status.pid}</dt>
        <dd className="ahk-mono">{status.pid ?? words.now.nothing}</dd>
        <dt>{words.status.version}</dt>
        <dd className="ahk-mono">{status.version || words.now.nothing}</dd>
        <dt>{words.status.lastTick}</dt>
        <dd data-testid="factory-status-tick">{at(status.last_tick, base)}</dd>
        <dt>{words.status.gateway}</dt>
        <dd data-testid="factory-status-gateway">{yesNo(status.gateway_reachable, words.status.gatewayYes, words.status.gatewayNo)}</dd>
        <dt>{words.status.approvalMode}</dt>
        <dd className="ahk-mono">{status.approval_mode || words.now.nothing}</dd>
        <dt>{words.status.startWay}</dt>
        <dd data-testid="factory-status-start-way">{way ? words.status.startWays[way] : words.status.unknown}</dd>
        <dt>{words.status.launchedBy}</dt>
        <dd data-testid="factory-status-launched-by">{status.launched_by ? words.status.launchers[status.launched_by] : words.status.unknown}</dd>
        <dt>{words.status.unattended}</dt>
        <dd>
          <span data-testid="factory-status-unattended">{yesNo(status.unattended_possible, words.status.unattendedYes, cause === 'start' ? words.status.unattendedNoStart : words.status.unattendedNoTool)}</span>
          {cause === 'start' ? (
            <div>
              <Outward href={README_UNASKED} words={words} testId="factory-status-unattended-how">
                {words.startPermission.link}
              </Outward>
            </div>
          ) : null}
        </dd>
        <dt>{words.status.tokenSource}</dt>
        <dd data-testid="factory-status-token">{never ? words.status.tokenNever : nameOf(words.tokenSource, status.token_source)}</dd>
        <dt>{words.status.writes}</dt>
        <dd data-testid="factory-status-writes">{settings ? words.status.writesOf(status.github_writes_last_hour, settings.github_writes_per_hour) : words.status.writesUsed(status.github_writes_last_hour)}</dd>
        <dt>{words.status.protectedBranch}</dt>
        <dd data-testid="factory-status-protected">{yesNo(status.default_branch_protected, words.status.protectedYes, words.status.protectedNo)}</dd>
        <dt>{words.status.inbox}</dt>
        <dd data-testid="factory-status-inbox">{words.status.inboxCount(status.inbox_pending)}</dd>
      </dl>
    </div>
  )
  const warned = (status: Status) => (
    <div className="ahk-f-group">
      <h3>{words.status.warnings}</h3>
      {present.length ? listed(present, 'factory-status-warnings') : null}
      {past.length ? (
        <>
          <p className="ahk-muted" data-testid="factory-status-warnings-then">
            {words.status.warningsThen}
          </p>
          {listed(past, 'factory-status-warnings-past')}
        </>
      ) : null}
      {warnings.length ? null : (
        <Empty small data-testid="factory-status-warnings">
          {never ? words.status.warningsNever : status.alive ? words.status.warningsNone : words.status.warningsLast}
        </Empty>
      )}
    </div>
  )

  return (
    <Screen
      data-testid="factory-status"
      title={words.status.heading}
      intro={words.status.intro}
      actions={
        <Btn onClick={() => void read()} busy={busy} data-testid="factory-status-reload">
          {base.reload}
        </Btn>
      }
    >
      <div className="ahk-card">
        {thrown ? <Failure data-testid="factory-status-error">{said(thrown, words, base)}</Failure> : null}
        {!status && !thrown ? <Loading>{base.loading}</Loading> : null}
        {status ? (
          <>
            <p className="ahk-f-big" data-tone={status.alive ? 'ok' : 'warn'} data-testid="factory-status-alive">
              {status.alive ? words.status.alive : words.status.dead}
            </p>
            {!status.alive ? (
              <div className="ahk-notice" data-tone="error" role="alert" data-testid="factory-status-dead">
                <p>{never ? words.status.neverNote : words.status.deadNote}</p>
              </div>
            ) : null}
            {status.alive ? (
              <>
                {facts(status)}
                {warned(status)}
                {start}
                {stop}
              </>
            ) : (
              <>
                {start}
                {before}
                {stop}
                {facts(status)}
                {warned(status)}
              </>
            )}
          </>
        ) : null}
      </div>
    </Screen>
  )
}
