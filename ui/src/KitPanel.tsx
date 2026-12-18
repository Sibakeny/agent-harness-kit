// The kit: ten agents, their state on this machine, what installing would write, and the install itself.

import { Badge, Btn, MarkdownRenderer } from '@kirocrew/app-sdk/ui'
import { useEffect, useState } from 'react'
import { failure, type Client } from './api'
import type { InstallResult, KitRow, KitState, PlanFile } from './types'
import { useWords } from './words'

export interface KitPanelProps {
  client: Client
  onInstalled: () => void
}

const NOTHING_CHOSEN = 'nothing-chosen'
const STATE_TONE: Record<KitState, 'ok' | 'warn' | 'muted'> = { missing: 'muted', installed: 'ok', changed: 'warn' }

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
  const ready = picked.length > 0 && plan !== null && planned.length === picked.length

  return (
    <div className="ahk-card" data-testid="kit-panel">
      <h2>{words.kit.heading}</h2>
      <p className="ahk-muted">{words.kit.intro}</p>
      {error ? (
        <p className="ahk-notice" data-tone="error" role="alert" data-testid="kit-error">
          {error === NOTHING_CHOSEN ? words.kit.nothingChosen : failure(error, words).message}
        </p>
      ) : null}
      {!rows && !error ? <p className="ahk-muted">{words.loading}</p> : null}
      {rows ? (
        <>
          <div className="ahk-bar">
            <Btn onClick={() => setPicked(rows.filter((r) => r.state === 'missing').map((r) => r.name))} data-testid="kit-select-missing">
              {words.kit.selectMissing}
            </Btn>
          </div>
          {rows.map((row) => (
            <div key={row.name} className="ahk-kitrow" data-picked={picked.includes(row.name) ? 'true' : 'false'} data-testid={`kit-row-${row.name}`}>
              <input type="checkbox" checked={picked.includes(row.name)} onChange={(event) => toggle(row.name, event.target.checked)} aria-label={`${words.kit.select} ${row.name}`} data-testid={`kit-pick-${row.name}`} />
              <span className="ahk-kitname">{row.name}</span>
              <Badge variant={STATE_TONE[row.state]} data-testid={`kit-state-${row.name}`}>
                {words.kit[row.state]}
              </Badge>
              <span className="ahk-kitabout">{row.description}</span>
              {row.state !== 'missing' ? (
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
            </div>
          ))}
          <div className="ahk-plan">
            <h3>{words.kit.preview}</h3>
            {!picked.length ? <p className="ahk-muted">{words.kit.previewEmpty}</p> : null}
            {picked.length && plan === null && !error ? <p className="ahk-muted">{words.loading}</p> : null}
            {planned.map((file) => (
              <details key={file.name} className="ahk-planfile" data-testid={`kit-plan-${file.name}`}>
                <summary>
                  <span className="ahk-mono">{file.path}</span> —{' '}
                  {file.exists ? (overwrite.includes(file.name) ? `${words.kit.exists}: ${words.kit.overwrite}` : `${words.kit.exists}: ${words.kit.willSkip}`) : words.kit.willWrite}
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
          {result?.failed.length ? (
            <div className="ahk-notice" data-tone="error" role="alert" data-testid="kit-failed">
              <p>
                {words.kit.failed}: {result.failed.map((f) => f.name).join(', ')}
              </p>
              {Array.from(new Set(result.failed.map((f) => failure(f.thrown, words).message))).map((message) => (
                <p key={message}>{message}</p>
              ))}
              <p>{words.kit.failedHint}</p>
            </div>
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
  )
}
