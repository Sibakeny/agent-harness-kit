// Where the person is in the factory: the page shown, and the request that is
// open. `App` holds it, so the nav and the factory's screen follow one place.
// It goes into neither the address nor the browser's storage: a request's id
// is nothing to leave there.

import { useMemo, useState } from 'react'

/** The factory's pages that the nav names, in its order. */
export const PAGES = ['list', 'create', 'settings', 'status'] as const
export type Page = (typeof PAGES)[number]

interface Where {
  /** The page shown. `detail` is one request, opened from another page. */
  page: Page | 'detail'
  /** The request that `detail` shows. */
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
}

export function useFactoryPlace(): FactoryPlace {
  const [where, setWhere] = useState<Where>({ page: 'list', opened: null, jumps: 0 })
  const moves = useMemo(
    () => ({
      go: (page: Page) => setWhere((before) => ({ ...before, page })),
      jump: (page: Page) => setWhere((before) => ({ ...before, page, jumps: before.jumps + 1 })),
      open: (id: string) => setWhere((before) => ({ page: 'detail', opened: id, jumps: before.jumps + 1 })),
    }),
    [],
  )
  return { ...where, ...moves }
}
