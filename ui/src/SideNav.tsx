// The one nav of the page: the five views, and under the factory its own pages
// while it is open. A list of buttons, reached with Tab one after the other. At
// the left on a wide page, above the content on a narrow one (NARROW_STYLES).

import { navPageOf, PAGES, type FactoryPlace, type Page } from './factory/place'
import { Icon } from './icons'
import type { FactoryWords } from './factory/words'
import type { Words } from './words'

// The views by name only; what each is called comes from the words of the language in use.
export const VIEWS = ['live', 'factory', 'agents', 'spend', 'kit'] as const
export type View = (typeof VIEWS)[number]

export interface SideNavProps {
  words: Words
  factoryWords: FactoryWords
  view: View
  /** The factory's page, whichever view is shown. */
  page: FactoryPlace['page']
  /** How many requests wait for the person: said on the factory from every view, and nothing for none. */
  waiting: number
  onView: (view: View) => void
  onPage: (page: Page) => void
}

export function SideNav({ words, factoryWords, view, page, waiting, onView, onPage }: SideNavProps) {
  // One request is no item of its own: it belongs to the list; one QA run to the QA page.
  const at = navPageOf(page)
  return (
    <nav className="ahk-nav" aria-label={words.tabsLabel}>
      <ul>
        {VIEWS.map((name) => {
          // Only the deepest item is where the person is: while the factory is open, that is one of its pages.
          const open = name === 'factory' && view === 'factory'
          return (
            <li key={name} className={open ? 'ahk-navopen' : undefined}>
              <button type="button" id={`ahk-nav-${name}`} className="ahk-navitem" aria-current={view === name && !open ? 'page' : undefined} data-open={open || undefined} onClick={() => onView(name)} data-testid={`tab-${name}`}>
                <Icon name={name} className="ahk-icon ahk-navicon" />
                <span className="ahk-navlabel">{words.tabs[name]}</span>
                {name === 'factory' && waiting > 0 ? (
                  <>
                    {' '}
                    <span className="ahk-tabcount" data-testid="tab-factory-waiting">
                      {waiting}
                      <span className="ahk-hidden"> {words.tabWaiting}</span>
                    </span>
                  </>
                ) : null}
              </button>
              {open ? (
                <ul className="ahk-navsub" aria-label={factoryWords.pagesLabel}>
                  {/* Seen on a narrow page only, where these stand in a row of their own; a screen reader has the list's name. */}
                  <li className="ahk-navhead" aria-hidden="true">
                    {words.tabs.factory}
                  </li>
                  {PAGES.map((one) => (
                    <li key={one}>
                      <button type="button" className="ahk-navitem" aria-current={at === one ? 'page' : undefined} onClick={() => onPage(one)} data-testid={`factory-page-${one}`}>
                        {factoryWords.pages[one]}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
