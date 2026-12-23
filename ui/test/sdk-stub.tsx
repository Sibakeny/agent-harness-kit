// A stand-in for what the Kiro Crew dashboard gives an app at run time:
// `@kirocrew/app-sdk` and `@kirocrew/app-sdk/ui`. Only what this app uses.

import { forwardRef, useSyncExternalStore, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'

export let APP_SDK_LEVEL = 7

/** For tests: a dashboard of another SDK level. The test that sets it sets it back. */
export function setSdkLevel(level: number): void {
  APP_SDK_LEVEL = level
}

// The dashboard's language, as a newer dashboard tells it: `activeLocale()`,
// a hook that draws its caller again on a switch, and a date formatter.
let locale = 'ja'
let generation = 0
const listeners = new Set<() => void>()

/** For tests: switch the dashboard's language, as the person does in its settings. */
export function setLocale(next: string): void {
  locale = next
  generation += 1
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

export function fmtDateTime(value: Date | string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
}

/** The same shape as the dashboard's `AppApi`, so the app's client accepts it. */
export interface FakeApi {
  get<T = unknown>(path: string): Promise<T>
  post<T = unknown>(path: string, body?: unknown): Promise<T>
  patch<T = unknown>(path: string, body?: unknown): Promise<T>
}

let api: FakeApi | null = null

/** The test's own answers for the backend; `null` between tests. */
export function setApi(next: FakeApi | null): void {
  api = next
}

export function useAppApi(): FakeApi {
  if (!api) throw new Error('the test did not set an api')
  return api
}

/** What the dashboard says about the app. */
function appInfo() {
  return { name: 'agent-harness-kit', version: '9.8.7' }
}

/** A dashboard that has the hook, or an older one that lacks it. */
export let useAppInfo: typeof appInfo | undefined = appInfo

export function setAppInfo(there: boolean): void {
  useAppInfo = there ? appInfo : undefined
}

/** An HTTP failure as the dashboard's client throws it: a status and the unparsed body. */
export class FakeApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: string,
  ) {
    super(`HTTP ${status}`)
  }
}

export function ProjectPicker({ open, onSelect }: { open: boolean; onSelect: (path: string) => void }) {
  return open ? (
    <button type="button" onClick={() => onSelect('/work/picked')}>
      pick /work/picked
    </button>
  ) : null
}

export const Btn = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; danger?: boolean; busy?: boolean }>(
  function Btn({ primary, danger: _danger, busy, type = 'button', onClick, ...rest }, ref) {
    return <button ref={ref} type={type} data-primary={primary || undefined} aria-busy={busy || undefined} aria-disabled={busy || undefined} onClick={busy ? undefined : onClick} {...rest} />
  },
)

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(props, ref) {
  return <input ref={ref} {...props} />
})

export function Badge({ variant, children, ...rest }: { variant: string; children: ReactNode } & Record<string, unknown>) {
  return (
    <span data-variant={variant} {...rest}>
      {children}
    </span>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: string; actions?: ReactNode }) {
  return (
    <header>
      <h1>{title}</h1>
      {subtitle ? <p>{subtitle}</p> : null}
      {actions}
    </header>
  )
}

/** The real one draws Markdown through the dashboard's sanitizer. Here the text is shown as it is. */
export function MarkdownRenderer({ content, readOnlyCode }: { content: string; readOnlyCode?: boolean }) {
  return (
    <div data-markdown data-code={readOnlyCode ? 'copy-only' : 'runnable'}>
      {content}
    </div>
  )
}
