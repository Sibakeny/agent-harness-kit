// The detail: where the request is, the approve button only while it waits for approval, the stop and what to do before resuming, the plan, the units, the runs, the events.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FactoryDetail } from '../src/factory/FactoryDetail'
import { FACTORY_TABLES } from '../src/factory/words'
import { ATTENTION_REASONS, REQUEST_STATES, type ActionList, type RequestDetail, type RequestList } from '../src/factoryTypes'
import { TABLES } from '../src/words'
import { example, fakeFactory, refusal, settledAs } from './factorySample'

const ja = FACTORY_TABLES.ja
const BUILDING = 'req-0123456789ab'
const STOPPED = 'req-00000000cafe'
const PAGE = 'req-ba9876543210'
const DONE = 'req-000000000d0e'

/** The example detail, or a list row as a detail, changed by `change`. */
function detailOf(id: string, change: (detail: RequestDetail) => void = () => undefined): RequestDetail {
  const whole = example<RequestDetail>('request-detail.json')
  const row = example<RequestList>('requests.json').requests.find((one) => one.request.id === id && (id !== BUILDING || one.request.state === 'building'))!
  const detail: RequestDetail = id === BUILDING ? whole : { now: whole.now, request: row.request, cost: row.cost, current: row.current, outcomes: [] }
  change(detail)
  return detail
}

async function show(detail: RequestDetail, over: Parameters<typeof fakeFactory>[0] = {}, lang: 'ja' | 'en' = 'ja') {
  const fake = fakeFactory({ detail: async () => detail, ...over })
  const onBack = vi.fn()
  await act(async () => {
    render(<FactoryDetail client={fake.client} words={FACTORY_TABLES[lang]} base={TABLES[lang]} id={detail.request.id} shown onBack={onBack} />)
  })
  return { ...fake, onBack }
}
const text = (id: string) => screen.getByTestId(id).textContent ?? ''

describe('FactoryDetail', () => {
  afterEach(() => vi.useRealTimers())

  it('shows a building request whole: title, source, state, steps, approval, input, plan, units, runs, events, cost', async () => {
    await show(detailOf(BUILDING))
    expect(text('factory-detail-title')).toBe("Show each request's cost on the list")
    const source = within(screen.getByTestId('factory-detail-source')).getByRole('link')
    expect(source.textContent).toContain('example-org/example-app #42')
    expect(source.getAttribute('target')).toBe('_blank')
    expect(source.getAttribute('rel')).toBe('noopener noreferrer')
    expect(text('factory-detail-state')).toBe('製作中')
    expect(screen.getByTestId('factory-detail-steps').getAttribute('aria-label')).toBe('工程: 7 段のうち 6 段目: 製作中')
    expect([...screen.getByTestId('factory-detail-steps').querySelectorAll('li')].map((li) => li.getAttribute('data-done') ?? '-')).toEqual(['true', 'true', 'true', 'true', 'true', '-', '-'])
    const detail = detailOf(BUILDING)
    // The example's `now` is a little before one unit's state_since: the page never says a negative time.
    const since = (epoch: number) => ja.time.duration(Math.max(0, Date.parse(detail.now) / 1000 - epoch))
    expect(text('factory-detail-now')).toBe(`いま: u1: CI 待ち · この状態になって ${since(detail.request.state_since)}`)
    expect(text('factory-unit-since-u1')).toContain(`この状態になって ${since(detail.request.units[0].state_since)}`)
    expect(text('factory-unit-since-u2')).toContain('まだ')
    expect(text('factory-detail-approval')).toMatch(/^maintainer が issue のラベルから、.+ に承認$/)
    expect(text('factory-detail-input')).toContain('requests/req-0123456789ab/frozen/input.md')
    expect(text('factory-detail-input')).toContain('aaaaaaa')
    expect(screen.getByTestId('factory-detail-plan').querySelectorAll('tbody tr')).toHaveLength(2)
    expect(text('factory-plan-u2')).toContain('Page: the request list')
    expect(text('factory-plan-u2')).toContain('画面')
    expect(text('factory-plan-u2')).toContain('u1') // depends on
    expect(text('factory-detail-cost')).toBe('$4.81')
    expect(screen.getByTestId('factory-detail-runs').querySelectorAll('tbody tr')).toHaveLength(9)
    expect(text('factory-run-u1:verify:1')).toContain('検査')
    expect(text('factory-run-u1:verify:1')).toContain('ahk-quality')
    expect(text('factory-run-u1:verify:1')).toContain('終了')
    expect(text('factory-run-u1:verify:1')).toContain('8 分') // 1798006601 to 1798007100
    expect(text('factory-run-u1:verify:1')).toContain('units/u1/verification.md')
    const events = screen.getByTestId('factory-detail-events').querySelectorAll('li')
    expect(events).toHaveLength(10)
    expect(events[0].textContent).toContain('PR を開いた') // newest first
    expect(events[0].textContent).toContain('工場')
    expect(events[9].textContent).toContain('依頼を記録した')
    expect(events[9].textContent).toContain('maintainer')
    expect(text('factory-detail-outcomes')).toContain('工場が受け取りました。')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    expect(screen.queryByTestId('factory-detail-attention')).toBeNull()
    expect(screen.queryByTestId('factory-detail-edited')).toBeNull()
    expect(screen.getByTestId('factory-detail-cancel')).toBeTruthy()
  })

  it('shows each unit with its steps, state and pull request in a new window, and the failure counts only when there are some', async () => {
    await show(detailOf(BUILDING, (detail) => {
      detail.request.units[0].ci_red_count = 2
    }))
    expect(text('factory-unit-state-u1')).toBe('CI 待ち')
    expect(screen.getByTestId('factory-unit-steps-u1').getAttribute('aria-label')).toBe('u1 工程: 9 段のうち 6 段目: CI 待ち')
    const link = screen.getByTestId('factory-unit-pr-link-u1')
    expect(link.textContent).toContain('PR #101')
    expect(link.getAttribute('href')).toBe('https://github.com/example-org/example-app/pull/101')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(text('factory-unit-pr-u1')).toContain('ドラフト')
    expect(text('factory-unit-pr-u1')).toContain('1111111')
    expect(text('factory-unit-pr-u1')).toContain('factory/req-0123456789ab-u1-request-store')
    expect(text('factory-unit-counts-u1')).toBe('CI 赤 2')
    expect(text('factory-unit-state-u2')).toBe('順番待ち')
    expect(text('factory-unit-pr-u2')).toContain('PR はまだありません')
    expect(screen.queryByTestId('factory-unit-counts-u2')).toBeNull()
  })

  it('offers "approve the plan" only while the request awaits approval', async () => {
    for (const state of REQUEST_STATES) {
      const detail = detailOf(BUILDING, (one) => {
        one.request.state = state
        one.request.attention = state === 'needs_attention' ? { reason: 'cost_ceiling', detail: '', since: 1, unit_id: null, resume_to: 'building', actions: ['resume', 'cancel'] } : null
      })
      const { unmount } = render(<Shown detail={detail} />)
      await act(async () => undefined)
      expect(screen.queryByTestId('factory-detail-approve') !== null, state).toBe(state === 'awaiting_approval')
      unmount()
    }
  })

  it('sends the approval, waits for the factory, then says it was taken', async () => {
    vi.useFakeTimers()
    const detail = detailOf(BUILDING, (one) => {
      one.request.state = 'awaiting_approval'
      one.request.units = []
      one.request.approval = null
    })
    let actions: ActionList = example<ActionList>('actions.json')
    const { calls } = await show(detail, { actions: async () => actions })
    expect(text('factory-detail-approve-box')).toContain('承認は人の唯一の停止点です')
    expect(text('factory-detail-approval')).toBe('まだ承認されていません。')
    expect(text('factory-detail-units-none')).toBe('承認のあとに unit ができます。')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-detail-approve'))
    })
    expect(calls.find((call) => call.name === 'approve')?.args).toEqual([BUILDING])
    expect(text('factory-waiting')).toContain('工場が受け取るまで待っています')
    expect(text('factory-waiting')).toContain('act-0000000000bb')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull() // not twice while it waits
    actions = settledAs(true, 'taken', BUILDING)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(screen.getByTestId('factory-settled').getAttribute('data-ok')).toBe('true')
    expect(text('factory-settled')).toBe('受け取りました。 工場が受け取りました。')
    expect(calls.filter((call) => call.name === 'detail').length).toBeGreaterThanOrEqual(2) // read again once taken
  })

  it('says a refusal of the button in words, in the page and from the factory', async () => {
    vi.useFakeTimers()
    const detail = detailOf(BUILDING, (one) => {
      one.request.state = 'awaiting_approval'
    })
    await show(detail, { approve: async () => Promise.reject(refusal(409, 'not_awaiting_approval', 'the request is not awaiting approval')) })
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-detail-approve'))
    })
    expect(text('factory-detail-press-error')).toBe('この依頼は承認待ちではありません。')
    cleanup()
    const later = await show(detail, { actions: async () => settledAs(false, 'not_the_text_that_was_planned', BUILDING) })
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-detail-approve'))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(later.calls.some((call) => call.name === 'approve')).toBe(true)
    expect(screen.getByTestId('factory-settled').getAttribute('data-ok')).toBe('false')
    expect(text('factory-settled')).toContain('計画したときの本文と違うので')
  })

  it('shows the stop: the reason, the detail, what to do before resuming, and the resume and cancel buttons', async () => {
    const { calls } = await show(detailOf(STOPPED))
    const box = screen.getByTestId('factory-detail-attention')
    expect(box.getAttribute('role')).toBe('alert')
    expect(box.textContent).toContain('止まっています: 同じ unit で CI が何度も赤になりました。')
    expect(box.textContent).toContain('check: 3 tests failed on the same assertion')
    expect(box.textContent).toContain('関わる unit: u1')
    expect(box.textContent).toContain('再開すると「製作中」に戻ります')
    expect(text('factory-detail-before')).toBe(`再開の前にすること: ${ja.attention.ci_red_repeatedly.before}`)
    expect(screen.getByTestId('factory-detail-steps').getAttribute('aria-label')).toBe('工程: 製作中 で止まっています')
    expect(screen.getByTestId('factory-unit-steps-u1').getAttribute('aria-label')).toBe('u1 工程: 失敗 で止まっています')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-detail-resume'))
    })
    expect(calls.find((call) => call.name === 'resume')?.args).toEqual([STOPPED])
    expect(screen.getByTestId('factory-waiting')).toBeTruthy()
  })

  it('has "before resuming" words of its own for each of the nine reasons, and a fallback for a tenth', async () => {
    const befores = new Set<string>()
    for (const reason of [...ATTENTION_REASONS, 'moon_phase']) {
      const detail = detailOf(STOPPED, (one) => {
        one.request.attention!.reason = reason as never
      })
      const { unmount } = render(<Shown detail={detail} />)
      await act(async () => undefined)
      const before = text('factory-detail-before').replace('再開の前にすること: ', '')
      const known = Object.hasOwn(ja.attention, reason) ? ja.attention[reason as (typeof ATTENTION_REASONS)[number]] : null
      expect(before, reason).toBe(known ? known.before : ja.attentionUnknown.before)
      if (known) befores.add(before)
      else expect(text('factory-detail-attention')).toContain('moon_phase')
      unmount()
    }
    expect(befores.size).toBeGreaterThanOrEqual(8) // the two approval-mode reasons may share advice; the rest differ
  })

  it('asks before cancelling, and sends the cancel only on yes', async () => {
    const { calls } = await show(detailOf(BUILDING))
    fireEvent.click(screen.getByTestId('factory-detail-cancel'))
    expect(text('factory-detail-cancel-ask')).toContain('この依頼を取り消しますか')
    fireEvent.click(screen.getByTestId('factory-detail-cancel-no'))
    expect(screen.queryByTestId('factory-detail-cancel-ask')).toBeNull()
    expect(calls.some((call) => call.name === 'cancel')).toBe(false)
    fireEvent.click(screen.getByTestId('factory-detail-cancel'))
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-detail-cancel-yes'))
    })
    expect(calls.find((call) => call.name === 'cancel')?.args).toEqual([BUILDING])
  })

  it('warns when the issue text changed after approval', async () => {
    await show(detailOf(BUILDING, (one) => {
      one.request.edited_after_approval = true
    }))
    expect(text('factory-detail-edited')).toContain('承認のあとに issue の本文が変わりました')
  })

  it('shows a request from the page before intake: no approval, no input, no plan, no units, no runs', async () => {
    await show(detailOf(PAGE))
    expect(text('factory-detail-source')).toContain('画面')
    expect(screen.queryByRole('link', { name: /#/ })).toBeNull()
    expect(text('factory-detail-approval')).toBe('まだ承認されていません。')
    expect(text('factory-detail-input')).toBe('まだ取り込んでいません。')
    expect(text('factory-detail-plan')).toBe('計画はまだありません。')
    expect(text('factory-detail-units-none')).toBe('承認のあとに unit ができます。')
    expect(text('factory-detail-runs')).toBe('実行はまだありません。')
    expect(screen.getByTestId('factory-detail-events').querySelectorAll('li')).toHaveLength(1)
    expect(text('factory-detail-outcomes')).toBe('まだ操作していません。')
    expect(text('factory-detail-cost')).toBe('–')
    expect(text('factory-detail-now')).toContain('いま: 工場の取り込みを待っています · この状態になって ')
  })

  it('offers neither approve nor cancel on a finished request', async () => {
    await show(detailOf(DONE))
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    expect(screen.queryByTestId('factory-detail-cancel')).toBeNull()
    expect(text('factory-detail-state')).toBe('完了')
    expect(text('factory-unit-pr-u2')).toContain('マージ済み')
  })

  it('says "about" and the estimate when part of the cost is one, and the ceiling note always', async () => {
    await show(detailOf(BUILDING, (one) => {
      one.cost = { ...one.cost, cost: 1.2, estimated: 0.3, runs_pending: 1 }
    }))
    expect(text('factory-detail-cost')).toBe('約 $1.50')
    expect(screen.getByText(/動いている実行が 1 件/)).toBeTruthy()
    expect(screen.getByText(/見積もりの合計 \$0\.30/)).toBeTruthy()
    expect(screen.getByText(ja.cost.ceilingNote)).toBeTruthy()
  })

  it('says so when the request is not found, with the way back', async () => {
    const fake = fakeFactory({ detail: async () => Promise.reject(refusal(404, 'not_found', 'no such request')) })
    const onBack = vi.fn()
    await act(async () => {
      render(<FactoryDetail client={fake.client} words={ja} base={TABLES.ja} id="req-missing" shown onBack={onBack} />)
    })
    expect(text('factory-detail-error')).toBe('見つかりませんでした。')
    fireEvent.click(screen.getByTestId('factory-detail-back'))
    expect(onBack).toHaveBeenCalled()
  })

  it('draws a run status and a unit state a newer backend sends by their names, and does without state_since from an older one', async () => {
    await show(detailOf(BUILDING, (one) => {
      one.request.runs[0].status = 'paused' as never
      one.request.units[1].state = 'polishing' as never
      delete (one.request as { state_since?: number }).state_since
    }))
    expect(text('factory-detail-now')).toBe('いま: u1: CI 待ち')
    expect(text('factory-run--:intake:1')).toContain('paused')
    expect(text('factory-unit-state-u2')).toBe('polishing')
    expect(screen.getByTestId('factory-unit-steps-u2').querySelector('li[data-current="true"]')).toBeNull()
  })

  it('reads again every five seconds', async () => {
    vi.useFakeTimers()
    const { calls } = await show(detailOf(BUILDING))
    expect(calls.filter((call) => call.name === 'detail')).toHaveLength(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(calls.filter((call) => call.name === 'detail')).toHaveLength(2)
  })

  it('speaks English when given the English tables', async () => {
    await show(detailOf(STOPPED), {}, 'en')
    expect(text('factory-detail-state')).toBe('Needs attention')
    expect(text('factory-detail-before')).toBe(`Before resuming: ${FACTORY_TABLES.en.attention.ci_red_repeatedly.before}`)
    expect(screen.getByTestId('factory-detail-resume').textContent).toBe('Resume')
  })
})

function Shown({ detail }: { detail: RequestDetail }) {
  const { client } = fakeFactory({ detail: async () => detail })
  return <FactoryDetail client={client} words={ja} base={TABLES.ja} id={detail.request.id} shown onBack={() => undefined} />
}
