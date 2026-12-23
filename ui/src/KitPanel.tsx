// The kit: eleven agents, their state on this machine, what installing would write, and the install itself.

import { Badge, Btn, MarkdownRenderer } from '@kirocrew/app-sdk/ui'
import { useEffect, useState } from 'react'
import { failure, type Client } from './api'
import { Empty, Failure, Loading, Screen } from './Screen'
import type { InstallResult, KitRow, KitState, PlanFile } from './types'
import { useWords } from './words'

export interface KitPanelProps {
  client: Client
  onInstalled: () => void
}

const NOTHING_CHOSEN = 'nothing-chosen'
const STATE_TONE: Record<KitState, 'ok' | 'warn' | 'muted'> = { missing: 'muted', unfinished: 'warn', installed: 'ok', changed: 'warn' }
// Not there, or there with nothing of the person's in it: installing needs no overwrite.
const toInstall = (state: KitState) => state === 'missing' || state === 'unfinished'

export function KitPanel({ client, onInstalled }: KitPanelProps) {
  const words = useWords()
  const [rows, setRows] = useState<KitRow[] | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [overwrite, setOverwrite] = useState<string[]>([])
  const [plan, setPlan] = useState<PlanFile[] | null>(null)
  // What was thrown, or 'nothing-chosen': the sentence is made when drawing, in the language of that moment.
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<InstallResult | null>(null)

  const read = async () => {
    setError(null)
    try {
      setRows(await client.kit())
    } catch (thrown) {
      setError(thrown ?? new Error('unknown'))
    }
  }

  useEffect(() => {
    void read()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client])

  // What the chosen agents would write is read as soon as they are chosen, so the install button never writes unseen.
  useEffect(() => {
    let stale = false
    if (!picked.length) {
      setPlan(null)
      return
    }
    client
      .plan(picked)
      .then((files) => {
        if (!stale) setPlan(files)
      })
      .catch((thrown) => {
        if (!stale) setError(thrown ?? new Error('unknown'))
      })
    return () => {
      stale = true
    }
  }, [client, picked])

  const toggle = (name: string, on: boolean) => {
    setResult(null)
    setPicked((before) => (on ? Array.from(new Set([...before, name])) : before.filter((n) => n !== name)))
  }

  const install = async () => {
    if (!picked.length) {
      setError(NOTHING_CHOSEN)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const done = await client.install(picked, overwrite.filter((n) => picked.includes(n)))
      setResult(done)
      setPicked([])
      setOverwrite([])
      await read()
      onInstalled()
    } catch (thrown) {
      setError(thrown ?? new Error('unknown'))
    } finally {
      setBusy(false)
    }
  }

  const planned = plan ?? []
  // The button works only while the files shown are the files chosen: a choice made a moment ago
  // may still show the files of the choice before it.
  const shown = new Set(planned.map((file) => file.name))
  const ready = picked.length > 0 && plan !== null && shown.size === picked.length && picked.every((name) => shown.has(name))

  const failed = result?.failed ?? []
  // Two files of one name: said for each, with the other file's name. The rest: each different sentence once.
  const twins = failed.filter((f) => f.other)
  const reasons = Array.from(new Set(failed.filter((f) => !f.other).map((f) => failure(f.thrown, words).message)))
  // What to do next depends on how the row stands now, after the list was read again. One that
  // installing again would leave the same gets no such advice: its own sentence says what to do.
  const failedAs = (state: KitState) => failed.some((f) => !f.stays && rows?.find((row) => row.name === f.name)?.state === state)

  return (
    <Screen
      data-testid="kit-panel"
      title={words.kit.heading}
      intro={
        <>
          <p>{words.kit.intro}</p>
          <p data-testid="kit-crew-note">{words.kit.crewNote}</p>
        </>
      }
      actions={
        rows ? (
          <Btn onClick={() => setPicked(rows.filter((r) => toInstall(r.state)).map((r) => r.name))} data-testid="kit-select-missing">
            {rows.some((r) => r.state === 'unfinished') ? words.kit.selectToInstall : words.kit.selectMissing}
          </Btn>
        ) : null
      }
    >
      <div className="ahk-card">
        {error ? <Failure data-testid="kit-error">{error === NOTHING_CHOSEN ? words.kit.nothingChosen : failure(error, words).message}</Failure> : null}
        {!rows && !error ? <Loading>{words.loading}</Loading> : null}
        {rows ? (
          <>
            {rows.some((r) => r.state === 'changed') ? (
              <p className="ahk-note" data-testid="kit-changed-why">
                {words.kit.changedWhy}
              </p>
            ) : null}
            {rows.map((row) => (
              <div key={row.name} className="ahk-kitrow" data-picked={picked.includes(row.name) ? 'true' : 'false'} data-testid={`kit-row-${row.name}`}>
                <input type="checkbox" checked={picked.includes(row.name)} onChange={(event) => toggle(row.name, event.target.checked)} aria-label={`${words.kit.select} ${row.name}`} data-testid={`kit-pick-${row.name}`} />
                <span className="ahk-kitname">{row.name}</span>
                <Badge variant={STATE_TONE[row.state]} data-testid={`kit-state-${row.name}`}>
                  {words.kit[row.state]}
                </Badge>
                <span className="ahk-kitabout">{row.description}</span>
                {!toInstall(row.state) ? (
                  <label className="ahk-note" style={{ gridColumn: 2 }}>
                    <input
                      type="checkbox"
                      checked={overwrite.includes(row.name)}
                      onChange={(event) => setOverwrite((before) => (event.target.checked ? [...before, row.name] : before.filter((n) => n !== row.name)))}
                      data-testid={`kit-overwrite-${row.name}`}
                    />{' '}
                    {words.kit.overwrite}
                  </label>
                ) : null}
                {row.state === 'unfinished' ? (
                  <span className="ahk-note" style={{ gridColumn: 2 }} data-testid={`kit-hint-${row.name}`}>
                    {words.kit.unfinishedHint}
                  </span>
                ) : null}
                {row.tools.some((tool) => tool.startsWith('@')) ? (
                  // Its tools name one of Kiro Crew's own servers: the dashboard writes that server's launch into the file itself.
                  <span className="ahk-note" style={{ gridColumn: 2 }} data-testid={`kit-crew-row-note-${row.name}`}>
                    {words.kit.crewRowNote}
                  </span>
                ) : null}
              </div>
            ))}
            <div className="ahk-plan">
              <h3>{words.kit.preview}</h3>
              {!picked.length ? <Empty small>{words.kit.previewEmpty}</Empty> : null}
              {picked.length && !ready && !error ? <Loading>{words.loading}</Loading> : null}
              {planned.map((file) => (
                <details key={file.name} className="ahk-planfile" data-testid={`kit-plan-${file.name}`}>
                  <summary>
                    <span className="ahk-mono">{file.path}</span> —{' '}
                    {file.exists
                      ? overwrite.includes(file.name)
                        ? `${words.kit.exists}: ${words.kit.overwrite}`
                        : `${words.kit.exists}: ${words.kit.willSkip}`
                      : file.unfinished
                        ? words.kit.willFill
                        : words.kit.willWrite}
                  </summary>
                  <MarkdownRenderer content={`\`\`\`json\n${file.content}\n\`\`\``} readOnlyCode />
                </details>
              ))}
            </div>
            <div className="ahk-foot">
              <Btn primary busy={busy} disabled={!ready} onClick={() => void install()} data-testid="kit-install">
                {busy ? words.kit.installing : words.kit.install}
              </Btn>
              <span className="ahk-note">{words.kit.afterInstall}</span>
            </div>
            {failed.length ? (
              <Failure data-testid="kit-failed">
                <p>
                  {words.kit.failed}: {failed.map((f) => f.name).join(', ')}
                </p>
                {twins.map((f) => (
                  <p key={f.name}>
                    <span className="ahk-mono">{f.name}</span>: {words.kit.twin(f.other ?? '')}
                  </p>
                ))}
                {reasons.map((message) => (
                  <p key={message}>{message}</p>
                ))}
                {failedAs('unfinished') ? <p>{words.kit.hintUnfinished}</p> : null}
                {failedAs('changed') ? <p>{words.kit.hintChanged}</p> : null}
              </Failure>
            ) : null}
            {result && (result.written.length || result.skipped.length) ? (
              <div className="ahk-notice" data-tone="ok" role="status" data-testid="kit-result">
                <p>{words.kit.done}</p>
                <p>
                  {words.kit.written}: {result.written.length ? result.written.map((w) => w.name).join(', ') : words.detail.none}
                </p>
                <p>
                  {words.kit.skipped}: {result.skipped.length ? result.skipped.map((s) => s.name).join(', ') : words.detail.none}
                </p>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </Screen>
  )
}
