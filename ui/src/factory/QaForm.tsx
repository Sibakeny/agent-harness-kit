// The form that runs QA from the page: one field for the target (a pull
// request number, a tag, a branch or a commit), the plain sentence that the
// checked code runs under the owner's account, and the button. Sending writes
// an action; the box then waits for the factory to take it and says the
// result, with a button to the run the factory made.
//
// The form is a card of its own on the QA page, above the list, and its last part is the bar with the button and what is
// wrong with the form. The line that the factory is not running stands on the page, not here.

import { Btn } from '@kirocrew/app-sdk/ui'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Action, FactoryStatus, Outcome } from '../factoryTypes'
import { Failure } from '../Screen'
import type { Words } from '../words'
import type { FactoryClient } from './api'
import { FormDock, said, startNoteId, StartPermissionNote, useFormFocus, Waiting, wrongBy } from './parts'
import { checkTarget, MAX_TARGET } from './qaParts'
import type { FactoryWords } from './words'

export interface QaFormProps {
  client: FactoryClient
  words: FactoryWords
  base: Words
  /** Read while the page is the one on screen. */
  shown: boolean
  /** What the factory says of itself, read by the page around the form. */
  status: FactoryStatus | null
  /** Open the run the factory made, once it says which. */
  onOpen: (id: string) => void
  /** Open the factory status page. */
  onStatus: () => void
  /** Counts the openings by the button beside the heading: the field takes the focus on each. */
  focusField?: number
}

/** The ids that tie the heading to the form, and the field that is wrong to the sentence that says how. */
const HEADING = 'ahk-f-qa-form-heading'
const WRONG = 'ahk-f-qa-wrong'

export function QaForm({ client, words, base, shown, status, onOpen, onStatus, focusField = 0 }: QaFormProps) {
  const [target, setTarget] = useState('')
  // What is wrong with the form, as the key of the sentence; the mark on the field stays until something is typed.
  const [missing, setMissing] = useState<'needTarget' | 'badTarget' | null>(null)
  const [wrong, setWrong] = useState(false)
  const [thrown, setThrown] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [action, setAction] = useState<Action | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null | undefined>(undefined)
  const focus = useFormFocus()
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (focusField) field.current?.focus()
  }, [focusField])

  const send = async (event: FormEvent) => {
    event.preventDefault()
    // Enter in the field sends the form as the button does, also while the button is at work.
    if (busy) return
    setThrown(null)
    const whole = target.trim()
    const found = checkTarget(whole)
    setMissing(found)
    setWrong(found !== null)
    if (found) return focus.refused()
    setBusy(true)
    try {
      const accepted = await client.qaCreate({ target: whole })
      setAction(accepted.action)
      setOutcome(undefined)
      focus.sent()
    } catch (error) {
      setThrown(error ?? new Error('unknown'))
    } finally {
      setBusy(false)
    }
  }

  const another = () => {
    setAction(null)
    setOutcome(undefined)
    setTarget('')
  }

  if (action) {
    return (
      <div className="ahk-card" ref={focus.card} tabIndex={-1} data-testid="factory-qa-form">
        <h3 id={HEADING} className="ahk-f-qa-heading">
          {words.qa.formHeading}
        </h3>
        <Waiting client={client} action={action} words={words} base={base} shown={shown} onStatus={onStatus} onSettled={setOutcome}>
          {outcome !== undefined ? (
            <div className="ahk-foot">
              {outcome?.ok && outcome.qa_run_id ? (
                <Btn primary onClick={() => onOpen(outcome.qa_run_id!)} data-testid="factory-qa-form-open">
                  {words.qa.openNew}
                </Btn>
              ) : null}
              <Btn onClick={another} data-testid="factory-qa-form-another">
                {words.qa.another}
              </Btn>
            </div>
          ) : null}
        </Waiting>
        {/* The first roles ask right after this. Outside the box: what is in it is read out each time it changes. */}
        <StartPermissionNote status={status} words={words} where="qa" />
      </div>
    )
  }

  return (
    <form className="ahk-card" ref={focus.form} onSubmit={(event) => void send(event)} aria-labelledby={HEADING} data-testid="factory-qa-form">
      <h3 id={HEADING} className="ahk-f-qa-heading">
        {words.qa.formHeading}
      </h3>
      <label className="ahk-field">
        {words.qa.target}
        <input
          ref={field}
          type="text"
          value={target}
          maxLength={MAX_TARGET}
          onChange={(event) => {
            setTarget(event.target.value)
            setWrong(false)
          }}
          {...wrongBy(wrong && WRONG)}
          data-testid="factory-qa-target"
        />
        <span className="ahk-note">{words.qa.targetHint}</span>
      </label>
      <p className="ahk-note" data-testid="factory-qa-form-writes-nothing">
        {words.qa.pageWritesNothing}
      </p>
      {/* Said plainly, before the button, every time: it is the one thing the form has to make sure the person knows. */}
      <p className="ahk-notice ahk-f-qa-owner" role="note" data-testid="factory-qa-runs-as-owner">
        {words.qa.runsAsOwner}
      </p>
      <StartPermissionNote status={status} words={words} where="qa" />
      <FormDock
        testId="factory-qa-form-dock"
        words={words}
        messages={[
          missing ? (
            <Failure id={WRONG} data-testid="factory-qa-form-missing">
              {words.qa[missing]}
            </Failure>
          ) : null,
          thrown ? <Failure data-testid="factory-qa-form-error">{said(thrown, words, base)}</Failure> : null,
        ]}
      >
        <Btn primary type="submit" busy={busy} aria-describedby={startNoteId(status, 'qa')} data-testid="factory-qa-send">
          {busy ? words.qa.sending : words.qa.run}
        </Btn>
      </FormDock>
    </form>
  )
}
