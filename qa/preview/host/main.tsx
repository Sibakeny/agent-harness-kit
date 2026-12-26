// Draws the app into the page. index.html imports this and the committed page, and calls `mount`.
import { createElement, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { activeLocale, setLocale } from './sdk'

declare global {
  interface Window {
    /** For a QA role at the console or `browser.mjs eval`: switch the language or the theme without a reload, and type into a field. */
    __ahkPreview: {
      setLocale: (tag: string) => void
      setTheme: (theme: string) => void
      locale: () => string
      /** The element with that `data-testid`, or null. */
      q: (testid: string) => HTMLElement | null
      click: (testid: string) => void
      type: (testid: string, text: string) => void
      /** Waits, up to `ms` (15 seconds), for the element with that id, or for a function to return something true; gives it back. */
      until: <T>(what: string | (() => T), ms?: number) => Promise<T | HTMLElement>
    }
  }
}

const q = (testid: string) => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)

function click(testid: string): void {
  const element = q(testid)
  if (!element) throw new Error(`no element with data-testid ${testid}`)
  element.click()
}

async function until<T>(what: string | (() => T), ms = 15000): Promise<T | HTMLElement> {
  const test = typeof what === 'function' ? what : () => q(what)
  const started = Date.now()
  for (;;) {
    const found = test()
    if (found) return found as T | HTMLElement
    if (Date.now() - started > ms) throw new Error(typeof what === 'string' ? `timed out waiting for ${what}` : 'timed out waiting for the condition')
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

/**
 * Type into the field with this `data-testid`, as a person would: React ignores a `.value` set from outside, so the
 * value goes through the element's own setter and an `input` event (a `change` event for a select) follows.
 */
function type(testid: string, text: string): void {
  const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[data-testid="${testid}"]`)
  if (!field) throw new Error(`no element with data-testid ${testid}`)
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  field.focus()
  Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, text)
  field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
}

export function mount(App: ComponentType): void {
  document.documentElement.lang = activeLocale()
  window.__ahkPreview = {
    setLocale,
    setTheme: (theme) => {
      document.documentElement.dataset.theme = theme
    },
    locale: activeLocale,
    q,
    click,
    type,
    until,
  }
  const root = document.getElementById('root')
  if (!root) throw new Error('index.html has no #root')
  createRoot(root).render(createElement(App))
}
