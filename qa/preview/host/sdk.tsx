// A stand-in for `@kirocrew/app-sdk` outside Kiro Crew: the parts this app reads (ui/src/host.d.ts).
//
// The api client calls the preview server with plain fetch; the server signs the call and forwards it to the app's
// real backend, as the dashboard's gateway does. The language comes from `?lang=` and can be switched at run time
// (`window.__ahkPreview.setLocale`). The project picker is a small dialog with a text field.
import { useState, useSyncExternalStore, type RefObject } from 'react'

const query = new URLSearchParams(window.location.search)
const html = document.documentElement

/** `?sdk=<n>` plays an older dashboard: below 7 there is no project picker, below 23 no approvals. */
export const APP_SDK_LEVEL: number = /^\d+$/.test(query.get('sdk') ?? '') ? Number(query.get('sdk')) : 23

export class AppApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`HTTP ${status}`)
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) } })
  const text = await response.text()
  if (!response.ok) throw new AppApiError(response.status, text)
  return (text ? JSON.parse(text) : null) as T
}

const api = {
  get: <T,>(path: string, init?: RequestInit) => call<T>(path, init),
  post: <T,>(path: string, body?: unknown, init?: RequestInit) => call<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}), ...init }),
  patch: <T,>(path: string, body?: unknown, init?: RequestInit) => call<T>(path, { method: 'PATCH', body: JSON.stringify(body ?? {}), ...init }),
}

export function useAppApi() {
  return api
}

/** The app's name and the version of app.json, which the server writes into the page. */
export function useAppInfo() {
  return { name: 'agent-harness-kit', version: html.dataset.appVersion || '0.0.0' }
}

// The dashboard's language: a tag, a hook that draws its caller again on a switch, and a date formatter.
let locale = query.get('lang') === 'ja' ? 'ja' : 'en'
let generation = 0
const listeners = new Set<() => void>()

export function setLocale(next: string): void {
  locale = next
  generation += 1
  html.lang = next
  for (const listener of [...listeners]) listener()
}

export function activeLocale(): string {
  return locale
}

export function useLanguageGeneration(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => generation,
  )
}

export function fmtDateTime(value: Date | string | number | null | undefined, options?: Intl.DateTimeFormatOptions): string {
  if (value === null || value === undefined) return ''
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString(locale === 'ja' ? 'ja-JP' : 'en-US', options ?? { dateStyle: 'medium', timeStyle: 'short' })
}

export interface ProjectPickerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelect: (path: string) => void
  anchorRef?: RefObject<HTMLElement | null>
  startPath?: string
}

/** The dashboard's folder picker, reduced to a field: the server names a made-up project folder to start from. */
export function ProjectPicker({ open, onOpenChange, onSelect, startPath }: ProjectPickerProps) {
  const [typed, setTyped] = useState(startPath || html.dataset.sampleProject || '')
  if (!open) return null
  const choose = (path: string) => {
    onOpenChange(false)
    onSelect(path)
  }
  return (
    <div className="kc-picker" role="dialog" aria-label="Choose a project" data-testid="preview-project-picker">
      <div className="kc-picker-box">
        <label>
          Project folder
          <input className="kc-input" value={typed} onChange={(event) => setTyped(event.target.value)} data-testid="preview-project-input" />
        </label>
        <p className="kc-picker-hint">
          Made up for the preview: <code>{html.dataset.sampleProject}</code>
        </p>
        <div className="kc-picker-actions">
          <button type="button" className="kc-btn" onClick={() => onOpenChange(false)} data-testid="preview-project-cancel">
            Cancel
          </button>
          <button type="button" className="kc-btn" data-primary="true" onClick={() => choose(typed.trim())} disabled={!typed.trim()} data-testid="preview-project-open">
            Open
          </button>
        </div>
      </div>
    </div>
  )
}
