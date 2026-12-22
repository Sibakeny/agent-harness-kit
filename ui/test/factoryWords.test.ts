/// <reference types="vite/client" />
// The factory's pages speak Japanese and English from one file, as the page does.
import { describe, expect, it } from 'vitest'
import { FACTORY_TABLES, factoryWordsFor, nameOf, startCommand } from '../src/factory/words'
import { ATTENTION_REASONS, EVENT_KINDS, MERGE_METHODS, OUTCOME_CODES, REQUEST_STATES, RUN_STATUSES, STAGES, TOKEN_SOURCES, UNIT_KINDS, UNIT_STATES, WARNINGS } from '../src/factoryTypes'
import { TABLES } from '../src/words'

const JAPANESE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef\u3000-\u303f]/

/** Every leaf of a table as `path -> text`; a sentence with a blank in it is asked with sample values. */
function leaves(value: unknown, path = ''): Map<string, string> {
  const out = new Map<string, string>()
  if (typeof value === 'function') out.set(`${path}()`, String((value as (...given: unknown[]) => unknown)(3, 4, 'x')))
  else if (value && typeof value === 'object') for (const [key, inner] of Object.entries(value)) for (const [where, text] of leaves(inner, path ? `${path}.${key}` : key)) out.set(where, text)
  else out.set(path, String(value))
  return out
}

describe('the two factory word tables', () => {
  const ja = leaves(FACTORY_TABLES.ja)
  const en = leaves(FACTORY_TABLES.en)

  it('have exactly the same keys, sentence for sentence', () => {
    expect([...en.keys()].sort()).toEqual([...ja.keys()].sort())
    expect(ja.size).toBeGreaterThan(250)
  })

  it('have no empty sentence', () => {
    for (const table of [ja, en]) for (const [where, text] of table) expect(text.trim(), where).not.toBe('')
  })

  it('keep Japanese out of the English table, and the Japanese table is in Japanese', () => {
    for (const [where, text] of en) expect(JAPANESE.test(text), `${where}: ${text}`).toBe(false)
    const japanese = [...ja.values()].filter((text) => JAPANESE.test(text)).length
    // All but the names that are the same in both: the start command, the body template, the role names, a bare number.
    expect(japanese).toBeGreaterThan(ja.size * 0.9)
    expect(en.get('pages.list')).toBe('Requests')
    expect(ja.get('pages.list')).toBe('依頼の一覧')
  })

  it('have a word for every name the types list', () => {
    for (const table of [FACTORY_TABLES.ja, FACTORY_TABLES.en]) {
      expect(Object.keys(table.requestState).sort()).toEqual([...REQUEST_STATES].sort())
      expect(Object.keys(table.unitState).sort()).toEqual([...UNIT_STATES].sort())
      expect(Object.keys(table.stage).sort()).toEqual([...STAGES].sort())
      expect(Object.keys(table.runStatus).sort()).toEqual([...RUN_STATUSES].sort())
      expect(Object.keys(table.eventKind).sort()).toEqual([...EVENT_KINDS].sort())
      expect(Object.keys(table.unitKind).sort()).toEqual([...UNIT_KINDS].sort())
      expect(Object.keys(table.tokenSource).sort()).toEqual([...TOKEN_SOURCES].sort())
      expect(Object.keys(table.mergeMethod).sort()).toEqual([...MERGE_METHODS].sort())
      for (const name of WARNINGS) expect(table.warnings[name], name).toBeTruthy()
      for (const code of OUTCOME_CODES) expect(table.outcomes[code], code).toBeTruthy()
      // Every reason has what happened and what to do before resuming, and the two differ.
      expect(Object.keys(table.attention).sort()).toEqual([...ATTENTION_REASONS].sort())
      for (const reason of ATTENTION_REASONS) {
        expect(table.attention[reason].what.length).toBeGreaterThan(5)
        expect(table.attention[reason].before.length).toBeGreaterThan(5)
        expect(table.attention[reason].before).not.toBe(table.attention[reason].what)
      }
    }
  })

  it('say ten roles, and that what the person approves is the plan', () => {
    expect(FACTORY_TABLES.ja.intro).toContain('10 の役')
    expect(FACTORY_TABLES.ja.intro).toContain('計画は、PR 1 本ぶんの仕事（unit）に分かれます。')
    expect(FACTORY_TABLES.en.intro).toContain('The plan is split into units, each the work of one pull request.')
    expect([1, 2].map(FACTORY_TABLES.en.hidden.count)).toEqual(['hidden characters in 1 place', 'hidden characters in 2 places'])
    expect(FACTORY_TABLES.ja.intro).toContain('あなたが承認するのは計画の 1 回だけで、PR のマージに人の承認はありません。')
    expect(FACTORY_TABLES.en.intro).toMatch(/^Ten roles /)
    expect(FACTORY_TABLES.en.intro).toContain('You approve the plan once')
  })

  it('never advise changing the approval setting: that is the owner’s choice', () => {
    for (const table of [ja, en]) for (const [where, text] of table) if (/^(attention|warnings|detail|now)\b/.test(where)) expect(text, where).not.toMatch(/\bauto\b/)
  })

  it('put the values a sentence is asked with into the sentence', () => {
    expect(FACTORY_TABLES.ja.list.issue(42)).toBe('#42')
    expect(FACTORY_TABLES.en.list.pr(101)).toBe('PR #101')
    expect(FACTORY_TABLES.en.now.running('Implement', 'ahk-developer')).toBe('Implement (ahk-developer running)')
    expect(FACTORY_TABLES.ja.now.running('実装', 'ahk-developer')).toBe('実装（ahk-developer が動作中）')
    expect(FACTORY_TABLES.en.steps.stepOf(2, 7, 'Intake')).toBe('Step 2 of 7: Intake')
    expect(FACTORY_TABLES.en.time.duration(45)).toBe('45 s')
    expect(FACTORY_TABLES.en.time.duration(1800)).toBe('30 min')
    expect(FACTORY_TABLES.ja.time.duration(5400)).toBe('1 時間 30 分')
    expect(FACTORY_TABLES.en.time.duration(7190)).toBe('2 h 0 min') // 59.8 minutes round up into the hour, never to "1 h 60 min"
    expect(FACTORY_TABLES.ja.time.duration(0)).toBe('0 秒')
    expect(FACTORY_TABLES.en.list.planned(1)).toBe('1 unit planned')
    expect(FACTORY_TABLES.en.list.planned(2)).toBe('2 units planned')
    expect(FACTORY_TABLES.en.cost.pending(1)).toBe('1 run still going')
    expect(FACTORY_TABLES.en.cost.pending(2)).toContain('2 runs')
    expect(FACTORY_TABLES.en.detail.approveNote(1)).toContain('as 1 pull request, and merges')
    expect(FACTORY_TABLES.en.detail.approveNote(2)).toContain('as 2 pull requests, in order, and merges')
  })

  it('keep the body template and the start command the same in both languages', () => {
    expect(FACTORY_TABLES.ja.create.template).toBe(FACTORY_TABLES.en.create.template)
    for (const heading of ['## What and why', '## Acceptance criteria', '## Pointers', '## Out of scope']) expect(FACTORY_TABLES.en.create.template).toContain(heading)
  })

  it('give the start command in the form the resident process takes, and only a repository in it', () => {
    const app = '~/.kiro/crew/apps/agent-harness-kit'
    expect(startCommand('Some-Org/some.app_1')).toBe(`cd ${app}/backend && python3 -m factory.resident --data ${app}/data --repo Some-Org/some.app_1`)
    // The form the backend takes: an owner of a company's own GitHub can have these.
    for (const repo of ['a_company/b', 'a.b/c_d', 'a/b.c-d']) expect(startCommand(repo)).toMatch(new RegExp(` --repo ${repo.replaceAll('.', '\\.')}$`))
    // It is pasted into a shell: nothing that is not a repository's name gets into it.
    for (const odd of [undefined, '', 'owner', 'a/b/c', 'a/b; echo x', 'a/$(x)', '-x/y', 'a/-b', 'a/b\nc', 'a/b\n', `a/${'b'.repeat(101)}`]) expect(startCommand(odd), odd).toMatch(/--repo owner\/name$/)
  })

  it('follow the language of the page’s own table', () => {
    expect(factoryWordsFor(TABLES.ja)).toBe(FACTORY_TABLES.ja)
    expect(factoryWordsFor(TABLES.en)).toBe(FACTORY_TABLES.en)
  })

  it('show a name the table lacks as it is, and never a prototype property', () => {
    expect(nameOf(FACTORY_TABLES.en.requestState, 'building')).toBe('Building')
    expect(nameOf(FACTORY_TABLES.en.requestState, 'paused_by_newer_backend')).toBe('paused_by_newer_backend')
    expect(nameOf(FACTORY_TABLES.en.requestState, 'constructor')).toBe('constructor')
  })
})

describe('no sentence outside factory/words.ts', () => {
  it('finds no Japanese character in any other factory source file, comments aside', () => {
    const sources = import.meta.glob<string>('../src/factory/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })
    const files = Object.keys(sources).filter((path) => !path.endsWith('/words.ts'))
    for (const name of ['FactoryTab.tsx', 'FactoryList.tsx', 'FactoryCreate.tsx', 'FactoryDetail.tsx', 'FactorySettings.tsx', 'FactoryStatus.tsx', 'FactoryText.tsx', 'api.ts']) expect(files).toContain(`../src/factory/${name}`)
    for (const path of files) {
      const code = sources[path].replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      expect(code.length, path).toBeGreaterThan(50)
      expect(code.split('\n').filter((line) => JAPANESE.test(line)), path).toEqual([])
    }
    expect(JAPANESE.test(sources['../src/factory/words.ts'])).toBe(true)
  })

  it('finds no machine path, e-mail address or token in the factory sources', () => {
    const sources = import.meta.glob<string>('../src/factory/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })
    for (const [path, code] of Object.entries(sources)) {
      expect(code, path).not.toMatch(/\/Users\/|\/home\/[a-z]/)
      expect(code, path).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/)
      expect(code, path).not.toMatch(/ghp_|github_pat_|sk-[A-Za-z0-9]{10}|AKIA/)
    }
  })
})
