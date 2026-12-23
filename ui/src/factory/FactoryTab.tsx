// The factory tab: five pages behind one row of buttons. The list opens a
// request's detail; the detail goes back to the list. App.tsx puts this in a
// tab panel with the factory client and the page's own words hook:
//
//   <FactoryTab client={factoryClient(api)} approvals={approvalsClient(api)} useWords={useWords} shown={tab === 'factory'} />

import { useEffect, useRef, useState } from 'react'
import type { Words } from '../words'
import type { FactoryClient } from './api'
import type { ApprovalsClient } from './approvals'
import { FactoryCreate } from './FactoryCreate'
import { FactoryDetail } from './FactoryDetail'
import { FactoryList } from './FactoryList'
import { FactorySettings } from './FactorySettings'
import { FactoryStatus } from './FactoryStatus'
import { FACTORY_STYLES } from './styles'
import { factoryWordsFor } from './words'

export interface FactoryTabProps {
  client: FactoryClient
  /** Null on a Kiro Crew too old for it. */
  approvals?: ApprovalsClient | null
  /** The page's own words hook: the factory's table follows the same language. */
  useWords: () => Words
  /** Read while the tab is the one on screen; defaults to always. */
  shown?: boolean
}

const PAGES = ['list', 'create', 'settings', 'status'] as const
type Page = (typeof PAGES)[number] | 'detail'

export function FactoryTab({ client, approvals = null, useWords, shown = true }: FactoryTabProps) {
  const base = useWords()
  const words = factoryWordsFor(base)
  const [page, setPage] = useState<Page>('list')
  const [opened, setOpened] = useState<string | null>(null)
  // Once opened, the create page is kept while another is shown, so a half-written request is not lost.
  const [created, setCreated] = useState(false)
  if (page === 'create' && !created) setCreated(true)

  // A button inside a page leads to another and goes away with its page: the focus moves to the new one.
  // The row of buttons stays, so a press there keeps the focus where it is.
  const panel = useRef<HTMLDivElement>(null)
  const [jumps, setJumps] = useState(0)
  useEffect(() => {
    if (jumps) panel.current?.focus()
  }, [jumps])
  const jump = (to: Page) => {
    setPage(to)
    setJumps((count) => count + 1)
  }
  const open = (id: string) => {
    setOpened(id)
    jump('detail')
  }
  const status = () => jump('status')

  return (
    <div className="ahk-f-tab" data-testid="factory-tab">
      <style>{FACTORY_STYLES}</style>
      <div className="ahk-bar">
        <div className="ahk-seg" role="group" aria-label={words.pagesLabel}>
          {PAGES.map((name) => (
            <button key={name} type="button" className="ahk-segbtn" aria-pressed={page === name || (name === 'list' && page === 'detail')} onClick={() => setPage(name)} data-testid={`factory-page-${name}`}>
              {words.pages[name]}
            </button>
          ))}
        </div>
        <span className="ahk-note ahk-grow">{words.intro}</span>
      </div>
      <div ref={panel} tabIndex={-1} className="ahk-f-panel" role="region" aria-label={words.pages[page]} data-testid="factory-panel">
        {page === 'list' ? <FactoryList client={client} words={words} base={base} shown={shown} onOpen={open} onCreate={() => jump('create')} onStatus={status} /> : null}
        {page === 'detail' && opened ? <FactoryDetail key={opened} client={client} approvals={approvals} words={words} base={base} id={opened} shown={shown} onBack={() => jump('list')} onStatus={status} /> : null}
        {created ? (
          <div hidden={page !== 'create'}>
            <FactoryCreate client={client} words={words} base={base} shown={shown && page === 'create'} onOpen={open} onStatus={status} />
          </div>
        ) : null}
        {page === 'settings' ? <FactorySettings client={client} words={words} base={base} shown={shown} onStatus={status} /> : null}
        {page === 'status' ? <FactoryStatus client={client} words={words} base={base} shown={shown} /> : null}
      </div>
    </div>
  )
}
