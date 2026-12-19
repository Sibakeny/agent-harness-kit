// Runs before every test file. jsdom has no `matchMedia`; a test that wants
// reduced motion replaces this with its own answer.
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import { setApi, setAppInfo, setLocale } from './sdk-stub'

if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList
}

afterEach(() => {
  cleanup()
  setApi(null)
  setLocale('ja') // each test starts in Japanese; one that wants English says so
  setAppInfo(true) // and on a dashboard that says the app's version; one that wants an older dashboard says so
  window.localStorage.clear()
})
