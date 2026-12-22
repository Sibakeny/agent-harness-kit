// Whether the resident process is alive and what it saw on its last round:
// the gateway, the approval mode, the GitHub token, the writes in the last
// hour against the limit, the default branch's protection, its warnings, and
// how many requests wait in the inbox. When it is not running, that and the
// command to start it come first.

import { Btn } from '@kirocrew/app-sdk/ui'
import { useState } from 'react'
import type { FactoryStatus as Status, Settings } from '../factoryTypes'
import type { Words } from '../words'
import type { FactoryClient } from './api'
import { at, said, useEvery, useInOrder } from './parts'
import { ANY_REPO, nameOf, startCommand, type FactoryWords } from './words'

export interface FactoryStatusProps {
  client: FactoryClient
  words: FactoryWords
  base: Words
  shown: boolean
}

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

  const command = startCommand(settings?.repo)
  const yesNo = (value: boolean | null, yes: string, no: string) => (value === null ? words.status.unknown : value ? yes : no)

  return (
    <div className="ahk-card" data-testid="factory-status">
      <div className="ahk-f-head">
        <div className="ahk-grow">
          <h2>{words.status.heading}</h2>
          <p className="ahk-note">{words.status.intro}</p>
        </div>
        <Btn onClick={() => void read()} busy={busy} data-testid="factory-status-reload">
          {base.reload}
        </Btn>
      </div>
      {thrown ? (
        <p className="ahk-notice" data-tone="error" role="alert" data-testid="factory-status-error">
          {said(thrown, words, base)}
        </p>
      ) : null}
      {!status && !thrown ? <p className="ahk-muted">{base.loading}</p> : null}
      {status ? (
        <>
          <p className="ahk-f-big" data-tone={status.alive ? 'ok' : 'warn'} data-testid="factory-status-alive">
            {status.alive ? words.status.alive : words.status.dead}
          </p>
          {!status.alive ? (
            <div className="ahk-notice" data-tone="error" role="alert" data-testid="factory-status-dead">
              <p>{words.status.deadNote}</p>
            </div>
          ) : null}
          <h3>{words.status.startCommand}</h3>
          <pre className="ahk-pre" data-testid="factory-status-command">
            {command}
          </pre>
          <p className="ahk-note" data-testid="factory-status-command-python">
            {words.status.startPython}
          </p>
          {command.endsWith(ANY_REPO) ? (
            <p className="ahk-note" data-testid="factory-status-command-repo">
              {words.status.startRepo}
            </p>
          ) : null}
          <p className="ahk-note">{words.status.startNote}</p>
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
            <dt>{words.status.unattended}</dt>
            <dd data-testid="factory-status-unattended">{yesNo(status.unattended_possible, words.status.unattendedYes, words.status.unattendedNo)}</dd>
            <dt>{words.status.tokenSource}</dt>
            <dd data-testid="factory-status-token">{nameOf(words.tokenSource, status.token_source)}</dd>
            <dt>{words.status.writes}</dt>
            <dd data-testid="factory-status-writes">{settings ? words.status.writesOf(status.github_writes_last_hour, settings.github_writes_per_hour) : words.status.writesUsed(status.github_writes_last_hour)}</dd>
            <dt>{words.status.protectedBranch}</dt>
            <dd data-testid="factory-status-protected">{yesNo(status.default_branch_protected, words.status.protectedYes, words.status.protectedNo)}</dd>
            <dt>{words.status.inbox}</dt>
            <dd data-testid="factory-status-inbox">{words.status.inboxCount(status.inbox_pending)}</dd>
          </dl>
          <h3>{words.status.warnings}</h3>
          {status.warnings.length ? (
            <ul data-testid="factory-status-warnings">
              {status.warnings.map((warning) => (
                <li key={warning} className="ahk-warn">
                  {Object.hasOwn(words.warnings, warning) ? words.warnings[warning] : <span className="ahk-mono">{warning}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="ahk-muted" data-testid="factory-status-warnings">
              {words.status.warningsNone}
            </p>
          )}
        </>
      ) : null}
    </div>
  )
}
