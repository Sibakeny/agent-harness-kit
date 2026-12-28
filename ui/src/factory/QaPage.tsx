// The QA page: the form that runs QA on a target, opened by the button beside
// the heading and drawn above the list, the factory's own sign of life, and the
// list of every run, read again every five seconds. A row opens the run's own
// page (`QaDetail`).

import { Btn } from '@kirocrew/app-sdk/ui'
import { useState } from 'react'
import type { QaList as QaListAnswer } from '../factoryTypes'
import { Failure, Loading, Screen } from '../Screen'
import { clock, type Words } from '../words'
import type { FactoryClient } from './api'
import { NotRunning, said, useEvery, useInOrder, useSettings, useStatus } from './parts'
import { QaForm } from './QaForm'
import { QaList } from './QaList'
import { FactoryPulse, filledQa } from './qaParts'
import type { FactoryWords } from './words'

export interface QaPageProps {
  client: FactoryClient
  words: FactoryWords
  base: Words
  /** Read while the page is the one on screen. */
  shown: boolean
  onOpen: (id: string) => void
  /** Open the factory status page. */
  onStatus: () => void
}

/** The id of the form's box, for the button that opens it. */
const FORM = 'ahk-f-qa-form'

export function QaPage({ client, words, base, shown, onOpen, onStatus }: QaPageProps) {
  const [list, setList] = useState<QaListAnswer | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  // The form is opened by its button and kept, with what was typed, while it is closed. `openings` counts the openings.
  const [formOpen, setFormOpen] = useState(false)
  const [openings, setOpenings] = useState(0)
  const begin = useInOrder()

  const read = async () => {
    const lands = begin()
    setBusy(true)
    try {
      const next = await client.qa()
      if (!lands()) return
      setList({ ...next, runs: (next.runs ?? []).map(filledQa) })
      setThrown(null)
    } catch (error) {
      if (lands()) setThrown(error ?? new Error('unknown'))
    } finally {
      setBusy(false)
    }
  }
  useEvery(shown, read, [client])
  const status = useStatus(client, shown)
  // For the name of the label that asks for QA, said only where there is no run yet.
  const settings = useSettings(client, shown && list?.runs.length === 0)

  const toggle = () => {
    if (!formOpen) setOpenings((before) => before + 1)
    setFormOpen((before) => !before)
  }

  return (
    <Screen
      data-testid="factory-qa"
      title={words.qa.heading}
      intro={words.qa.intro}
      actions={
        <>
          <Btn onClick={() => void read()} busy={busy} data-testid="factory-qa-reload">
            {base.reload}
          </Btn>
          <Btn primary onClick={toggle} aria-expanded={formOpen} aria-controls={FORM} data-testid="factory-qa-run">
            {words.qa.formHeading}
          </Btn>
        </>
      }
      supplement={
        list ? (
          <p className="ahk-note" data-testid="factory-qa-refreshed">
            {words.list.refreshed(clock(list.now, base))} · {words.list.autoRefresh}
          </p>
        ) : null
      }
    >
      <NotRunning status={status} words={words} onStatus={onStatus} />
      <FactoryPulse status={status} now={list?.now ?? null} words={words} base={base} testId="factory-qa-pulse" banner />
      {/* The form stays drawn once opened, so a half-typed target is there when it is opened again. */}
      {openings > 0 ? (
        <div id={FORM} hidden={!formOpen} data-testid="factory-qa-form-box">
          <QaForm client={client} words={words} base={base} shown={shown && formOpen} status={status} onOpen={onOpen} onStatus={onStatus} focusField={openings} />
        </div>
      ) : null}
      <div className="ahk-card">
        <h3 className="ahk-f-qa-heading">{words.qa.listHeading}</h3>
        {thrown ? <Failure data-testid="factory-qa-error">{said(thrown, words, base)}</Failure> : null}
        {!list && !thrown ? <Loading>{base.loading}</Loading> : null}
        {list ? <QaList list={list} words={words} base={base} qaLabel={settings?.labels?.qa_trigger || null} onOpen={onOpen} /> : null}
      </div>
    </Screen>
  )
}
