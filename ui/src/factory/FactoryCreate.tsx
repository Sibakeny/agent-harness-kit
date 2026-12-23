// A new request from the page, with no issue: a title, a body that starts with
// the headings the intake role reads, and the factory's repository, asked for
// only while the factory has none. Sending writes an action; the box then waits for the factory to
// take it and says the result.

import { Btn } from '@kirocrew/app-sdk/ui'
import { useEffect, useState, type FormEvent } from 'react'
import type { Action, Outcome } from '../factoryTypes'
import type { Words } from '../words'
import { MAX_SENT_BYTES, sentBytes, type FactoryClient } from './api'
import { NotRunning, said, startNoteId, StartPermissionNote, useStatus, Waiting } from './parts'
import { isRepo, type FactoryWords } from './words'

export interface FactoryCreateProps {
  client: FactoryClient
  words: FactoryWords
  base: Words
  /** Read while the page is the one on screen: the tab keeps this page, and what was typed, while another is shown. */
  shown: boolean
  /** Open the request the factory made, once it says which. */
  onOpen: (id: string) => void
  /** Open the factory status page. */
  onStatus: () => void
}

/** Whether nothing was written under the headings the body starts with. */
const onlyHeadings = (body: string, template: string) => body.replace(/\s+/g, '') === template.replace(/\s+/g, '')

export function FactoryCreate({ client, words, base, shown, onOpen, onStatus }: FactoryCreateProps) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState(words.create.template)
  const [repo, setRepo] = useState('')
  // The settings' own repository: null until read, empty for a factory that never ran.
  const [settingsRepo, setSettingsRepo] = useState<string | null>(null)
  // What is wrong with the form, as the key of the sentence; what was thrown by the backend.
  const [missing, setMissing] = useState<'needTitle' | 'needBody' | 'needWords' | 'needRepo' | 'needRepoForm' | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  // Why the settings could not be read, said before anything is typed: the same will meet what is sent.
  const [unread, setUnread] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [action, setAction] = useState<Action | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null | undefined>(undefined)
  const status = useStatus(client, shown)

  // The factory works on one repository and refuses a request for another, so a known one is not asked for. Read each
  // time the page is shown: the factory may have been started, and so have its repository, since the last time.
  useEffect(() => {
    if (!shown) return
    let stale = false
    client
      .settings()
      .then((settings) => {
        if (stale) return
        setSettingsRepo(settings.repo)
        setUnread(null)
      })
      .catch((error) => {
        // The field stays for the person to fill in.
        if (!stale) setUnread(error ?? new Error('unknown'))
      })
    return () => {
      stale = true
    }
  }, [client, shown])

  const whole = { title: title.trim(), body, repo: settingsRepo || repo.trim() }
  // Rounded up, so that the number shown is past the limit exactly when the backend would refuse.
  const inKb = (bytes: number) => Math.ceil(bytes / 1024)
  const size = sentBytes(whole)
  const over = size - MAX_SENT_BYTES

  const send = async (event: FormEvent) => {
    event.preventDefault()
    setThrown(null)
    if (!title.trim()) return setMissing('needTitle')
    if (!body.trim()) return setMissing('needBody')
    if (onlyHeadings(body, words.create.template)) return setMissing('needWords')
    if (!whole.repo) return setMissing('needRepo')
    if (!isRepo(whole.repo)) return setMissing('needRepoForm')
    setMissing(null)
    // Said beside the button for as long as it is so.
    if (over > 0) return
    setBusy(true)
    try {
      const accepted = await client.create(whole)
      setAction(accepted.action)
      setOutcome(undefined)
    } catch (error) {
      setThrown(error ?? new Error('unknown'))
    } finally {
      setBusy(false)
    }
  }

  const another = () => {
    setAction(null)
    setOutcome(undefined)
    setTitle('')
    setBody(words.create.template)
  }

  return (
    <div className="ahk-card" data-testid="factory-create">
      <h2>{words.create.heading}</h2>
      <p className="ahk-muted">{words.create.intro}</p>
      {/* Once something is sent, the waiting box says the same of it. */}
      {action ? null : <NotRunning status={status} words={words} onStatus={onStatus} />}
      {unread ? (
        <p className="ahk-notice" data-tone="error" role="alert" data-testid="factory-create-unread">
          {said(unread, words, base)}
        </p>
      ) : null}
      {action ? (
        <>
          <Waiting client={client} action={action} words={words} base={base} shown={shown} onStatus={onStatus} onSettled={setOutcome}>
            {outcome !== undefined ? (
              <div className="ahk-foot">
                {outcome?.ok && outcome.request_id ? (
                  <Btn primary onClick={() => onOpen(outcome.request_id!)} data-testid="factory-create-open">
                    {words.create.openNew}
                  </Btn>
                ) : null}
                <Btn onClick={another} data-testid="factory-create-another">
                  {words.create.another}
                </Btn>
              </div>
            ) : null}
          </Waiting>
          {/* The first role asks right after this. Outside the box: what is in it is read out each time it changes. */}
          <StartPermissionNote status={status} words={words} where="create" />
        </>
      ) : (
        <form onSubmit={(event) => void send(event)} data-testid="factory-create-form">
          <label className="ahk-field">
            {words.create.title}
            <input type="text" value={title} onChange={(event) => setTitle(event.target.value)} data-testid="factory-create-title" />
            <span className="ahk-note">{words.create.titleHint}</span>
          </label>
          <label className="ahk-field">
            {words.create.body}
            <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={14} data-testid="factory-create-body" />
            <span className="ahk-note">
              {words.create.bodyHint} <span data-testid="factory-create-size">{words.create.size(inKb(size), inKb(MAX_SENT_BYTES))}</span>
            </span>
          </label>
          {settingsRepo ? (
            <div className="ahk-field">
              {words.create.repo}
              <span className="ahk-mono ahk-f-fixed" data-testid="factory-create-repo">
                {settingsRepo}
              </span>
              <span className="ahk-note">{words.create.repoHint}</span>
            </div>
          ) : (
            <label className="ahk-field">
              {words.create.repo}
              <input type="text" value={repo} onChange={(event) => setRepo(event.target.value)} data-testid="factory-create-repo" />
              <span className="ahk-note">{words.create.repoForm}</span>
            </label>
          )}
          <StartPermissionNote status={status} words={words} where="create" />
          {missing ? (
            <p className="ahk-notice" data-tone="error" role="alert" data-testid="factory-create-missing">
              {words.create[missing]}
            </p>
          ) : null}
          {over > 0 ? (
            <p className="ahk-notice" data-tone="error" role="alert" data-testid="factory-create-too-big">
              {words.create.tooBig(inKb(over))}
            </p>
          ) : null}
          {thrown ? (
            <p className="ahk-notice" data-tone="error" role="alert" data-testid="factory-create-error">
              {said(thrown, words, base)}
            </p>
          ) : null}
          <div className="ahk-foot">
            <Btn primary type="submit" busy={busy} aria-describedby={startNoteId(status, 'create')} data-testid="factory-create-send">
              {busy ? words.create.sending : words.create.send}
            </Btn>
          </div>
        </form>
      )}
    </div>
  )
}
