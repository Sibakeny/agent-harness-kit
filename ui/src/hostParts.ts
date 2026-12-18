// What the dashboard may or may not give this page at run time.
//
// Parts a newer dashboard has and an older one lacks are read by name. A plain
// named import of a missing part would stop the whole page loading.

import * as sdk from '@kirocrew/app-sdk'

export function hostPart<T>(name: string): T | undefined {
  return (sdk as unknown as Record<string, T | undefined>)[name]
}

/** The language tag the page is shown in: the dashboard's own, else the browser's. Empty when neither says. */
export function localeTag(): string {
  const active = hostPart<() => unknown>('activeLocale')
  if (typeof active === 'function') {
    try {
      const tag = active()
      if (typeof tag === 'string' && tag) return tag
    } catch {
      // A host that cannot say its language: fall through to the browser's.
    }
  }
  return typeof navigator !== 'undefined' && typeof navigator.language === 'string' ? navigator.language : ''
}

const noGeneration = (): number => 0

/**
 * Draw the calling component again when the person switches the dashboard's
 * language. Whether the host has the hook does not change while a page lives,
 * so "the host's hook or nothing" is the same hook on every render.
 */
export function useLanguageChange(): void {
  const useGeneration = hostPart<() => number>('useLanguageGeneration')
  ;(typeof useGeneration === 'function' ? useGeneration : noGeneration)()
}

/** The dashboard's own date-and-time formatter, when it has one. */
export function hostDateTime(date: Date): string | null {
  const format = hostPart<(value: Date) => unknown>('fmtDateTime')
  if (typeof format !== 'function') return null
  try {
    const text = format(date)
    return typeof text === 'string' && text ? text : null
  } catch {
    return null
  }
}
