// A new request from the page, with no issue: a title, a body that starts with
// the headings the intake role reads, and the factory's repository, asked for
// only while the factory has none. Sending writes an action; the box then waits for the factory to
// take it and says the result.
//
// The form is the card itself, and its last part is the bar that stays in sight with the button and what is wrong with
// the form. The line that the factory is not running stands outside: its button must never be one that sends the form.

import { Btn } from '@kirocrew/app-sdk/ui'
import { useEffect, useState, type FormEvent } from 'react'
import type { Action, Outcome } from '../factoryTypes'
import { Failure, Screen } from '../Screen'
import type { Words } from '../words'
import { MAX_SENT_BYTES, sentBytes, type FactoryClient } from './api'
import { FormDock, NotRunning, said, startNoteId, StartPermissionNote, useFormFocus, useStatus, Waiting, wrongBy } from './parts'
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

/** The ids that tie a heading to its group, a field to its name, and a field that is wrong to the sentence that says how. */
const REQUEST = 'ahk-f-create-request'
const REPO = 'ahk-f-create-repo'
const REPO_FIELD = 'ahk-f-create-repo-field'
const MISSING = 'ahk-f-create-missing'
const TOO_BIG = 'ahk-f-create-too-big'
/** The field each of these sentences is about. */
const FIELD_OF = { needTitle: 'title', needBody: 'body', needWords: 'body', needRepo: 'repo', needRepoForm: 'repo' } as const
type Missing = keyof typeof FIELD_OF

/** Whether nothing was written under the headings the body starts with. */
const onlyHeadings = (body: string, template: string) => body.replace(/\s+/g, '') === template.replace(/\s+/g, '')

export function FactoryCreate({ client, words, base, shown, onOpen, onStatus }: FactoryCreateProps) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState(words.create.template)
  const [repo, setRepo] = useState('')
  // The settings' own repository: null until read, empty for a factory that never ran.
  const [settingsRepo, setSettingsRepo] = useState<string | null>(null)
  // What is wrong with the form, as the key of the sentence; what was thrown by the backend.
  const [missing, setMissing] = useState<Missing | null>(null)
  // The field that sentence is about, until something is typed in it. The sentence stays: it says what to write.
  const [wrong, setWrong] = useState<(typeof FIELD_OF)[Missing] | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  // Why the settings could not be read, said before anything is typed: the same will meet what is sent.
  const [unread, setUnread] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [action, setAction] = useState<Action | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null | undefined>(undefined)
  const status = useStatus(client, shown)
  const focus = useFormFocus()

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
    // Enter in a field sends the form as the button does, also while the button is at work.
    if (busy) return
    setThrown(null)
    const found: Missing | null = !title.trim()
      ? 'needTitle'
      : !body.trim()
        ? 'needBody'
        : onlyHeadings(body, words.create.template)
          ? 'needWords'
          : !whole.repo
            ? 'needRepo'
            : !isRepo(whole.repo)
              ? 'needRepoForm'
              : null
    setMissing(found)
    setWrong(found && FIELD_OF[found])
    // That it is too big is said above the button for as long as it is so.
    if (found || over > 0) return focus.refused()
    setBusy(true)
    try {
      const accepted = await client.create(whole)
      setAction(accepted.action)
      setOutcome(undefined)
      focus.sent()
    } catch (error) {
      setThrown(error ?? new Error('unknown'))
    } finally {
      setBusy(false)
    }
  }

  const mended = (field: typeof wrong) => setWrong((before) => (before === field ? null : before))

  const another = () => {
    setAction(null)
    setOutcome(undefined)
    setTitle('')
    setBody(words.create.template)
  }

  const unreadNotice = unread ? <Failure data-testid="factory-create-unread">{said(unread, words, base)}</Failure> : null

  return (
    <Screen data-testid="factory-create" title={words.create.heading} intro={words.create.intro}>
      {/* Once something is sent, the waiting box says the same of it. */}
      {action ? null : <NotRunning status={status} words={words} onStatus={onStatus} />}
      {action ? (
        <div className="ahk-card" ref={focus.card} tabIndex={-1}>
          {unreadNotice}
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
        </div>
      ) : (
        <form className="ahk-card" ref={focus.form} onSubmit={(event) => void send(event)} data-testid="factory-create-form">
          {unreadNotice}
          <div className="ahk-f-group" role="group" aria-labelledby={REQUEST}>
            <h3 id={REQUEST}>{words.create.groupRequest}</h3>
            <label className="ahk-field">
              {words.create.title}
              <input
                type="text"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value)
                  mended('title')
                }}
                {...wrongBy(wrong === 'title' && MISSING)}
                data-testid="factory-create-title"
              />
              <span className="ahk-note">{words.create.titleHint}</span>
            </label>
            <label className="ahk-field">
              {words.create.body}
              <textarea
                value={body}
                onChange={(event) => {
                  setBody(event.target.value)
                  mended('body')
                }}
                rows={14}
                {...wrongBy(wrong === 'body' && MISSING, over > 0 && TOO_BIG)}
                data-testid="factory-create-body"
              />
              <span className="ahk-note">
                {words.create.bodyHint} <span data-testid="factory-create-size">{words.create.size(inKb(size), inKb(MAX_SENT_BYTES))}</span>
              </span>
            </label>
          </div>
          {/* The heading is the name of the field too, so that it is said once. */}
          <div className="ahk-f-group" role="group" aria-labelledby={REPO}>
            <h3 id={REPO}>{settingsRepo ? words.create.repo : <label htmlFor={REPO_FIELD}>{words.create.repo}</label>}</h3>
            <div className="ahk-field">
              {settingsRepo ? (
                <span className="ahk-mono ahk-f-fixed" data-testid="factory-create-repo">
                  {settingsRepo}
                </span>
              ) : (
                <input
                  type="text"
                  id={REPO_FIELD}
                  value={repo}
                  onChange={(event) => {
                    setRepo(event.target.value)
                    mended('repo')
                  }}
                  {...wrongBy(wrong === 'repo' && MISSING)}
                  data-testid="factory-create-repo"
                />
              )}
              <span className="ahk-note">{settingsRepo ? words.create.repoHint : words.create.repoForm}</span>
            </div>
          </div>
          <StartPermissionNote status={status} words={words} where="create" />
          <FormDock
            testId="factory-create-dock"
            words={words}
            messages={[
              missing ? (
                <Failure id={MISSING} data-testid="factory-create-missing">
                  {words.create[missing]}
                </Failure>
              ) : null,
              over > 0 ? (
                <Failure id={TOO_BIG} data-testid="factory-create-too-big">
                  {words.create.tooBig(inKb(over))}
                </Failure>
              ) : null,
              thrown ? <Failure data-testid="factory-create-error">{said(thrown, words, base)}</Failure> : null,
            ]}
          >
            <Btn primary type="submit" busy={busy} aria-describedby={startNoteId(status, 'create')} data-testid="factory-create-send">
              {busy ? words.create.sending : words.create.send}
            </Btn>
          </FormDock>
        </form>
      )}
    </Screen>
  )
}
