// The kit: eleven agents, their state on this machine, what installing would write, and the install itself.
//
// How many are chosen, the install button and what came of it stand in the bar at the lower edge, in sight wherever the
// list is scrolled to. The files are then out of sight when the button is pressed, so the bar also says how many of them
// would be skipped and leads to them.

import { Badge, Btn, MarkdownRenderer } from '@kirocrew/app-sdk/ui'
import { useEffect, useRef, useState } from 'react'
import { failure, type Client } from './api'
import { Avatar } from './Avatar'
import { Dock, Empty, Failure, Loading, Screen } from './Screen'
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
  // How often an install has ended, whatever came of it. Only a rise of it moves the focus.
  const [ended, setEnded] = useState(0)
  const messages = useRef<HTMLDivElement>(null)
  const filesHeading = useRef<HTMLHeadingElement>(null)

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

  // The button goes off when the install ends, and the focus with it: the keyboard goes on from what came of it.
  // Someone who has moved on in the meantime stays where they are. jsdom has no `scrollIntoView`.
  useEffect(() => {
    const box = messages.current
    if (!ended || !box) return
    box.scrollTop = 0
    const bar = box.closest('.ahk-dock')!
    const at = document.activeElement
    if (at && at !== document.body && !bar.contains(at)) return
    // The bar is in sight already. On a low page it does not stay there: the page goes to the first line of the box.
    if (getComputedStyle(bar).position !== 'sticky') box.scrollIntoView?.({ block: 'start' })
    box.focus({ preventScroll: true })
  }, [ended])

  // What the bar says of the last install, or of files that could not be read, is not about the new choice.
  const choose = (next: (before: string[]) => string[]) => {
    setResult(null)
    setError(null)
    setPicked(next)
  }

  const toggle = (name: string, on: boolean) => choose((before) => (on ? Array.from(new Set([...before, name])) : before.filter((n) => n !== name)))

  const seeFiles = () => {
    filesHeading.current?.scrollIntoView?.({ block: 'start' })
    filesHeading.current?.focus({ preventScroll: true })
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
      setEnded((before) => before + 1)
    }
  }

  const planned = plan ?? []
  // The button works only while the files shown are the files chosen: a choice made a moment ago
  // may still show the files of the choice before it.
  const shown = new Set(planned.map((file) => file.name))
  const ready = picked.length > 0 && plan !== null && shown.size === picked.length && picked.every((name) => shown.has(name))
  const reading = picked.length > 0 && !ready && !error
  const skips = (file: PlanFile) => file.exists && !overwrite.includes(file.name)
  const skipping = ready ? planned.filter(skips).length : 0

  const failed = result?.failed ?? []
  // Two files of one name: said for each, with the other file's name. The rest: each different sentence once.
  const twins = failed.filter((f) => f.other)
  const reasons = Array.from(new Set(failed.filter((f) => !f.other).map((f) => failure(f.thrown, words).message)))
  // What to do next depends on how the row stands now, after the list was read again. One that
  // installing again would leave the same gets no such advice: its own sentence says what to do.
  const failedAs = (state: KitState) => failed.some((f) => !f.stays && rows?.find((row) => row.name === f.name)?.state === state)

  const errorNotice = error ? <Failure data-testid="kit-error">{error === NOTHING_CHOSEN ? words.kit.nothingChosen : failure(error, words).message}</Failure> : null
  const resultNotice = result && (result.written.length || result.skipped.length) ? result : null
  // Where to find them is said once: with what was written, else after the files.
  const nextInResult = !!resultNotice?.written.length

  const dock = rows ? (
    <Dock
      data-testid="kit-dock"
      notice={
        // Always drawn, and with nothing in it no stop for Tab. The style tells the two apart with `:empty`.
        <div ref={messages} className="ahk-dock-messages" data-testid="kit-messages" {...(errorNotice || failed.length || resultNotice ? { tabIndex: 0, role: 'group', 'aria-label': words.kit.messages } : {})}>
          {errorNotice}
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
          {resultNotice ? (
            <div className="ahk-notice" data-tone="ok" role="status" data-testid="kit-result">
              <p>{words.kit.done}</p>
              <p>
                {words.kit.written}: {resultNotice.written.length ? resultNotice.written.map((w) => w.name).join(', ') : words.detail.none}
              </p>
              <p>
                {words.kit.skipped}: {resultNotice.skipped.length ? resultNotice.skipped.map((s) => s.name).join(', ') : words.detail.none}
              </p>
              {nextInResult ? <p>{words.kit.afterInstall}</p> : null}
            </div>
          ) : null}
        </div>
      }
    >
      <Btn primary busy={busy} disabled={!ready} onClick={() => void install()} data-testid="kit-install">
        {busy ? words.kit.installing : words.kit.install}
      </Btn>
      <span className="ahk-dock-count" data-testid="kit-count">
        {words.kit.picked(picked.length)}
      </span>
      {reading ? <span className="ahk-note">{words.loading}</span> : null}
      {skipping ? (
        <span className="ahk-note" data-testid="kit-will-skip">
          {words.kit.skipping(skipping)}
        </span>
      ) : null}
      {picked.length ? (
        <button type="button" className="ahk-rowbtn" onClick={seeFiles} data-testid="kit-see-files">
          {words.kit.seeFiles}
        </button>
      ) : null}
    </Dock>
  ) : null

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
          <Btn onClick={() => choose(() => rows.filter((r) => toInstall(r.state)).map((r) => r.name))} data-testid="kit-select-missing">
            {rows.some((r) => r.state === 'unfinished') ? words.kit.selectToInstall : words.kit.selectMissing}
          </Btn>
        ) : null
      }
      dock={dock}
    >
      <div className="ahk-card">
        {!rows ? errorNotice : null}
        {!rows && !error ? <Loading>{words.loading}</Loading> : null}
        {rows ? (
          <>
            {rows.some((r) => r.state === 'changed') ? (
              <p className="ahk-note" data-testid="kit-changed-why">
                {words.kit.changedWhy}
              </p>
            ) : null}
            {/* How much of the kit is on this machine: one piece of the bar for each agent, in the order of the cards. */}
            <div className="ahk-kitsum" data-testid="kit-sum">
              <span>
                {words.kit.installed} <strong>{rows.filter((r) => !toInstall(r.state)).length}</strong> / {rows.length}
              </span>
              <span className="ahk-kitbar" aria-hidden="true">
                {rows.map((row) => (
                  <span key={row.name} data-state={row.state} />
                ))}
              </span>
            </div>
            <div className="ahk-kitgrid">
              {rows.map((row) => (
                <div key={row.name} className="ahk-kitrow" data-picked={picked.includes(row.name) ? 'true' : 'false'} data-state={row.state} data-testid={`kit-row-${row.name}`}>
                  <div className="ahk-kithead">
                    {/* The mark and the name choose the agent too: a press on them is a press on the box. */}
                    <label className="ahk-kitpick">
                      <input type="checkbox" checked={picked.includes(row.name)} onChange={(event) => toggle(row.name, event.target.checked)} aria-label={`${words.kit.select} ${row.name}`} data-testid={`kit-pick-${row.name}`} />
                      <Avatar name={row.name} />
                      <span className="ahk-kitname">{row.name}</span>
                    </label>
                    <Badge variant={STATE_TONE[row.state]} data-testid={`kit-state-${row.name}`}>
                      {words.kit[row.state]}
                    </Badge>
                  </div>
                  <span className="ahk-kitabout">{row.description}</span>
                  {row.tools.length ? (
                    <span className="ahk-kittools" data-testid={`kit-tools-${row.name}`}>
                      {row.tools.map((tool) => (
                        <span key={tool} className="ahk-chip ahk-mono">
                          {tool}
                        </span>
                      ))}
                    </span>
                  ) : null}
                  {!toInstall(row.state) ? (
                    <label className="ahk-note">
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
                    <span className="ahk-note" data-testid={`kit-hint-${row.name}`}>
                      {words.kit.unfinishedHint}
                    </span>
                  ) : null}
                  {row.tools.some((tool) => tool.startsWith('@')) ? (
                    // Its tools name one of Kiro Crew's own servers: the dashboard writes that server's launch into the file itself.
                    <span className="ahk-note" data-testid={`kit-crew-row-note-${row.name}`}>
                      {words.kit.crewRowNote}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
            <div className="ahk-plan">
              <h3 ref={filesHeading} tabIndex={-1}>
                {words.kit.preview}
              </h3>
              {!picked.length ? <Empty small>{words.kit.previewEmpty}</Empty> : null}
              {reading ? <Loading>{words.loading}</Loading> : null}
              {planned.map((file) => (
                <details key={file.name} className="ahk-planfile" data-testid={`kit-plan-${file.name}`}>
                  <summary>
                    <span className="ahk-mono">{file.path}</span> —{' '}
                    {file.exists
                      ? `${words.kit.exists}: ${skips(file) ? words.kit.willSkip : words.kit.overwrite}`
                      : file.unfinished
                        ? words.kit.willFill
                        : words.kit.willWrite}
                  </summary>
                  <MarkdownRenderer content={`\`\`\`json\n${file.content}\n\`\`\``} readOnlyCode />
                </details>
              ))}
            </div>
            {nextInResult ? null : <p className="ahk-note">{words.kit.afterInstall}</p>}
          </>
        ) : null}
      </div>
    </Screen>
  )
}
