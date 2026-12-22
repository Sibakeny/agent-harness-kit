// The whole text of a request or of its plan. The backend gives it out only
// when it is the one the factory recorded, with its hash; the page shows it as
// plain characters, and an approval carries the hash of the text on screen.

import { useMemo, useState } from 'react'
import { TEXT_STATUSES, type RequestText, type TextOf, type TextStatus } from '../factoryTypes'
import type { Words } from '../words'
import type { FactoryClient } from './api'
import { marked } from './marked'
import { said, useEvery, useInOrder } from './parts'
import { nameOf, type FactoryWords } from './words'

export interface TextRead {
  /** `recorded` is the only one with a text to read; `reading` and `failed` are the page's own. */
  state: TextStatus | 'reading' | 'failed'
  /** Of the text in `parts`, and never of another one: null unless `recorded`. */
  hash: string | null
  parts: { name: string; text: string; lines: number; hidden: number }[]
  /** How many characters of all parts are marked, being hidden otherwise (`marked.ts`). */
  hidden: number
  thrown: unknown
}

/** What each text is made of (`PLAN_FILES` in backend/factory/texts.py); a newer backend may add to it. */
const PARTS: Record<TextOf, readonly string[]> = { plan: ['requirements.md', 'design.md', 'design.json', 'plan.md', 'units.json'], input: ['title', 'body'] }

/** Whether every part is there to be read: an answer with a hole in it is not a text a person has seen whole. */
const isWhole = (of: TextOf, parts: Record<string, string> | undefined) => !!parts && PARTS[of].every((name) => Object.hasOwn(parts, name)) && Object.values(parts).every((part) => typeof part === 'string')

/** Lines as a person counts them: the end of the last one starts no new one. */
const linesOf = (text: string) => (text.match(/\n/g)?.length ?? 0) + (text.endsWith('\n') ? 0 : 1)

/**
 * One text, read while `on` until it is the one with the hash `wanted`, the one the request holds, and then left alone:
 * the same hash is the same text. An answer for another hash is not shown, whichever of the two is the newer; it is
 * read again. Null for `wanted` is a request that holds no such text.
 */
export function useText(client: FactoryClient, id: string, of: TextOf, wanted: string | null, on: boolean): TextRead {
  const [answer, setAnswer] = useState<{ wanted: string; text: RequestText } | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  const begin = useInOrder()
  const text = answer?.text
  const recorded = wanted !== null && text?.status === 'recorded' && text.hash === wanted
  const whole = recorded && isWhole(of, text.parts)
  useEvery(
    on && wanted !== null && !whole,
    async () => {
      const lands = begin()
      try {
        const next = await client.text(id, of)
        if (!lands()) return
        setAnswer({ wanted: wanted!, text: next })
        setThrown(null)
      } catch (error) {
        if (lands()) setThrown(error ?? new Error('unknown'))
      }
    },
    [client, id, of, wanted],
  )
  // Worked out once for a text: it can be long, and the page is drawn again every few seconds.
  const parts = useMemo(
    () =>
      whole
        ? Object.entries(text.parts).map(([name, part]) => {
            const { value, hidden } = marked(part)
            return { name, text: value, lines: linesOf(value), hidden }
          })
        : [],
    [whole, text],
  )
  const without = (state: TextRead['state']): TextRead => ({ state, hash: null, parts: [], hidden: 0, thrown })
  if (wanted === null) return without('none')
  if (whole) return { state: 'recorded', hash: wanted, parts, hidden: parts.reduce((sum, part) => sum + part.hidden, 0), thrown: null }
  if (thrown) return without('failed')
  if (recorded) return without('unreadable')
  // An answer to an earlier plan says nothing of this one.
  if (!text || answer.wanted !== wanted || text.status === 'recorded') return without('reading')
  return without(TEXT_STATUSES.includes(text.status) ? text.status : 'unreadable')
}

/** The text in its parts, each under its name, or why it cannot be shown and what to do. A part is a `pre`: characters only, no HTML and no links, and a mark for each one that is hidden. */
export function WholeText({ of, read, words, base }: { of: TextOf; read: TextRead; words: FactoryWords; base: Words }) {
  const { state, parts, thrown } = read
  const testId = `factory-text-${of}`
  if (state === 'reading') {
    return (
      <p className="ahk-muted" data-state={state} data-testid={testId}>
        {words.text.reading}
      </p>
    )
  }
  if (state !== 'recorded') {
    return (
      <p className="ahk-notice" data-tone="error" role="status" data-state={state} data-testid={testId}>
        {state === 'failed' ? `${said(thrown, words, base)} ${words.text.again}` : words.text[of][state]}
      </p>
    )
  }
  return (
    <div data-state={state} data-testid={testId}>
      {parts.map(({ name, text, lines, hidden }) => {
        const label = nameOf(words.text.parts, name)
        return (
          // The files made for a program start closed: the table of units says the same for a person. Not with a mark in them.
          <details key={name} className="ahk-planfile" open={!name.endsWith('.json') || hidden > 0} data-testid={`${testId}-${name}`}>
            <summary>
              <strong>{label}</strong>
              {name.includes('.') && label !== name ? <span className="ahk-mono ahk-f-sub"> {name}</span> : null}
              {lines > 1 ? <span className="ahk-f-sub"> {words.text.lines(lines)}</span> : null}
              {hidden ? <span className="ahk-warn"> {words.hidden.count(hidden)}</span> : null}
            </summary>
            <pre className="ahk-pre ahk-f-text" role="region" aria-label={label} tabIndex={0}>
              {text}
            </pre>
          </details>
        )
      })}
    </div>
  )
}
