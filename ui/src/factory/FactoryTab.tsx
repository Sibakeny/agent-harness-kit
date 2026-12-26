// The factory's screen: its pages, one at a time. The list opens a request's
// detail, the QA page a run's; each goes back to where it came from. Which one
// is shown is held by the page around it (`place.ts`), whose nav names the five:
//
//   <FactoryTab client={factoryClient(api)} approvals={approvalsClient(api)} place={useFactoryPlace()} useWords={useWords} shown={view === 'factory'} />

import { useEffect, useRef, useState } from 'react'
import type { Words } from '../words'
import type { FactoryClient } from './api'
import type { ApprovalsClient } from './approvals'
import { FactoryCreate } from './FactoryCreate'
import { FactoryDetail } from './FactoryDetail'
import { FactoryList } from './FactoryList'
import { FactorySettings } from './FactorySettings'
import { FactoryStatus } from './FactoryStatus'
import type { FactoryPlace } from './place'
import { QaDetail } from './QaDetail'
import { QaPage } from './QaPage'
import { FACTORY_NARROW_STYLES, FACTORY_STYLES } from './styles'
import { factoryWordsFor } from './words'

export interface FactoryTabProps {
  client: FactoryClient
  /** Null on a Kiro Crew too old for it. */
  approvals?: ApprovalsClient | null
  /** Which page is shown, and the ways to another. */
  place: FactoryPlace
  /** The page's own words hook: the factory's table follows the same language. */
  useWords: () => Words
  /** Read while the factory is the view on screen; defaults to always. */
  shown?: boolean
}

export function FactoryTab({ client, approvals = null, place, useWords, shown = true }: FactoryTabProps) {
  const base = useWords()
  const words = factoryWordsFor(base)
  const { page, opened, jumps, jump, open, openQa } = place
  // Once opened, the create page is kept while another is shown, so a half-written request is not lost; the QA page too, for its form.
  const [created, setCreated] = useState(false)
  if (page === 'create' && !created) setCreated(true)
  const [qaSeen, setQaSeen] = useState(false)
  if (page === 'qa' && !qaSeen) setQaSeen(true)
  // The pages opened from another have a name of their own for the region, and none in the nav.
  const label = page === 'qa-detail' ? words.qa.detailHeading : words.pages[page]

  // A button inside a page leads to another and goes away with its page: the focus moves to the new one, which `App` shows from its top.
  // The nav stays, so a press there keeps the focus where it is.
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (jumps) panel.current?.focus({ preventScroll: true })
  }, [jumps])
  const status = () => jump('status')

  return (
    <div className="ahk-f-tab" data-testid="factory-tab">
      <style>{FACTORY_STYLES}</style>
      <style>{FACTORY_NARROW_STYLES}</style>
      {/* Above every page, and one element for all of them: opened on one page, it is open on the next. */}
      <details className="ahk-f-about" data-testid="factory-about">
        <summary>{words.about}</summary>
        <p>{words.intro}</p>
      </details>
      <div ref={panel} tabIndex={-1} className="ahk-f-panel" role="region" aria-label={label} data-testid="factory-panel">
        {page === 'list' ? <FactoryList client={client} words={words} base={base} shown={shown} onOpen={open} onCreate={() => jump('create')} onStatus={status} /> : null}
        {page === 'detail' && opened ? <FactoryDetail key={opened} client={client} approvals={approvals} words={words} base={base} id={opened} shown={shown} onBack={() => jump('list')} onStatus={status} /> : null}
        {created ? (
          <div hidden={page !== 'create'}>
            <FactoryCreate client={client} words={words} base={base} shown={shown && page === 'create'} onOpen={open} onStatus={status} />
          </div>
        ) : null}
        {qaSeen ? (
          <div hidden={page !== 'qa'}>
            <QaPage client={client} words={words} base={base} shown={shown && page === 'qa'} onOpen={openQa} onStatus={status} />
          </div>
        ) : null}
        {page === 'qa-detail' && opened ? <QaDetail key={opened} client={client} approvals={approvals} words={words} base={base} id={opened} shown={shown} onBack={() => jump('qa')} onStatus={status} /> : null}
        {page === 'settings' ? <FactorySettings client={client} words={words} base={base} shown={shown} onStatus={status} /> : null}
        {page === 'status' ? <FactoryStatus client={client} words={words} base={base} shown={shown} /> : null}
      </div>
    </div>
  )
}
