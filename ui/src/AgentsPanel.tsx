// The agents and the one that was chosen. On a wide page the detail stays beside the list; on a narrow one it takes the
// list's place, and a button leads back. Both stay drawn and are only hidden (NARROW_STYLES), so the filters and a
// half-written change are there on the way back.

import { Btn } from '@kirocrew/app-sdk/ui'
import { useEffect, useRef, useState } from 'react'
import { AgentDetail } from './AgentDetail'
import { AgentList } from './AgentList'
import type { Client } from './api'
import { Empty } from './Screen'
import type { AgentRow, Inventory } from './types'
import { useWords } from './words'

export interface AgentsPanelProps {
  client: Client
  inventory: Inventory
  project: string
  selected: AgentRow | null
  /** How often an agent was opened, the same one again included. Only a rise of it moves the focus: `selected` is also replaced when the list is read again. */
  opens: number
  onOpen: (row: AgentRow) => void
  onSaved: () => void
  onTags: (tags: string[]) => void
}

export function AgentsPanel({ client, inventory, project, selected, opens, onOpen, onSaved, onTags }: AgentsPanelProps) {
  const words = useWords()
  const list = useRef<HTMLDivElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  // The opening the person went back from. A new object for each press, so that a second press leads back as well.
  const [left, setLeft] = useState<{ open: number } | null>(null)
  const show = selected && left?.open !== opens ? 'detail' : 'list'

  // After the page has gone to its top for a new view (a layout effect of `App`), or that would undo the move below.
  // When the panel is drawn for the first time nothing is chosen, and there is no heading to go to.
  useEffect(() => {
    const title = heading.current
    if (!title || !pane.current) return
    // The browser's own scrolling could move the dashboard around the page too: what has to move is moved here.
    title.focus({ preventScroll: true })
    title.closest('.ahk-card')!.scrollTop = 0
    const page = pane.current.closest('.ahk-page')
    // Beside the list the detail is in sight already. Where it does not stay there, on a narrow page or a low one, the page goes to it.
    if (page && getComputedStyle(pane.current).position !== 'sticky') page.scrollTop += pane.current.getBoundingClientRect().top - page.getBoundingClientRect().top
  }, [opens])

  // After drawing: until then the list may be hidden, and what is hidden takes no focus.
  useEffect(() => {
    if (!left) return
    const row = list.current?.querySelector<HTMLElement>('.ahk-rowbtn[aria-current="true"]')
    // The filters may have taken the row away. They are what brings it back.
    ;(row ?? list.current?.querySelector('select'))?.focus()
  }, [left])

  return (
    <div className="ahk-layout ahk-agents" data-show={show} data-testid="agents-panel">
      <AgentList ref={list} rows={inventory.agents} problems={inventory.problems} project={project} selected={selected} onSelect={onOpen} />
      {selected || inventory.agents.length ? (
        <div className="ahk-agentpane" ref={pane}>
          {selected ? (
            <>
              <div className="ahk-agentback">
                <Btn onClick={() => setLeft({ open: opens })} data-testid="agent-back">
                  {words.detail.back}
                </Btn>
              </div>
              <AgentDetail key={`${selected.origin}:${selected.path || selected.name}`} client={client} row={selected} project={project} headingRef={heading} onSaved={onSaved} onTags={onTags} />
            </>
          ) : (
            <Empty data-testid="agent-unselected">{words.list.pickOne}</Empty>
          )}
        </div>
      ) : null}
    </div>
  )
}
