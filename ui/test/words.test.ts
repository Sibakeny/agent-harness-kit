/// <reference types="vite/client" />
// The page speaks Japanese and English, and every sentence lives in one file (NFR4).
import { describe, expect, it } from 'vitest'
import { TABLES, clock, currentWords, languageOf, when } from '../src/words'
import { setLocale } from './sdk-stub'

const JAPANESE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef\u3000-\u303f]/

/** Every leaf of a table as `path -> text`; a sentence with a blank in it is asked with sample values. */
function leaves(value: unknown, path = ''): Map<string, string> {
  const out = new Map<string, string>()
  if (typeof value === 'function') out.set(`${path}()`, String((value as (...given: unknown[]) => unknown)(3, 4)))
  else if (value && typeof value === 'object') for (const [key, inner] of Object.entries(value)) for (const [where, text] of leaves(inner, path ? `${path}.${key}` : key)) out.set(where, text)
  else out.set(path, String(value))
  return out
}

describe('the two word tables', () => {
  const ja = leaves(TABLES.ja)
  const en = leaves(TABLES.en)

  it('have exactly the same keys, sentence for sentence', () => {
    expect([...en.keys()].sort()).toEqual([...ja.keys()].sort())
    expect(ja.size).toBeGreaterThan(100) // the walk reached the sentences, not just the top level
  })

  it('have no empty sentence', () => {
    for (const table of [ja, en]) for (const [where, text] of table) expect(text.trim(), where).not.toBe('')
  })

  it('keep Japanese out of the English table, and the Japanese table is in Japanese', () => {
    for (const [where, text] of en) expect(JAPANESE.test(text), `${where}: ${text}`).toBe(false)
    const japanese = [...ja.values()].filter((text) => JAPANESE.test(text)).length
    expect(japanese).toBeGreaterThan(ja.size * 0.9) // all but names such as "Agent Harness Kit" and the locale tag
    expect(en.get('tabs.live')).toBe('Now')
    expect(ja.get('tabs.live')).toBe('いま')
  })

  it('put the values a sentence is asked with into the sentence', () => {
    expect(TABLES.ja.live.hidden(17)).toContain('17')
    expect(TABLES.en.live.hidden(17)).toContain('17')
    expect(TABLES.en.live.intro(2)).toContain('2 seconds')
    expect(TABLES.ja.live.intro(2)).toContain('2 秒')
    expect(TABLES.en.detail.tagRemove('chores')).toBe('Remove chores')
  })
})

describe('no sentence outside words.ts', () => {
  it('finds no Japanese character in any other source file, comments aside', () => {
    // Every source file of the page, as text.
    const sources = import.meta.glob<string>('../src/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })
    const files = Object.keys(sources).filter((path) => !path.endsWith('/words.ts'))
    expect(files).toContain('../src/App.tsx')
    expect(files).toContain('../src/LiveGraph.tsx')
    expect(files.length).toBeGreaterThanOrEqual(10)
    for (const path of files) {
      const code = sources[path].replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      expect(code.length, path).toBeGreaterThan(50)
      const found = code.split('\n').filter((line) => JAPANESE.test(line))
      expect(found, path).toEqual([])
    }
    expect(JAPANESE.test(sources['../src/words.ts'])).toBe(true) // the check can see Japanese where it is
  })
})

describe('choosing the language', () => {
  it('is Japanese for a tag that starts with ja and English for everything else', () => {
    expect(['ja', 'ja-JP', 'JA', ' ja_JP '].map(languageOf)).toEqual(['ja', 'ja', 'ja', 'ja'])
    expect(['en', 'en-GB', 'fr', 'zh-CN', '', 'jv'].map(languageOf)).toEqual(['en', 'en', 'en', 'en', 'en', 'en'])
  })

  it('follows the dashboard, and the browser when the dashboard does not say', () => {
    setLocale('en-US')
    expect(currentWords()).toBe(TABLES.en)
    setLocale('ja')
    expect(currentWords()).toBe(TABLES.ja)
    setLocale('') // an older dashboard: no language of its own
    const browser = Object.getOwnPropertyDescriptor(Navigator.prototype, 'language')!
    try {
      Object.defineProperty(Navigator.prototype, 'language', { configurable: true, get: () => 'ja-JP' })
      expect(currentWords()).toBe(TABLES.ja)
      Object.defineProperty(Navigator.prototype, 'language', { configurable: true, get: () => 'de-DE' })
      expect(currentWords()).toBe(TABLES.en)
    } finally {
      Object.defineProperty(Navigator.prototype, 'language', browser)
    }
  })

  it('says times in that language, and says "never" for no time', () => {
    setLocale('en')
    expect(when(null, TABLES.en)).toBe('Never')
    expect(when('2026-12-17T12:00:00Z', TABLES.en)).toMatch(/Dec 17, 2026/)
    expect(clock('2026-12-17T12:00:05Z', TABLES.en)).toMatch(/:00:05/)
    setLocale('ja')
    expect(when(undefined, TABLES.ja)).toBe('まだ一度も')
    expect(when('2026-12-17T12:00:00Z', TABLES.ja)).toMatch(/2026\/12\/17/)
    expect(when('not a time', TABLES.ja)).toBe('not a time')
    expect(clock('', TABLES.ja)).toBe('')
  })
})
