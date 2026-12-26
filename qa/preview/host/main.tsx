// Draws the app into the page. index.html imports this and the committed page, and calls `mount`.
import { createElement, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { activeLocale, setLocale } from './sdk'

declare global {
  interface Window {
    /** For a QA role at the console or `browser.mjs eval`: switch the language or the theme without a reload. */
    __ahkPreview: { setLocale: (tag: string) => void; setTheme: (theme: string) => void; locale: () => string }
  }
}

export function mount(App: ComponentType): void {
  document.documentElement.lang = activeLocale()
  window.__ahkPreview = {
    setLocale,
    setTheme: (theme) => {
      document.documentElement.dataset.theme = theme
    },
    locale: activeLocale,
  }
  const root = document.getElementById('root')
  if (!root) throw new Error('index.html has no #root')
  createRoot(root).render(createElement(App))
}
