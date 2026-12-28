// No sentence points to a place that is not there: every sentence of the two word tables is searched for words of place
// ("above", 下の) and for tabs, which the page no longer has. The few that still point somewhere are listed with why they
// are right. One that is moved, reworded or taken away has to be looked at here again.
import { describe, expect, it } from 'vitest'
import { FACTORY_TABLES } from '../src/factory/words'
import { TABLES, type Language } from '../src/words'

/** Not 以上, 以下の, 押下の, 上限 or 上書き, which are no places. */
const PLACE: Record<Language, RegExp> = {
  ja: /右|左|(?<![以押])[上下](?:に|の|は|へ|、)|タブ/g,
  en: /\b(?:above|below)\b|\b(?:on|to|at) the (?:left|right|top|bottom)\b|\btabs?\b/gi,
}
const found = (language: Language, text: string) => [...text.matchAll(PLACE[language])].map(([word]) => word.toLowerCase())

interface Exception {
  /** The words of place in the sentence, in its order, small letters in English; empty where that language has none. */
  ja: string[]
  en: string[]
  why: string
}

const PULL = 'the pull request is linked in the same box, after this sentence'
const RUNS = 'the table "Runs" is in the history, under the box this sentence is in'
const PLAN = 'the plan is over the approve box on the same page'
const FACTORY_EXCEPTIONS: Record<string, Exception> = {
  'attention.ci_red_repeatedly.before': { ja: ['下の'], en: ['below'], why: PULL },
  'attention.merge_failed_repeatedly.before': { ja: ['下の'], en: ['below'], why: PULL },
  'attention.review_not_ready_twice.before': { ja: ['下の'], en: [], why: RUNS },
  'attention.plan_not_ready_twice.before': { ja: ['下の'], en: [], why: RUNS },
  'attention.plan_not_ready_twice.beforeFromPage': { ja: ['下の'], en: [], why: RUNS },
  'attention.plan_has_no_units.before': { ja: ['下の'], en: [], why: RUNS },
  'attention.plan_has_no_units.beforeFromPage': { ja: ['下の'], en: [], why: RUNS },
  'attention.verify_failed_repeatedly.before': { ja: ['下の'], en: [], why: RUNS },
  'attention.run_failed_repeatedly.before': { ja: ['下の'], en: [], why: RUNS },
  'attention.run_failed_repeatedly.beforeQa': { ja: ['下の'], en: [], why: RUNS },
  'attention.cost_ceiling.beforeQa': { ja: [], en: ['above'], why: 'no place of the page: the ceiling is raised above the amount that is spent' },
  'approval.allowed': { ja: ['上の'], en: ['above'], why: 'the line "Now" is over the boxes that allow a start' },
  'approval.stale': { ja: ['下は'], en: ['below'], why: 'the box that was read before comes right after this sentence' },
  'create.bodyHint': { ja: ['下に'], en: [], why: 'no place of the page: under the headings of the text the person writes' },
  'create.needWords': { ja: ['下に'], en: [], why: 'no place of the page: under the headings of the text the person writes' },
  'detail.approveNote': { ja: ['上の'], en: ['above'], why: PLAN },
  'detail.planChanged': { ja: ['上の'], en: ['above'], why: PLAN },
  'detail.textFirst': { ja: ['上に'], en: ['above'], why: PLAN },
  'status.deadNote': { ja: ['下の'], en: ['below'], why: 'the start command comes right after this sentence' },
  'status.before.care.4': { ja: ['下に'], en: ['below'], why: 'how to stop it comes after "Before you start"' },
  'status.warningsThen': { ja: ['下は'], en: ['below'], why: 'the list of the warnings comes right after this sentence' },
  'list.intro': { ja: ['上、'], en: [], why: 'the order of the rows of the list' },
}
const PAGE_EXCEPTIONS: Record<string, Exception> = {
  'spend.unreadable': { ja: ['下の'], en: ['below'], why: 'the records that could not be read are listed after what the screen shows' },
  'live.intro': { ja: ['左', '右'], en: ['on the left', 'on the right'], why: 'the two sides of the picture' },
  'live.legendEdge': { ja: ['左', '右'], en: [], why: 'the two sides of the picture' },
}

/** What a sentence is made with: one of a thing and several of it are said in different words. */
const SAMPLES: readonly unknown[][] = [[3, 4, 'x'], [1, 1, 'x']]
/** These say something else when a value is not there. */
const WITHOUT: Record<string, unknown[]> = { 'list.empty': [null], 'detail.editedAfterApproval': [null], 'now.running': ['x', 'y', ''] }

/** Every sentence of a table by its key, in each form it has. */
function sentences(value: unknown, path = ''): [string, string[]][] {
  if (typeof value === 'function') return [[path, [...SAMPLES, ...(Object.hasOwn(WITHOUT, path) ? [WITHOUT[path]] : [])].map((given) => String(value(...given)))]]
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, inner]) => sentences(inner, path ? `${path}.${key}` : key))
  return [[path, [String(value)]]]
}

describe('the words of place in the sentences', () => {
  for (const [name, tables, exceptions] of [
    ['the page', TABLES, PAGE_EXCEPTIONS],
    ['the factory', FACTORY_TABLES, FACTORY_EXCEPTIONS],
  ] as const) {
    for (const language of ['ja', 'en'] as const) {
      it(`are only the ones listed with a reason: ${name}, ${language}`, () => {
        const all = sentences(tables[language])
        expect(all.length).toBeGreaterThan(200)
        for (const [key, forms] of all) for (const text of forms) expect(found(language, text), `${key}: ${text}`).toEqual(Object.hasOwn(exceptions, key) ? exceptions[key][language] : [])
      })
    }

    it(`are listed for sentences there are, each with a reason: ${name}`, () => {
      const keys = new Set(sentences(tables.ja).map(([key]) => key))
      for (const [key, { ja, en, why }] of Object.entries(exceptions)) {
        expect(keys.has(key), key).toBe(true)
        expect(ja.length + en.length, key).toBeGreaterThan(0)
        expect(why.length, key).toBeGreaterThan(10)
      }
    })
  }

  it('are asked for in the form a sentence has without a value too', () => {
    const keys = new Set(sentences(FACTORY_TABLES.ja).map(([key]) => key))
    for (const key of Object.keys(WITHOUT)) expect(keys.has(key), key).toBe(true)
    const forms = new Map(sentences(FACTORY_TABLES.en))
    expect(forms.get('detail.editedAfterApproval')!.at(-1)).toContain('see Settings')
    expect(forms.get('now.running')!.map((text) => text.includes('started'))).toEqual([true, true, false])
  })

  it('are told from words that only look like them', () => {
    for (const text of ['0.16.1 以上の版', '以下の数', '押下の後', '上限は $20', '上書きします', '上げます', '以上、以下、押下']) expect(found('ja', text), text).toEqual([])
    for (const text of ['all rights', 'right now', 'the table', 'on the list', 'the top of it', 'a stable bottom line']) expect(found('en', text), text).toEqual([])
    expect(found('ja', '右の欄、左へ、上に、下の、上は、下へ、一番上、「キット」のタブ')).toEqual(['右', '左', '上に', '下の', '上は', '下へ', '上、', 'タブ'])
    expect(found('en', 'See above. Below, on the left, To the right, at the top, at the bottom, the Kit tab, two Tabs')).toEqual(['above', 'below', 'on the left', 'to the right', 'at the top', 'at the bottom', 'tab', 'tabs'])
  })
})
