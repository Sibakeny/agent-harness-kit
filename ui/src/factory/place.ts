// Where the person is in the factory: the page shown, and the request or the
// QA run that is open. `App` holds it, so the nav and the factory's screen
// follow one place. It goes into neither the address nor the browser's
// storage: a request's id is nothing to leave there.

import { useMemo, useState } from 'react'

/** The factory's pages that the nav names, in its order (docs/factory.md, section 17.10: QA after "new request"). */
export const PAGES = ['list', 'create', 'qa', 'settings', 'status'] as const
export type Page = (typeof PAGES)[number]

/** The pages opened from another page, with the id of what they show: a request from the list, a QA run from the QA page. */
export type Opened = 'detail' | 'qa-detail'

interface Where {
  /** The page shown. `detail` is one request, `qa-detail` one QA run, each opened from another page. */
  page: Page | Opened
  /** The request or the QA run that `detail` or `qa-detail` shows. */
  opened: string | null
  /** Counts the moves by a button inside a page. That button goes away with its page, so the focus has to move on. */
  jumps: number
}

export interface FactoryPlace extends Where {
  /** From the nav: it stays, and so does the focus. */
  go: (page: Page) => void
  /** From a button inside a page. */
  jump: (page: Page) => void
  /** From a button inside a page, to one request. */
  open: (id: string) => void
  /** From a button inside a page, to one QA run. */
  openQa: (id: string) => void
}

/** The page of the nav an opened page belongs to: the mark in the nav stays on it. */
export const navPageOf = (page: Page | Opened): Page => (page === 'detail' ? 'list' : page === 'qa-detail' ? 'qa' : page)

export function useFactoryPlace(): FactoryPlace {
  const [where, setWhere] = useState<Where>({ page: 'list', opened: null, jumps: 0 })
  const moves = useMemo(
    () => ({
      go: (page: Page) => setWhere((before) => ({ ...before, page })),
      jump: (page: Page) => setWhere((before) => ({ ...before, page, jumps: before.jumps + 1 })),
      open: (id: string) => setWhere((before) => ({ page: 'detail', opened: id, jumps: before.jumps + 1 })),
      openQa: (id: string) => setWhere((before) => ({ page: 'qa-detail', opened: id, jumps: before.jumps + 1 })),
    }),
    [],
  )
  return { ...where, ...moves }
}
