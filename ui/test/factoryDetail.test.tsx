// The detail: where the request is, the approve button only while it waits for approval, the stop and what to do before resuming, the plan, the units, the runs, the events.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FactoryDetail } from '../src/factory/FactoryDetail'
import { FACTORY_TABLES } from '../src/factory/words'
import { ATTENTION_REASONS, REQUEST_STATES, type ActionList, type FactoryStatus, type RequestDetail, type RequestList, type Settings } from '../src/factoryTypes'
import { TABLES } from '../src/words'
import { example, fakeFactory, later, NO_ACTIONS, refusal, settledAs, running } from './factorySample'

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
  const fake = fakeFactory({ detail: async () => detail, actions: async () => NO_ACTIONS, ...over })
  const onBack = vi.fn()
  const onStatus = vi.fn()
  await act(async () => {
    render(<FactoryDetail client={fake.client} words={FACTORY_TABLES[lang]} base={TABLES[lang]} id={detail.request.id} shown onBack={onBack} onStatus={onStatus} />)
  })
  return { ...fake, onBack, onStatus }
}
const text = (id: string) => screen.getByTestId(id).textContent ?? ''
const press = (id: string) =>
  act(async () => {
    fireEvent.click(screen.getByTestId(id))
  })
const pass = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
const PLAN = 'c'.repeat(64)
/** The example request at the moment its plan waits for approval. */
const awaiting = (change: (detail: RequestDetail) => void = () => undefined) =>
  detailOf(BUILDING, (one) => {
    Object.assign(one.request, { state: 'awaiting_approval', units: [], runs: [], approval: null, frozen: null })
    change(one)
  })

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
    expect(screen.getByTestId('factory-unit-steps-u1').getAttribute('aria-label')).toBe('u1 工程: 8 段のうち 5 段目: CI 待ち')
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
    let actions: ActionList = NO_ACTIONS
    const { calls } = await show(detail, {
      actions: async () => actions,
      approve: async () => {
        actions = example<ActionList>('actions.json')
        return { action: actions.pending[0] }
      },
    })
    expect(text('factory-detail-approval')).toBe('まだ承認されていません。')
    expect(text('factory-detail-units-none')).toBe('承認のあとに unit ができます。')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-detail-approve'))
    })
    expect(calls.find((call) => call.name === 'approve')?.args).toEqual([BUILDING, PLAN])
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
    const { calls } = await show(detailOf(STOPPED), { actions: async () => example<ActionList>('actions.json') })
    const box = screen.getByTestId('factory-detail-attention')
    expect(box.getAttribute('role')).toBe('alert')
    expect(box.textContent).toContain('止まっています: 自動テストが何度も失敗しました。')
    expect(box.textContent).toContain('check: 3 tests failed on the same assertion')
    expect(box.textContent).toContain('関わる unit: u1')
    expect(box.textContent).toContain('再開すると「製作中」に戻ります')
    expect(text('factory-detail-before')).toBe(`次にすること: ${ja.attention.ci_red_repeatedly.before}`)
    expect(screen.getByTestId('factory-detail-steps').getAttribute('aria-label')).toBe('工程: 製作中 で止まっています')
    expect(screen.getByTestId('factory-unit-steps-u1').getAttribute('aria-label')).toBe('u1 工程: CI 待ち で止まっています')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-detail-resume'))
    })
    expect(calls.find((call) => call.name === 'resume')?.args).toEqual([STOPPED])
    expect(screen.getByTestId('factory-waiting')).toBeTruthy()
  })

  it('counts the time of a stop from the stop, whatever the clock of the state it goes back to says', async () => {
    const detail = detailOf(STOPPED, (one) => {
      const now = Date.parse(one.now) / 1000
      one.request.state_since = now - 9 * 3600
      one.request.attention!.since = now - 1200
      Object.assign(one.request.units[0], { state: 'failed', state_since: now - 8 * 3600, finished_at: now - 1800 })
    })
    await show(detail)
    expect(text('factory-detail-now')).toBe(`いま: 止まっています · この状態になって ${ja.time.duration(1200)}`)
    expect(text('factory-unit-since-u1')).toContain(`この状態になって ${ja.time.duration(1800)}`)
  })

  it('has "what to do next" words of its own for each of the nine reasons, and a fallback for a tenth', async () => {
    const befores = new Set<string>()
    for (const reason of [...ATTENTION_REASONS, 'moon_phase']) {
      const detail = detailOf(STOPPED, (one) => {
        one.request.attention!.reason = reason as never
      })
      const { unmount } = render(<Shown detail={detail} />)
      await act(async () => undefined)
      const before = text('factory-detail-before').replace('次にすること: ', '')
      const known = Object.hasOwn(ja.attention, reason) ? ja.attention[reason as (typeof ATTENTION_REASONS)[number]] : null
      expect(before, reason).toBe(known ? known.before : ja.attentionUnknown.before)
      if (known) befores.add(before)
      else expect(text('factory-detail-attention')).toContain('moon_phase')
      unmount()
    }
    expect(befores.size).toBe(ATTENTION_REASONS.length)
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
    expect(screen.getByText('動いている実行 1 件')).toBeTruthy()
    expect(screen.getByText(/見積もりの合計 \$0\.30/)).toBeTruthy()
    expect(screen.getByText(ja.cost.ceilingNote)).toBeTruthy()
  })

  it('says so when the request is not found, with the way back', async () => {
    const fake = fakeFactory({ detail: async () => Promise.reject(refusal(404, 'not_found', 'no such request')) })
    const onBack = vi.fn()
    await act(async () => {
      render(<FactoryDetail client={fake.client} words={ja} base={TABLES.ja} id="req-missing" shown onBack={onBack} onStatus={() => undefined} />)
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
    expect(text('factory-detail-before')).toBe(`What to do next: ${FACTORY_TABLES.en.attention.ci_red_repeatedly.before}`)
    expect(screen.getByTestId('factory-detail-resume').textContent).toBe('Resume')
  })

  it('says what an approval starts, how many pull requests, that no merge waits, and the ceiling from the settings, under the plan', async () => {
    await show(awaiting(), { settings: async () => ({ ...example<Settings>('settings.json'), cost_ceiling_usd: 35 }) })
    const box = screen.getByTestId('factory-detail-approve-box')
    expect(box.textContent).toContain('承認すると、上の計画のとおりに 2 本の PR を順に作り、テストとレビューが通れば自動で main に入れます。')
    expect(box.textContent).toContain('PR のマージに人の承認はありません。')
    expect(box.textContent).toContain('費用の上限は $35.00 です（少し越えることがあります）。')
    // The plan is read before the button is reached, and is on the page once.
    expect(screen.getAllByTestId('factory-detail-plan')).toHaveLength(1)
    expect(screen.getByTestId('factory-detail-plan').compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says so when the ceiling cannot be read, and still lets the plan be approved', async () => {
    await show(awaiting(), { settings: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    expect(text('factory-detail-approve-box')).toContain('費用の上限をいま読めません。')
    expect(screen.getByTestId('factory-detail-approve')).toBeTruthy()
  })

  it('says so when the plan on screen was replaced, and approves the one shown', async () => {
    vi.useFakeTimers()
    let plan_hash = PLAN
    const { calls } = await show(awaiting(), { detail: async () => awaiting((one) => Object.assign(one.request, { plan_hash })) })
    expect(screen.queryByTestId('factory-detail-plan-changed')).toBeNull()
    plan_hash = 'd'.repeat(64)
    await pass(5000)
    expect(text('factory-detail-plan-changed')).toBe('見ている間に計画が変わりました。上の新しい計画を読んでから承認してください。')
    expect(screen.getByTestId('factory-detail-plan-changed').getAttribute('role')).toBe('alert')
    await pass(5000)
    expect(screen.getByTestId('factory-detail-plan-changed')).toBeTruthy() // stays until the person acts
    await press('factory-detail-approve')
    expect(calls.find((call) => call.name === 'approve')?.args).toEqual([BUILDING, plan_hash])
  })

  it('says the factory’s refusal of a plan that changed in words, and offers the button again', async () => {
    vi.useFakeTimers()
    let actions: ActionList = NO_ACTIONS
    await show(awaiting(), {
      actions: async () => actions,
      approve: async () => {
        actions = settledAs(false, 'plan_changed', BUILDING)
        return { action: example<ActionList>('actions.json').pending[0] }
      },
    })
    await press('factory-detail-approve')
    await pass(5000)
    expect(text('factory-settled')).toContain('計画が変わりました。新しい計画を読んでから、もう一度承認してください。')
    expect(screen.getByTestId('factory-detail-approve')).toBeTruthy()
  })

  it('holds the approval while the plan cannot be read again, and gives it back when it can', async () => {
    vi.useFakeTimers()
    let broken = false
    await show(awaiting(), { detail: async () => (broken ? Promise.reject(refusal(500, 'server_error', 'x')) : awaiting()) })
    broken = true
    await pass(5000)
    expect(screen.getByTestId('factory-detail-approve')).toBeTruthy() // one miss is not a trend
    await pass(5000)
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    expect(text('factory-detail-plan-unread')).toBe('いま計画を読み直せないので、承認を止めています。読めるようになると、ボタンが戻ります。')
    expect(screen.getByTestId('factory-detail-cancel')).toBeTruthy()
    broken = false
    await pass(5000)
    expect(screen.getByTestId('factory-detail-approve')).toBeTruthy()
    expect(screen.queryByTestId('factory-detail-plan-unread')).toBeNull()
  })

  it('shows a press made before the page was opened as waiting, and never offers it twice', async () => {
    // The example inbox holds an approval of this request.
    const { calls } = await show(awaiting(), { actions: async () => example<ActionList>('actions.json') })
    expect(text('factory-waiting')).toContain('act-0000000000bb')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    expect(screen.queryByTestId('factory-detail-cancel')).toBeNull()
    expect(calls.some((call) => call.name === 'approve')).toBe(false)
    cleanup()
    // Another request's action is not this one's.
    await show(detailOf(STOPPED), { actions: async () => example<ActionList>('actions.json') })
    expect(screen.queryByTestId('factory-waiting')).toBeNull()
    expect(screen.getByTestId('factory-detail-resume')).toBeTruthy()
  })

  it('does not offer the button again between the factory taking it and the page reading the new state', async () => {
    vi.useFakeTimers()
    let actions: ActionList = NO_ACTIONS
    let answer = Promise.resolve(awaiting())
    await show(awaiting(), {
      detail: () => answer,
      actions: async () => actions,
      approve: async () => ({ action: example<ActionList>('actions.json').pending[0] }),
    })
    actions = example<ActionList>('actions.json')
    await press('factory-detail-approve')
    const next = later<RequestDetail>()
    answer = next.promise
    actions = settledAs(true, 'taken', BUILDING)
    await pass(5000)
    expect(screen.getByTestId('factory-settled').getAttribute('data-ok')).toBe('true')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    await act(async () => next.resolve(detailOf(BUILDING)))
    expect(text('factory-detail-state')).toBe('製作中')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
  })

  it('keeps the newer answer when an older one arrives after it', async () => {
    vi.useFakeTimers()
    const old = later<RequestDetail>()
    const answers = [Promise.resolve(awaiting()), old.promise, Promise.resolve(detailOf(BUILDING))]
    await show(awaiting(), { detail: () => answers.shift()! })
    await pass(10000)
    expect(text('factory-detail-state')).toBe('製作中')
    await act(async () => old.resolve(awaiting()))
    expect(text('factory-detail-state')).toBe('製作中')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
  })

  it('reads no more once the page is left, whatever it was reading', async () => {
    vi.useFakeTimers()
    const { calls } = await show(awaiting(), { actions: async () => example<ActionList>('actions.json') })
    expect(new Set(calls.map((call) => call.name))).toEqual(new Set(['detail', 'actions', 'settings', 'status']))
    cleanup()
    const before = calls.length
    await vi.advanceTimersByTimeAsync(20000)
    expect(calls).toHaveLength(before)
  })

  it('links the pull request of the stopped unit in the box that says to look at it', async () => {
    await show(detailOf(STOPPED))
    const link = within(screen.getByTestId('factory-detail-attention')).getByTestId('factory-detail-attention-pr')
    expect(link.textContent).toContain('PR #95')
    expect(link.getAttribute('href')).toBe('https://github.com/example-org/example-app/pull/95')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(text('factory-detail-runs-folder')).toContain('requests/req-00000000cafe') // where the output files named below are
  })

  it('tells a request from the page to be sent again, where one from an issue has its text changed', async () => {
    const stopped = (kind: 'issue' | 'page') =>
      detailOf(STOPPED, (one) => {
        one.request.source.kind = kind
        Object.assign(one.request.attention!, { reason: 'plan_not_ready_twice', unit_id: null, resume_to: 'planning' })
      })
    await show(stopped('issue'))
    expect(text('factory-detail-before')).toContain('issue の文を直してから「再開」を押すと、新しい文で計画を作り直します。')
    cleanup()
    await show(stopped('page'))
    expect(text('factory-detail-before')).toContain('依頼の文を変えたい時は、取り消して、出し直します。')
    expect(text('factory-detail-before')).not.toContain('issue')
  })

  it('says a run waits for the person’s permission to start, when the factory says so, and where to look when it does not', async () => {
    const starting = detailOf(BUILDING, (one) => {
      one.request.runs[5].status = 'starting'
      one.request.runs[5].ended_at = null
    })
    const status = example<FactoryStatus>('status.json')
    status.warnings = ['runs_waiting_for_start_approval']
    await show(starting, { status: async () => status })
    expect(text('factory-detail-now')).toContain('実装（ahk-developer が始まるのを待っています）')
    expect(text('factory-detail-start')).toBe('役の実行が、始める許可を待っています。Kiro Crew のダッシュボードの Approvals で答えてください。')
    expect(text('factory-run-u1:implement:1')).toContain('開始待ち')
    expect(text('factory-run-u1:implement:1')).not.toContain('動作中')
    cleanup()
    await show(starting)
    expect(text('factory-detail-start')).toContain('Approvals に、始める許可が来ていないか見てください。')
    // No run of this request is waiting to start, one going included: the factory's warning is about another request.
    for (const run of ['finished', 'running'] as const) {
      cleanup()
      const other = detailOf(BUILDING, (one) => {
        one.request.runs[5].status = run
      })
      await show(other, { status: async () => status })
      expect(screen.queryByTestId('factory-detail-start'), run).toBeNull()
    }
  })

  it('says at the top that the factory is not running, with the way to its status, and nothing while it runs or cannot be asked', async () => {
    const { onStatus } = await show(detailOf(BUILDING), { status: async () => running(false) })
    expect(text('factory-not-running')).toContain('工場が動いていません。起動するまで、どの依頼も進みません。')
    fireEvent.click(screen.getByTestId('factory-not-running-status'))
    expect(onStatus).toHaveBeenCalledTimes(1)
    cleanup()
    await show(detailOf(BUILDING), { status: async () => running(true) })
    expect(screen.queryByTestId('factory-not-running')).toBeNull()
    cleanup()
    await show(detailOf(BUILDING), { status: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    expect(screen.queryByTestId('factory-not-running')).toBeNull()
  })

  it('leaves it to the waiting box to say the factory is not running while there is one', async () => {
    await show(awaiting(), { status: async () => running(false), actions: async () => example<ActionList>('actions.json') })
    expect(text('factory-waiting')).toContain('工場が動いていません')
    expect(screen.queryByTestId('factory-not-running')).toBeNull()
  })

  it('never lets a press begun on one plan land on the button of the next', async () => {
    vi.useFakeTimers()
    let plan_hash = PLAN
    const { calls } = await show(awaiting(), { detail: async () => awaiting((one) => Object.assign(one.request, { plan_hash })) })
    const begun = screen.getByTestId('factory-detail-approve')
    await pass(5000)
    expect(screen.getByTestId('factory-detail-approve')).toBe(begun) // the same plan keeps its button
    plan_hash = 'd'.repeat(64)
    await pass(5000)
    expect(begun.isConnected).toBe(false)
    await act(async () => {
      fireEvent.click(begun)
    })
    expect(calls.some((call) => call.name === 'approve')).toBe(false)
  })

  it('takes back "could not be sent" when the press turns out to be in the inbox', async () => {
    vi.useFakeTimers()
    let actions = NO_ACTIONS
    await show(awaiting(), { actions: async () => actions, approve: async () => Promise.reject(new TypeError('Failed to fetch')) })
    await press('factory-detail-approve')
    expect(screen.getByTestId('factory-detail-press-error')).toBeTruthy()
    await pass(5000)
    expect(screen.getByTestId('factory-detail-press-error')).toBeTruthy() // nothing arrived: the words stay
    actions = example<ActionList>('actions.json')
    await pass(5000)
    expect(screen.getByTestId('factory-waiting')).toBeTruthy()
    expect(screen.queryByTestId('factory-detail-press-error')).toBeNull()
  })

  it('says what the amount leaves out: so far, runs with no record, answers with no amount', async () => {
    await show(detailOf(BUILDING, (one) => {
      Object.assign(one.cost, { runs_counted: 5, runs_pending: 1, unpriced: 2 })
    }))
    const notes = () => screen.queryAllByTestId('factory-detail-cost-note').map((one) => one.textContent)
    expect(notes()).toEqual(['ここまでの額', '動いている実行 1 件', '3 件の実行の費用は分かりません', '額の分からない応答 2 回'])
    cleanup()
    await show(detailOf(DONE))
    expect(notes()).toEqual([])
  })

  it('gives the cancel question the focus, and gives it back when the request is kept', async () => {
    await show(detailOf(BUILDING))
    await press('factory-detail-cancel')
    expect(document.activeElement).toBe(screen.getByTestId('factory-detail-cancel-ask'))
    await press('factory-detail-cancel-no')
    expect(document.activeElement).toBe(screen.getByTestId('factory-detail-cancel'))
  })

  it('shows the rest when a broken answer leaves the required lists out', async () => {
    const broken = detailOf(STOPPED) as unknown as { request: Record<string, unknown>; outcomes?: unknown; current?: unknown }
    delete broken.outcomes
    delete broken.current
    delete broken.request.events
    await show(broken as unknown as RequestDetail)
    expect(text('factory-detail-state')).toBe('要注意')
    expect(text('factory-detail-events')).toBe('出来事はまだありません。')
    expect(text('factory-detail-outcomes')).toBe('まだ操作していません。')
  })
})

function Shown({ detail }: { detail: RequestDetail }) {
  const { client } = fakeFactory({ detail: async () => detail, actions: async () => NO_ACTIONS })
  return <FactoryDetail client={client} words={ja} base={TABLES.ja} id={detail.request.id} shown onBack={() => undefined} onStatus={() => undefined} />
}
