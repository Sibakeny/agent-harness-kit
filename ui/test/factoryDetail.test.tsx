// The detail: where the request is, the approve button only while it waits for approval, the stop and what to do before resuming, the plan, the units, the runs, the events.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FactoryDetail } from '../src/factory/FactoryDetail'
import { WAITS } from '../src/factory/parts'
import { FACTORY_STYLES } from '../src/factory/styles'
import { FACTORY_TABLES } from '../src/factory/words'
import { ATTENTION_REASONS, REQUEST_STATES, type ActionList, type FactoryStatus, type RequestDetail, type RequestList, type RequestText, type Settings } from '../src/factoryTypes'
import { STYLES } from '../src/styles'
import { TABLES } from '../src/words'
import { example, fakeFactory, later, NO_ACTIONS, refusal, settledAs, running, textOf } from './factorySample'

const ja = FACTORY_TABLES.ja
const BUILDING = 'req-0123456789ab'
const STOPPED = 'req-00000000cafe'
const PAGE = 'req-ba9876543210'
const DONE = 'req-000000000d0e'

/** The example detail, or a list row as a detail, changed by `change`. */
function detailOf(id: string, change: (detail: RequestDetail) => void = () => undefined): RequestDetail {
  const whole = example<RequestDetail>('request-detail.json')
  const row = example<RequestList>('requests.json').requests.find((one) => one.request.id === id && (id !== BUILDING || one.request.state === 'building'))!
  const detail: RequestDetail = id === BUILDING ? whole : { now: whole.now, request: row.request, folder_path: whole.folder_path.replace(whole.request.folder, row.request.folder), cost: row.cost, current: row.current, outcomes: [] }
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
/** Every file of a plan, short, with some of them changed; a plan with one missing is not whole. */
const files = (over: Record<string, string> = {}) => ({ 'requirements.md': 'r', 'design.md': 'd', 'design.json': '{}', 'plan.md': 'p', 'units.json': '{}', ...over })
/** The example request at the moment its plan waits for approval. */
const awaiting = (change: (detail: RequestDetail) => void = () => undefined) =>
  detailOf(BUILDING, (one) => {
    Object.assign(one.request, { state: 'awaiting_approval', units: [], runs: [], approval: null, frozen: null })
    change(one)
  })

describe('FactoryDetail', () => {
  afterEach(() => vi.useRealTimers())

  it('shows a dash for a run that was started without an effort, as the command starts them', async () => {
    await show(detailOf(BUILDING, (one) => Object.assign(one.request.runs[0], { effort: '' })))
    const cells = (id: string) => [...screen.getByTestId(id).querySelectorAll('td')].map((cell) => cell.textContent)
    expect(cells('factory-run--:intake:1')[4]).toBe('—')
    expect(cells('factory-run-u1:verify:1')[4]).toBe('medium')
    expect(screen.getByTestId('factory-detail-runs').querySelectorAll('thead th')[4].textContent).toBe('effort')
  })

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
    expect(text('factory-detail-now')).toBe('いま: u1: CI 待ち')
    expect(text('factory-detail-since')).toBe(`「製作中」になって ${since(detail.request.state_since)}`)
    expect(text('factory-unit-since-u1')).toContain(`「CI 待ち」になって ${since(detail.request.units[0].state_since)}`)
    expect(text('factory-unit-since-u2')).toContain('まだ')
    expect(text('factory-detail-approval')).toMatch(/^maintainer が issue のラベルから、.+ に承認$/)
    expect(text('factory-detail-input')).toContain('/data/agent-harness-kit/factory/record/requests/req-0123456789ab/frozen/input.md')
    expect(text('factory-detail-input')).toContain('aaaaaaa')
    expect(screen.getByTestId('factory-detail-plan').querySelectorAll('tbody tr')).toHaveLength(2)
    expect(text('factory-plan-u2')).toContain('Page: the request list')
    expect(text('factory-plan-u2')).toContain('画面')
    expect(text('factory-plan-u2')).toContain('u1') // depends on
    expect(text('factory-detail-cost')).toBe('$4.81')
    expect(screen.getByTestId('factory-detail-runs').querySelectorAll('tbody tr')).toHaveLength(9)
    expect(text('factory-run-u1:verify:1')).toContain('検査')
    expect(text('factory-run-u1:verify:1')).toContain('ahk-quality')
    expect(text('factory-run-u1:verify:1')).toContain('medium') // the effort it was started with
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
    expect(text('factory-detail-now')).toBe('いま: 止まっています')
    expect(text('factory-detail-since')).toBe(`「要注意」になって ${ja.time.duration(1200)}`)
    expect(text('factory-unit-since-u1')).toContain(`「失敗」になって ${ja.time.duration(1800)}`)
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

  it('says in words why a role cannot run alone, and leads to the part of the README on it, for that stop only', async () => {
    const stopped = (reason: string, detail: string) => detailOf(STOPPED, (one) => void Object.assign(one.request.attention!, { reason, detail }))
    const why = 'implement: ahk-developer uses a shell and the approval mode is ask'
    const readme = 'https://github.com/Sibakeny/agent-harness-kit#before-you-start-it'
    await show(stopped('unattended_not_possible', why))
    expect(text('factory-detail-why')).toBe(`詳細: ${why} · 役が道具を使う前に、人に許可を聞く設定です`)
    const link = screen.getByTestId('factory-detail-readme')
    expect([link.getAttribute('href'), link.textContent]).toEqual([readme, 'くわしくは README の「Before you start it」（新しいウィンドウで開きます）'])
    cleanup()
    await show(stopped('unattended_not_possible', why), {}, 'en')
    expect(text('factory-detail-why')).toContain('Kiro Crew is set to ask a person before a role uses a tool')
    expect(screen.getByTestId('factory-detail-readme').getAttribute('href')).toBe(readme)
    cleanup()
    await show(stopped('cost_ceiling', '20.10 of 20.00 US dollars are spent'))
    expect(screen.queryByTestId('factory-detail-readme')).toBeNull()
  })

  it('says of a start nobody allowed that the new question comes up on this page after "Resume", in both languages', async () => {
    const said = {
      ja: '次にすること: これは計画の承認とは別の、Kiro Crew の開始の許可です。ダッシュボードを開いたまま「再開」を押すと、新しい許可の問いがこのページに出ます。断る時とボタンが出ない時は、Approvals で答えてください。',
      en: 'What to do next: This is Kiro Crew\'s permission to start, not the approval of the plan. Keep the dashboard open and press "Resume". The new question appears on this page, where you can allow it. To refuse, or if there is no button, use Approvals.',
    }
    for (const lang of ['ja', 'en'] as const) {
      await show(detailOf(STOPPED, (one) => void Object.assign(one.request.attention!, { reason: 'awaiting_tool_approval', detail: '' })), {}, lang)
      expect(text('factory-detail-before')).toBe(said[lang])
      expect(said[lang]).toContain(text('factory-detail-resume')) // the button by the name it has on this page
      cleanup()
    }
  })

  it('says of a start that was not allowed that it is not the approval of the plan, and leads to the README too', async () => {
    const refused = detailOf(STOPPED, (one) => void Object.assign(one.request.attention!, { reason: 'awaiting_tool_approval', detail: 'intake: the approval to start the run was not given' }))
    await show(refused)
    expect(text('factory-detail-attention')).toContain('止まっています: 役の開始の許可が出ないまま、止まりました。')
    expect(text('factory-detail-why')).toContain('開始の許可が、出ませんでした')
    expect(text('factory-detail-before')).toContain('これは計画の承認とは別の、Kiro Crew の開始の許可です。')
    expect(screen.getByTestId('factory-detail-readme').getAttribute('href')).toBe('https://github.com/Sibakeny/agent-harness-kit#before-you-start-it')
    cleanup()
    await show(refused, {}, 'en')
    expect(text('factory-detail-attention')).toContain('Stopped: A role was not given permission to start.')
    expect(text('factory-detail-before')).toContain("This is Kiro Crew's permission to start, not the approval of the plan.")
  })

  /** A factory that saw a role wait for a person before it started. */
  const asked = (over: Partial<FactoryStatus> = {}) => async () => ({ ...running(true), unattended_possible: false, approval_mode: 'auto', ...over })

  it('says in the approve box, before the button, that Kiro Crew asks at every role start besides, and lets the plan be approved', async () => {
    const { calls } = await show(awaiting(), { status: asked() })
    const box = screen.getByTestId('factory-detail-approve-box')
    const note = screen.getByTestId('factory-detail-start-note')
    expect(box.contains(note)).toBe(true)
    expect(note.getAttribute('role')).toBe('note')
    for (const said of ['開始の許可が要ります（計画の承認とは別です）', 'Approvals', '計画を承認したあとも、PR 1 本につき少なくとも 5 回あります。', '次の役が始まるまで、この注意は残ります。']) expect(note.textContent, said).toContain(said)
    expect(note.textContent).not.toContain('10 回') // how often from the start of a request is said on the page that starts one
    expect(note.querySelector('a')?.getAttribute('href')).toBe('https://github.com/Sibakeny/agent-harness-kit#let-the-roles-start-without-asking')
    // Under the ceiling, above the button, which it describes and does not stop.
    const ceiling = [...box.querySelectorAll('p')].find((one) => one.textContent!.startsWith('費用の上限は'))!
    const button = screen.getByTestId('factory-detail-approve') as HTMLButtonElement
    expect(ceiling.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(note.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(button.getAttribute('aria-describedby')).toBe(note.id)
    expect(button.disabled).toBe(false)
    await press('factory-detail-approve')
    expect(calls.find((call) => call.name === 'approve')?.args).toEqual([BUILDING, PLAN])
    cleanup()
    await show(awaiting(), { status: asked() }, 'en')
    expect(text('factory-detail-start-note')).toContain('After you approve the plan, expect at least 5 more for each pull request.')
  })

  it('leaves that note out where no permission to start is known to be needed, and out of a request that does not wait for approval', async () => {
    const unread = async () => Promise.reject(refusal(500, 'server_error', 'x'))
    for (const status of [asked({ unattended_possible: true }), asked({ unattended_possible: null }), asked({ approval_mode: 'interactive' }), unread]) {
      await show(awaiting(), { status })
      expect(screen.queryByTestId('factory-detail-start-note')).toBeNull()
      expect(screen.getByTestId('factory-detail-approve').hasAttribute('aria-describedby')).toBe(false)
      cleanup()
    }
    for (const other of [BUILDING, STOPPED, DONE]) {
      await show(detailOf(other), { status: asked() })
      expect(screen.queryByTestId('factory-detail-start-note'), other).toBeNull()
      cleanup()
    }
  })

  it('takes the note away once a role started without a person, and leaves the focus where it was', async () => {
    vi.useFakeTimers()
    let possible = false
    await show(awaiting(), { status: async () => ({ ...running(true), unattended_possible: possible, approval_mode: 'auto' }) })
    expect(screen.getByTestId('factory-detail-start-note')).toBeTruthy()
    screen.getByTestId('factory-detail-approve').focus()
    possible = true
    await pass(5000)
    expect(screen.queryByTestId('factory-detail-start-note')).toBeNull()
    expect(document.activeElement).toBe(screen.getByTestId('factory-detail-approve'))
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
    // The label by the name in the settings.
    expect(text('factory-detail-edited')).toContain(`「${example<Settings>('settings.json').labels.trigger}」`)
    cleanup()
    await show(detailOf(BUILDING, (one) => void (one.request.edited_after_approval = true)), { settings: async () => Promise.reject(refusal(500, 'server_error', 'x')) }, 'en')
    expect(text('factory-detail-edited')).toContain('put the label that starts a request (see Settings) on the issue again')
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
    expect(text('factory-detail-now')).toBe('いま: 工場の取り込みを待っています')
    expect(text('factory-detail-since')).toContain('「受け取り済み」になって ')
  })

  it('offers neither approve nor cancel on a finished request', async () => {
    await show(detailOf(DONE))
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    expect(screen.queryByTestId('factory-detail-cancel')).toBeNull()
    expect(text('factory-detail-state')).toBe('完了')
    expect(text('factory-unit-pr-u2')).toContain('マージ済み')
  })

  it('sums a finished request up: how many pull requests went in, what it cost, how long it took, and the links', async () => {
    const done = (change: (one: RequestDetail) => void = () => undefined) =>
      detailOf(DONE, (one) => {
        Object.assign(one.request, { created_at: 1000, state_since: 1000 + 168 * 60 })
        one.cost = { ...one.cost, cost: 12.17, estimated: 0, credits: 0 }
        change(one)
      })
    const merged = done().request.units.filter((unit) => unit.state === 'merged')
    await show(done())
    expect(text('factory-detail-summary')).toContain(`${merged.length} 本の PR が既定ブランチに入りました。 費用は $12.17 です。 始めから 2 時間 48 分かかりました。`)
    expect(within(screen.getByTestId('factory-detail-summary')).getAllByRole('link').map((one) => one.getAttribute('href'))).toEqual(merged.map((unit) => unit.pr!.url))
    expect(screen.queryByTestId('factory-detail-now')).toBeNull()
    expect(screen.queryByTestId('factory-detail-since')).toBeNull()
    cleanup()
    // Nothing is said of a cost or a time that is not known.
    await show(done((one) => {
      one.cost = { ...one.cost, cost: 0 }
      delete (one.request as { state_since?: number }).state_since
    }), {}, 'en')
    expect(text('factory-detail-summary')).toMatch(/^\d pull requests? (was|were) merged\./)
    expect(text('factory-detail-summary')).not.toMatch(/It cost|It took/)
    cleanup()
    // A cancelled one does nothing "now".
    await show(detailOf(DONE, (one) => {
      one.request.state = 'cancelled'
    }))
    expect(screen.queryByTestId('factory-detail-now')).toBeNull()
    expect(text('factory-detail-since')).toContain('「取り消し」になって ')
  })

  it('says how long the running role has been at it, apart from how long the request has been in its state', async () => {
    const detail = detailOf(BUILDING, (one) => {
      const now = Date.parse(one.now) / 1000
      one.request.state_since = now - 258 * 60
      Object.assign(one.request.runs[5], { status: 'running', started_at: now - 360, ended_at: null })
    })
    await show(detail)
    expect(text('factory-detail-now')).toBe('いま: u1: 実装（ahk-developer、始めてから 6 分）')
    expect(text('factory-detail-since')).toBe('「製作中」になって 4 時間 18 分')
    expect(text('factory-run-u1:implement:1')).toContain('6 分経過')
    cleanup()
    await show(detail, {}, 'en')
    expect(text('factory-detail-now')).toBe('Now: u1: Implement (ahk-developer, started 6 min ago)')
    expect(text('factory-detail-since')).toBe('"Building" for 4 h 18 min')
  })

  it('leaves the note of a run that went well out, and says what the others mean', async () => {
    await show(detailOf(BUILDING, (one) => {
      const [first, second, third, fourth] = one.request.runs
      Object.assign(first, { status: 'finished', note: 'ended with its outputs in form' })
      Object.assign(second, { status: 'finished', note: 'its answer was not used: the request had moved on' })
      Object.assign(third, { status: 'timed_out', note: 'it did not end in time' })
      Object.assign(fourth, { status: 'failed', note: 'constructor' })
    }))
    const notes = [...screen.getByTestId('factory-detail-runs').querySelectorAll('tbody tr')].slice(0, 4).map((row) => row.lastElementChild!.textContent)
    expect(notes).toEqual(['', 'its answer was not used: the request had moved on · この実行の答えは、使いませんでした', 'it did not end in time · 時間内に終わりませんでした', 'constructor'])
  })

  it('says every note of its own that the factory leaves on a run in words, and one it does not know as it is', async () => {
    const notes = [WAITS, 'it never began', 'it never started', 'the run is gone and left no usable output', 'the approval to start the run was not given', 'the start was not answered, and no such run is there', 'the folder for the run could not be made ready', 'a note of a later version']
    for (const lang of ['ja', 'en'] as const) {
      const { phrases } = FACTORY_TABLES[lang]
      await show(detailOf(BUILDING, (one) => notes.forEach((note, index) => Object.assign(one.request.runs[index], { status: 'failed', note }))), {}, lang)
      const said = [...screen.getByTestId('factory-detail-runs').querySelectorAll('tbody tr')].slice(0, notes.length).map((row) => row.lastElementChild!.textContent)
      expect(said).toEqual([...notes.slice(0, 5).map((note) => `${note} · ${phrases[note]}`), `${notes[5]} · ${phrases['the start was not answered']}`, `${notes[6]} · ${phrases[notes[6]]}`, notes[7]])
      cleanup()
    }
  })

  describe('the files a stop tells the person to read', () => {
    const FOLDER = '/data/factory/requests/req-00000000cafe'
    const run = (stage: string, attempt: number, unit_id: string | null, outputs: string[]) => ({ ...example<RequestDetail>('request-detail.json').request.runs[0], id: `${unit_id ?? '-'}:${stage}:${attempt}`, stage: stage as never, attempt, unit_id, outputs })
    const stopped = (reason: string, unit_id: string | null, runs: RequestDetail['request']['runs'], folder_path?: unknown) =>
      detailOf(STOPPED, (one) => {
        Object.assign(one.request.attention!, { reason, unit_id })
        one.request.runs = runs
        Object.assign(one, { folder_path })
      })
    const shown = () => [...screen.getByTestId('factory-detail-files').querySelectorAll('.ahk-mono')].map((one) => one.textContent)

    it('are named by their whole paths, from the last run of the stages that judged', async () => {
      const review = [run('review', 1, 'u1', ['units/u1/old.md']), run('review', 2, 'u1', ['units/u1/review.md']), run('review', 1, 'u2', ['units/u2/review.md'])]
      await show(stopped('review_not_ready_twice', 'u1', review, FOLDER))
      expect(shown()).toEqual([`${FOLDER}/units/u1/review.md`])
      expect(text('factory-detail-runs-folder')).toContain(FOLDER)
      cleanup()
      await show(stopped('plan_not_ready_twice', null, [run('plan_check_product', 2, null, ['plan-check/product.md']), run('plan_check_architecture', 2, null, ['plan-check/architecture.md'])], FOLDER))
      expect(shown()).toEqual([`${FOLDER}/plan-check/product.md`, `${FOLDER}/plan-check/architecture.md`])
      cleanup()
      // A run that left nothing does not hide the files of the one before it.
      await show(stopped('verify_failed_repeatedly', 'u1', [run('verify', 1, 'u1', ['units/u1/verification.md', 'units/u1/verification.json']), run('verify', 2, 'u1', []), run('security', 1, 'u1', ['units/u1/security.md'])], FOLDER), {}, 'en')
      expect(shown()).toEqual([`${FOLDER}/units/u1/verification.md`, `${FOLDER}/units/u1/verification.json`, `${FOLDER}/units/u1/security.md`])
      expect(text('factory-detail-files')).toContain('Files to read:')
    })

    it('are named where they are when the factory wrote them itself, in its record', async () => {
      const own = 'record/requests/req-00000000cafe/units/u1/security.md'
      await show(stopped('verify_failed_repeatedly', 'u1', [run('verify', 1, 'u1', ['units/u1/verification.md']), run('security', 1, 'u1', [own])], FOLDER))
      expect(shown()).toEqual([`${FOLDER}/units/u1/verification.md`, `/data/factory/${own}`])
    })

    it('can be pasted into a shell when the folder has a blank or a quote in its name', async () => {
      await show(stopped('review_not_ready_twice', 'u1', [run('review', 1, 'u1', ['units/u1/review.md'])], "/my data/it's/req"))
      expect(shown()).toEqual(["'/my data/it'\\''s/req/units/u1/review.md'"])
    })

    it('are not named without the whole path, where no run left any, or for a stop that is not about them: the page is as it was', async () => {
      const review = [run('review', 1, 'u1', ['units/u1/review.md'])]
      for (const detail of [stopped('review_not_ready_twice', 'u1', review), stopped('review_not_ready_twice', 'u1', review, null), stopped('review_not_ready_twice', 'u1', review, ''), stopped('review_not_ready_twice', 'u1', [], FOLDER), stopped('ci_red_repeatedly', 'u1', review, FOLDER), stopped('constructor', 'u1', review, FOLDER)]) {
        await show(detail)
        expect(screen.queryByTestId('factory-detail-files')).toBeNull()
        expect(text('factory-detail-before').length).toBeGreaterThan(10)
        expect(text('factory-detail-runs-folder')).toContain('requests/req-00000000cafe')
        cleanup()
      }
    })
  })

  it('says of a refused model, a closed pull request and a branch that kept falling behind what to do and what the detail means, and draws a stop it has no words for by its name', async () => {
    const stopped = (reason: string, detail: string) => detailOf(STOPPED, (one) => void Object.assign(one.request.attention!, { reason, detail }))
    for (const [reason, detail, said, means] of [
      ['model_unavailable', 'implement, attempt 1: Kiro Crew does not take the model `opus` that ahk-developer was to run with', '「設定」の「役ごとのモデル」', 'この名前のモデルは、いまの Kiro Crew では使えません'],
      ['pr_closed_by_person', 'pull request 95 was closed without a merge', '工場が新しい PR を作ります。', 'マージされないまま、閉じられました'],
      ['branch_behind_repeatedly', 'the default branch has commits that the pull request does not hold', '工場がもう一度取り込みます。', '既定ブランチに、この PR がまだ取り込んでいない変更があります'],
    ]) {
      await show(stopped(reason, detail))
      expect(text('factory-detail-before'), reason).toContain(said)
      expect(text('factory-detail-why'), reason).toBe(`詳細: ${detail} · ${means}`)
      expect(text('factory-detail-attention')).not.toContain('知らない理由')
      expect(screen.getByTestId('factory-detail-resume')).toBeTruthy()
      cleanup()
    }
    await show(stopped('moon_phase', 'x'))
    expect(text('factory-detail-attention')).toContain('この版の画面が知らない理由で止まりました。')
    expect(text('factory-detail-attention')).toContain('moon_phase')
    expect(screen.getByTestId('factory-detail-resume')).toBeTruthy()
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
    expect(screen.queryByTestId('factory-detail-since')).toBeNull()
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
    expect(box.textContent).toContain('承認すると、上の計画のとおりに 2 本の PR を順に作り、テストとレビューが通れば自動で既定ブランチに入れます。')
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

  /** A plan that was approved here, and refused because its files are not the ones on record. */
  async function refusedForItsFiles(lang: 'ja' | 'en' = 'ja') {
    vi.useFakeTimers()
    const now = { actions: NO_ACTIONS, plan_hash: PLAN, state: 'awaiting_approval' as RequestDetail['request']['state'] }
    const fake = await show(
      awaiting(),
      {
        detail: async () => awaiting((one) => Object.assign(one.request, { plan_hash: now.plan_hash, state: now.state })),
        actions: async () => now.actions,
        approve: async () => {
          now.actions = settledAs(false, 'plan_files_changed', BUILDING)
          return { action: example<ActionList>('actions.json').pending[0] }
        },
      },
      lang,
    )
    await press('factory-detail-approve')
    await pass(5000)
    return { ...fake, now }
  }

  it('says that a plan whose files changed cannot be approved, and leaves only the way out', async () => {
    const { calls } = await refusedForItsFiles()
    expect(text('factory-settled')).toContain('計画のファイルが変わりました。この計画は承認できません。取り消して、もう一度依頼してください。')
    expect(text('factory-settled')).not.toContain('もう一度承認')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull() // it would be refused every time
    expect(screen.queryByTestId('factory-detail-plan-changed')).toBeNull()
    await pass(15000)
    expect(screen.getByTestId('factory-settled')).toBeTruthy()
    await press('factory-detail-cancel')
    await press('factory-detail-cancel-yes')
    expect(calls.filter((call) => call.name === 'cancel')).toHaveLength(1)
  })

  it('says the same in English', async () => {
    await refusedForItsFiles('en')
    expect(text('factory-settled')).toContain('The plan files have changed. This plan cannot be approved. Cancel the request and send it again.')
  })

  it('does not say it of another plan, which can be approved', async () => {
    const { now, calls } = await refusedForItsFiles()
    now.plan_hash = 'd'.repeat(64)
    await pass(5000)
    expect(screen.queryByTestId('factory-settled')).toBeNull()
    expect(text('factory-detail-plan-changed')).toBe('見ている間に計画が変わりました。上の新しい計画を読んでから承認してください。')
    await press('factory-detail-approve')
    expect(calls.filter((call) => call.name === 'approve').map((call) => call.args[1])).toEqual([PLAN, now.plan_hash])
  })

  it('does not ask to cancel a request that no longer waits for approval', async () => {
    const { now } = await refusedForItsFiles()
    for (const state of ['intake', 'cancelled'] as const) {
      now.state = state
      await pass(5000)
      expect(screen.queryByTestId('factory-settled'), state).toBeNull()
    }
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
    expect(new Set(calls.map((call) => call.name))).toEqual(new Set(['detail', 'actions', 'settings', 'status', 'text']))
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
      Object.assign(one.request.runs[5], { status: 'starting', ended_at: null, note: WAITS })
    })
    const status = example<FactoryStatus>('status.json')
    status.warnings = ['runs_waiting_for_start_approval']
    await show(starting, { status: async () => status })
    expect(text('factory-detail-now')).toBe('いま: u1: 実装（ahk-developer、あなたの許可待ち）')
    expect(text('factory-detail-start')).toBe('役の実行が、開始の許可を待っています。Kiro Crew のダッシュボードの Approvals で答えてください。もう答えた時は、工場の次の回で表示が変わります。')
    expect(text('factory-run-u1:implement:1')).toContain('開始待ち')
    expect(text('factory-run-u1:implement:1')).not.toContain('動作中')
    cleanup()
    // Without the warning, or with one about another request while this run waits for a free place.
    const queued = structuredClone(starting)
    queued.request.runs[5].note = ''
    for (const [one, over] of [[starting, {}], [queued, { status: async () => status }]] as const) {
      await show(one, over)
      expect(text('factory-detail-now')).toBe('いま: u1: 実装（ahk-developer が始まるのを待っています）')
      expect(text('factory-detail-start')).toContain('Approvals に、開始の許可が来ていないか見てください。')
      cleanup()
    }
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

  it('says that credits are outside the ceiling when some were spent, dollars beside them or not', async () => {
    for (const lang of ['ja', 'en'] as const) {
      const said = FACTORY_TABLES[lang].cost.creditsNotInCeiling
      for (const [cost, credits] of [[0, 500], [1.2, 0.5], [1.2, 0]] as const) {
        await show(detailOf(BUILDING, (one) => void Object.assign(one.cost, { cost, credits })), {}, lang)
        expect(screen.queryAllByTestId('factory-detail-cost-note').some((one) => one.textContent === said), `${cost} ${credits}`).toBe(credits > 0)
        cleanup()
      }
    }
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

describe('the order of a request’s page', () => {
  afterEach(() => vi.useRealTimers())
  /** The parts with these test ids stand one after the other, none inside another. */
  const inOrder = (...ids: string[]) => {
    const parts = ids.map((id) => screen.getByTestId(id))
    for (const [index, part] of parts.slice(1).entries()) expect(parts[index].compareDocumentPosition(part), `${ids[index]}, then ${ids[index + 1]}`).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  }
  const card = (id: string) => screen.getByTestId(id).closest('.ahk-card')!
  const FOLDER = '/data/factory/requests/req-00000000cafe'
  /** A stop with everything its box can hold but the link to the README, which is for other reasons. */
  const stopped = (reason = 'verify_failed_repeatedly') =>
    detailOf(STOPPED, (one) => {
      const run = (stage: string, outputs: string[]) => ({ ...example<RequestDetail>('request-detail.json').request.runs[0], id: `u1:${stage}:1`, stage: stage as never, attempt: 1, unit_id: 'u1', outputs })
      Object.assign(one.request.attention!, { reason, unit_id: 'u1', detail: 'what the factory wrote of it' })
      one.request.runs = [run('verify', ['units/u1/verification.md', 'units/u1/verification.json']), run('security', ['units/u1/security.md'])]
      one.request.plan_hash = PLAN
      one.folder_path = FOLDER
    })

  it('is the state and what to decide, the units, the plan, the cost, the history', async () => {
    await show(detailOf(BUILDING))
    inOrder('factory-detail-state', 'factory-detail-steps', 'factory-detail-now', 'factory-detail-since', 'factory-start', 'factory-detail-cancel', 'factory-unit-u1', 'factory-unit-u2', 'factory-detail-plan', 'factory-detail-whole-plan', 'factory-detail-cost', 'factory-detail-approval', 'factory-detail-input', 'factory-detail-history')
    // The first card has the state and the decision, and nothing after it is in it.
    expect(card('factory-detail-cancel')).toBe(card('factory-detail-state'))
    for (const id of ['factory-unit-u1', 'factory-detail-plan', 'factory-detail-cost', 'factory-detail-history']) expect(card(id), id).not.toBe(card('factory-detail-state'))
    cleanup()
    await show(stopped())
    inOrder('factory-detail-since', 'factory-detail-attention', 'factory-unit-u1', 'factory-detail-plan', 'factory-detail-cost', 'factory-detail-history')
    expect(card('factory-detail-attention')).toBe(card('factory-detail-state'))
  })

  it('has why a request stopped, what to do, what to look at and the buttons before the long detail', async () => {
    await show(stopped())
    inOrder('factory-detail-before', 'factory-detail-attention-pr', 'factory-detail-files', 'factory-detail-resume', 'factory-detail-cancel', 'factory-detail-why')
    const box = screen.getByTestId('factory-detail-attention')
    expect(box.querySelector('h3')!.compareDocumentPosition(screen.getByTestId('factory-detail-before'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(box.lastElementChild).toBe(screen.getByTestId('factory-detail-why'))
    cleanup()
    await show(stopped('unattended_not_possible'))
    inOrder('factory-detail-before', 'factory-detail-readme', 'factory-detail-attention-pr', 'factory-detail-resume', 'factory-detail-cancel', 'factory-detail-why')
    cleanup()
    // The sentence that sends the person to the detail names it as the page does, and no longer says where it is.
    for (const lang of ['ja', 'en'] as const) {
      await show(stopped('run_failed_repeatedly'), {}, lang)
      const name = FACTORY_TABLES[lang].detail.attentionDetail
      expect(text('factory-detail-before')).toContain(lang === 'ja' ? `理由は、「${name}」と、下の「実行」の表の「メモ」にあります。` : `The reason is in "${name}", and in the Note column under Runs.`)
      expect(text('factory-detail-why')).toContain(`${name}:`)
      cleanup()
    }
  })

  it('has the whole plan before the button that approves it, all in the first card, and no second plan further on', async () => {
    await show(awaiting())
    inOrder('factory-detail-plan-heading', 'factory-detail-plan', 'factory-text-plan', 'factory-detail-whole-input', 'factory-detail-approve-box', 'factory-detail-units-none', 'factory-detail-cost', 'factory-detail-history')
    inOrder('factory-text-plan', 'factory-detail-approve', 'factory-detail-cancel')
    for (const id of ['factory-detail-plan', 'factory-text-plan', 'factory-detail-approve']) expect(card(id), id).toBe(card('factory-detail-state'))
    expect(screen.getAllByTestId('factory-detail-plan')).toHaveLength(1)
    expect(screen.queryByTestId('factory-detail-whole-plan')).toBeNull()
  })

  it('has nothing to decide, not even an empty box, on a request that is over', async () => {
    for (const state of ['done', 'cancelled'] as const) {
      await show(detailOf(DONE, (one) => {
        one.request.state = state
        delete (one.request as { state_since?: number }).state_since
      }))
      for (const id of ['factory-detail-attention', 'factory-detail-approve-box', 'factory-detail-cancel']) expect(screen.queryByTestId(id), `${state} ${id}`).toBeNull()
      expect(card('factory-detail-state').querySelector('.ahk-foot'), state).toBeNull()
      inOrder('factory-detail-state', 'factory-unit-u1', 'factory-detail-plan', 'factory-detail-cost', 'factory-detail-history')
      cleanup()
    }
  })

  it('is the order Tab goes in on a stopped request too', async () => {
    await show(stopped('unattended_not_possible'))
    const page = screen.getByTestId('factory-detail')
    const named = (one: Element) => one.getAttribute('data-testid') ?? one.getAttribute('aria-label') ?? one.closest('[data-testid]')!.getAttribute('data-testid')
    expect([...page.querySelectorAll('button, a[href], summary, [tabindex="0"]')].map(named)).toEqual([
      'factory-detail-back',
      'factory-detail-source',
      'factory-detail-readme',
      'factory-detail-attention-pr',
      'factory-detail-resume',
      'factory-detail-cancel',
      'factory-unit-pr-link-u1',
      ja.detail.plan,
      'factory-detail-whole-plan',
      'factory-detail-whole-input',
      'factory-detail-history',
      ja.detail.runs,
    ])
  })

  it('folds the runs, the events and the results into one history, open at first, and says what is in it', async () => {
    for (const [lang, said] of [['ja', '履歴（実行・出来事・操作の結果）'], ['en', 'History (runs, events, button results)']] as const) {
      await show(detailOf(BUILDING), {}, lang)
      const history = screen.getByTestId('factory-detail-history') as HTMLDetailsElement
      expect([history.tagName, history.open]).toEqual(['DETAILS', true])
      const [summary] = history.children
      expect([summary.tagName, summary.textContent, summary.children.length]).toEqual(['SUMMARY', said, 0]) // no heading in it
      const { runs, events, outcomes } = FACTORY_TABLES[lang].detail
      expect([...history.querySelectorAll('h2')].map((one) => one.textContent)).toEqual([runs, events, outcomes])
      for (const id of ['factory-detail-runs-folder', 'factory-detail-runs', 'factory-detail-events', 'factory-detail-outcomes']) expect(history.contains(screen.getByTestId(id)), id).toBe(true)
      expect(history.querySelector('.ahk-card')).toBeNull() // no card in a card
      cleanup()
    }
  })

  it('leaves the history closed or open as the person left it, whatever is read again', async () => {
    vi.useFakeTimers()
    let state: RequestDetail['request']['state'] = 'awaiting_approval'
    const { calls } = await show(awaiting(), { detail: async () => (state === 'building' ? detailOf(BUILDING) : awaiting()) })
    const history = screen.getByTestId('factory-detail-history') as HTMLDetailsElement
    history.open = false
    await pass(5000)
    state = 'building' // what is over the history changes too
    await pass(5000)
    expect(text('factory-detail-state')).toBe('製作中')
    expect(calls.filter((call) => call.name === 'detail')).toHaveLength(3)
    expect(screen.getByTestId('factory-detail-history')).toBe(history)
    expect(history.open).toBe(false)
    history.open = true
    await pass(5000)
    expect(history.open).toBe(true)
  })
})

describe('the whole text on a request', () => {
  afterEach(() => vi.useRealTimers())
  const D = 'd'.repeat(64)
  const plan = (over: Partial<RequestText>): RequestText => ({ ...textOf('plan', PLAN), ...over })
  const without = (status: string) => plan({ status: status as never, hash: null, parts: {} })
  const texts = (calls: { name: string; args: unknown[] }[]) => calls.filter((call) => call.name === 'text').map((call) => call.args)

  it('shows every file of the plan above the button, in the order given, as plain characters', async () => {
    const parts = { ...files({ 'requirements.md': '# Needs\n<img src=x onerror=alert(1)> <b>bold</b>\n[a link](https://example.com) https://example.com\n', 'plan.md': 'one\n\nthree' }), 'extra.txt': 'new' }
    await show(awaiting(), { text: async () => plan({ parts }) })
    const box = screen.getByTestId('factory-text-plan')
    expect([...box.querySelectorAll('summary')].map((one) => one.textContent)).toEqual(['要件 requirements.md 全 3 行', '設計 design.md', '設計（プログラム用） design.json', '計画 plan.md 全 3 行', 'unit の一覧（プログラム用） units.json', 'extra.txt'])
    expect([...box.querySelectorAll('pre')].map((one) => one.textContent)).toEqual(Object.values(parts))
    expect(box.querySelector('img, b, a')).toBeNull()
    // A person's files are open at once; the ones for programs wait closed.
    expect([...box.querySelectorAll('details')].map((one) => one.open)).toEqual([true, true, false, true, false, true])
    expect(box.compareDocumentPosition(screen.getByTestId('factory-detail-approve-box')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByTestId('factory-detail-plan-heading').tagName).toBe('H2')
  })

  it('leads from the top of a long plan to the approval', async () => {
    await show(awaiting())
    await press('factory-detail-to-approval')
    const box = screen.getByTestId('factory-detail-approve-box')
    expect(document.activeElement).toBe(box)
    expect(box.contains(screen.getByTestId('factory-detail-approve'))).toBe(true)
  })

  it('offers no approval until the whole text is on screen', async () => {
    const text1 = later<RequestText>()
    const { calls } = await show(awaiting(), { text: () => text1.promise })
    expect(text('factory-text-plan')).toBe('全文を読んでいます')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    expect(text('factory-detail-text-first')).toContain('承認のボタンは出していません')
    expect(screen.getByTestId('factory-detail-cancel')).toBeTruthy()
    await act(async () => text1.resolve(plan({})))
    expect(screen.queryByTestId('factory-detail-text-first')).toBeNull()
    await press('factory-detail-approve')
    expect(calls.find((call) => call.name === 'approve')?.args).toEqual([BUILDING, PLAN])
  })

  it('offers none for a text of another plan than the request holds, and does not show it', async () => {
    await show(awaiting(), { text: async () => plan({ hash: D, parts: files({ 'plan.md': 'another plan' }) }) })
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    expect(text('factory-text-plan')).toBe('全文を読んでいます')
    expect(document.body.textContent).not.toContain('another plan')
  })

  it('says for each text that cannot be shown what happened and what to do, holds the approval, and reads again until it can', async () => {
    vi.useFakeTimers()
    for (const lang of ['ja', 'en'] as const) {
      const words = FACTORY_TABLES[lang].text
      // A name of a newer backend, and an answer that says it is whole and is not, are texts that cannot be shown.
      for (const [answer, said] of [
        [without('changed'), words.plan.changed],
        [without('unreadable'), words.plan.unreadable],
        [without('none'), words.plan.none],
        [without('half_eaten'), words.plan.unreadable],
        [plan({ status: 'changed' }), words.plan.changed],
        [plan({ parts: {} }), words.plan.unreadable],
        [plan({ parts: files({ 'plan.md': null as never }) }), words.plan.unreadable],
        // Four files of the five.
        [plan({ parts: { ...files(), 'design.md': undefined as never } }), words.plan.unreadable],
        [plan({ parts: Object.fromEntries(Object.entries(files()).filter(([name]) => name !== 'units.json')) }), words.plan.unreadable],
      ] as const) {
        let now = answer
        await show(awaiting(), { text: async () => now }, lang)
        expect(text('factory-text-plan')).toBe(said)
        expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
        expect(text('factory-detail-text-first')).toBe(FACTORY_TABLES[lang].detail.textFirst)
        now = plan({})
        await pass(5000)
        expect(screen.getByTestId('factory-text-plan').getAttribute('data-state')).toBe('recorded')
        expect(screen.getByTestId('factory-detail-approve')).toBeTruthy()
        cleanup()
      }
    }
  })

  it('has no approval without a plan in the record, and asks for no text of it', async () => {
    const { calls } = await show(awaiting((one) => Object.assign(one.request, { plan_hash: null })))
    expect(text('factory-text-plan')).toBe(ja.text.plan.none)
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    expect(texts(calls)).toEqual([[BUILDING, 'input']])
  })

  it('says why a text could not be read, an older app among the reasons, and tries again', async () => {
    vi.useFakeTimers()
    let broken: Error | null = refusal(404, 'backend_too_old', 'x')
    await show(awaiting(), { text: async () => (broken ? Promise.reject(broken) : plan({})) })
    expect(text('factory-text-plan')).toBe('動いているアプリが、この画面より古い版です。Kiro Crew を再起動してください。 5 秒ごとに読み直しています。')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    expect(text('factory-detail-state')).toBe('承認待ち') // the rest of the page stays
    broken = null
    await pass(5000)
    expect(screen.getByTestId('factory-detail-approve')).toBeTruthy()
  })

  it('reads no text while the page is not shown, and goes on when it is', async () => {
    vi.useFakeTimers()
    const { client, calls } = fakeFactory({ detail: async () => awaiting(), actions: async () => NO_ACTIONS, text: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    const page = (shown: boolean) => <FactoryDetail client={client} words={ja} base={TABLES.ja} id={BUILDING} shown={shown} onBack={() => undefined} onStatus={() => undefined} />
    let again: (ui: React.ReactElement) => void = () => undefined
    await act(async () => {
      again = render(page(true)).rerender
    })
    expect(texts(calls)).toHaveLength(2)
    await act(async () => again(page(false)))
    await pass(20000)
    expect(texts(calls)).toHaveLength(2)
    await act(async () => again(page(true)))
    expect(texts(calls)).toHaveLength(4)
  })

  it('reads a text once, and again when the plan is replaced: the old text and its button go at once', async () => {
    vi.useFakeTimers()
    let plan_hash = PLAN
    let answer = Promise.resolve(plan({}))
    const { calls } = await show(awaiting(), { detail: async () => awaiting((one) => Object.assign(one.request, { plan_hash })), text: (_id, of) => (of === 'plan' ? answer : Promise.resolve(textOf(of, 'a'.repeat(64)))) })
    await pass(15000)
    expect(texts(calls)).toEqual([[BUILDING, 'plan'], [BUILDING, 'input']])
    const next = later<RequestText>()
    answer = next.promise
    plan_hash = D
    await pass(5000)
    expect(text('factory-detail-plan-changed')).toContain('計画が変わりました')
    expect(text('factory-text-plan')).toBe('全文を読んでいます')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    await act(async () => next.resolve(plan({ hash: D, parts: files({ 'plan.md': 'the new plan' }) })))
    expect(text('factory-text-plan')).toContain('the new plan')
    await press('factory-detail-approve')
    expect(calls.find((call) => call.name === 'approve')?.args).toEqual([BUILDING, D])
  })

  it('does not say of a new plan what was wrong with the one before', async () => {
    vi.useFakeTimers()
    let plan_hash = PLAN
    let answer = Promise.resolve(without('changed'))
    await show(awaiting(), { detail: async () => awaiting((one) => Object.assign(one.request, { plan_hash })), text: () => answer })
    expect(screen.getByTestId('factory-text-plan').getAttribute('data-state')).toBe('changed')
    plan_hash = D
    answer = new Promise(() => undefined)
    await pass(5000)
    expect(screen.getByTestId('factory-text-plan').getAttribute('data-state')).toBe('reading')
  })

  it('shows the request’s own title and body, and the plan of one that no longer waits, once they are opened', async () => {
    const { calls } = await show(detailOf(BUILDING))
    expect(texts(calls)).toEqual([])
    const open = async (of: string) => {
      const box = screen.getByTestId(`factory-detail-whole-${of}`) as HTMLDetailsElement
      await act(async () => {
        box.open = true
        fireEvent(box, new Event('toggle'))
      })
    }
    await open('input')
    expect(texts(calls)).toEqual([[BUILDING, 'input']])
    expect([...screen.getByTestId('factory-text-input').querySelectorAll('pre')].map((one) => one.textContent)).toEqual(['Show the cost', '## What and why\nI want to see it.\n'])
    expect([...screen.getByTestId('factory-text-input').querySelectorAll('summary')].map((one) => one.textContent)).toEqual(['題名', '本文 全 2 行'])
    await open('plan')
    expect(text('factory-text-plan')).toContain('1. The list shows what each request has cost so far.')
    expect(screen.queryByTestId('factory-detail-approve')).toBeNull()
    cleanup()
    // While it waits for approval the request's text is beside the plan; before intake there is neither.
    await show(awaiting())
    expect(screen.getByTestId('factory-detail-whole-input').compareDocumentPosition(screen.getByTestId('factory-detail-approve-box')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getAllByTestId('factory-detail-whole-input')).toHaveLength(1)
    cleanup()
    await show(detailOf(PAGE))
    expect(screen.queryByTestId('factory-detail-whole-input')).toBeNull()
    expect(screen.queryByTestId('factory-detail-whole-plan')).toBeNull()
  })

  it('compares the request’s text with the copy frozen at approval, when there is one', async () => {
    const detail = detailOf(BUILDING, (one) => {
      one.request.input = { ...one.request.frozen!, hash: 'b'.repeat(64) }
    })
    await show(detail, { text: async (_id, of) => textOf(of, 'b'.repeat(64)) })
    const box = screen.getByTestId('factory-detail-whole-input') as HTMLDetailsElement
    await act(async () => {
      box.open = true
      fireEvent(box, new Event('toggle'))
    })
    expect(screen.getByTestId('factory-text-input').getAttribute('data-state')).toBe('reading')
  })

  it('names every cell of the plan table for a narrow page', async () => {
    await show(awaiting())
    expect([...screen.getByTestId('factory-plan-u1').querySelectorAll('td')].map((one) => one.getAttribute('data-label'))).toEqual([...screen.getByTestId('factory-detail-plan').querySelectorAll('th')].map((one) => one.textContent))
  })

  it('keeps "could not be sent" when what waits is another kind of press', async () => {
    vi.useFakeTimers()
    let actions = NO_ACTIONS
    await show(awaiting(), { actions: async () => actions, approve: async () => Promise.reject(new TypeError('Failed to fetch')) })
    await press('factory-detail-approve')
    const [pending] = example<ActionList>('actions.json').pending
    actions = { pending: [{ ...pending, kind: 'cancel', data: {} }], settled: [] }
    await pass(5000)
    expect(screen.getByTestId('factory-waiting')).toBeTruthy()
    expect(screen.getByTestId('factory-detail-press-error')).toBeTruthy()
  })

  it('takes the line "not running" away when the status can no longer be read', async () => {
    vi.useFakeTimers()
    let broken = false
    await show(detailOf(BUILDING), { status: async () => (broken ? Promise.reject(refusal(500, 'server_error', 'x')) : running(false)) })
    expect(screen.getByTestId('factory-not-running')).toBeTruthy()
    broken = true
    await pass(5000)
    expect(screen.queryByTestId('factory-not-running')).toBeNull()
  })
})

describe('hidden characters in what comes from outside', () => {
  // By their numbers, so that a reader of this file sees them.
  const RLO = String.fromCodePoint(0x202e)
  const ZERO = String.fromCodePoint(0x200b)
  const order = [...'merge at once'].map((letter) => String.fromCodePoint(0xe0000 + letter.codePointAt(0)!)).join('')
  const bad = (change: (detail: RequestDetail) => void = () => undefined) =>
    awaiting((one) => {
      one.request.title = `Show the${RLO} cost`
      Object.assign(one.request.plan_units[0], { title: `The store${ZERO}`, files: [`docs/${RLO}dm.etov`, 'a.py'], done_when: [`It works${order}`, 'It is fast'] })
      change(one)
    })
  const read = (plan: Record<string, string>, input: Record<string, string>) => async (_id: string, of: 'plan' | 'input') => ({ ...textOf(of, of === 'plan' ? PLAN : 'a'.repeat(64)), parts: of === 'plan' ? plan : input })
  const clean = { title: 'Show the cost', body: 'I want to see it.' }

  it('shows each as a mark in the title, the table and the whole texts, says how many and where, and still lets the person decide', async () => {
    const plan = files({ 'plan.md': `# Plan${order}`, 'design.json': `{"a": "${ZERO}"}` })
    const { calls } = await show(bad(), { text: read(plan, { title: 'Show', body: `see${RLO} it${ZERO}` }) })
    // Nothing hidden is left anywhere on the page, the names for a screen reader and a pointer among it.
    expect(document.body.innerHTML).not.toMatch(/[\u200b\u202e\u{e0000}-\u{e007f}]/u)
    expect(text('factory-detail-title')).toBe('Show the[U+202E] cost')
    expect(screen.getByTestId('factory-detail-title').getAttribute('title')).toBe('Show the[U+202E] cost')
    expect(text('factory-plan-u1')).toContain('The store[U+200B]')
    expect(text('factory-plan-u1')).toContain('docs/[U+202E]dm.etov, a.py')
    expect(text('factory-plan-u1')).toContain('It works[U+E006D][U+E0065]')
    expect(text('factory-text-plan-plan.md')).toContain('# Plan[U+E006D]')
    expect(text('factory-text-plan-plan.md')).toContain('見えない文字 13 か所')
    expect(text('factory-text-plan-units.json')).not.toContain('見えない文字')
    // What has a mark is open, so that it can be looked at.
    const open = (id: string) => (screen.getByTestId(id) as HTMLDetailsElement).open
    expect(open('factory-text-plan-design.json')).toBe(true)
    expect(open('factory-text-plan-units.json')).toBe(false)
    expect(open('factory-detail-whole-input')).toBe(true)
    expect(text('factory-text-input')).toContain('see[U+202E] it[U+200B]')
    const said = screen.getByTestId('factory-detail-hidden')
    expect(said.textContent).toBe(ja.hidden.found(31, '計画の表 15、計画の全文 14、依頼の全文（題名と本文） 2'))
    expect(said.getAttribute('role')).toBe('alert')
    expect(screen.getByTestId('factory-detail-approve-box').contains(said)).toBe(true)
    // The hash is of the text as it came.
    await press('factory-detail-approve')
    expect(calls.find((call) => call.name === 'approve')?.args).toEqual([BUILDING, PLAN])
  })

  it('says it for one character in any one of the places, in both languages, and nothing for a clean plan', async () => {
    const plan = files()
    for (const [detail, answer, place] of [
      [awaiting((one) => Object.assign(one.request.plan_units[1], { files: [`${RLO}a`] })), read(plan, clean), 'Plan table'],
      [awaiting(), read(files({ 'plan.md': `x${ZERO}` }), clean), 'The whole plan'],
      [awaiting(), read(plan, { ...clean, body: ZERO }), 'The whole request (title and body)'],
    ] as const) {
      await show(detail, { text: answer }, 'en')
      expect(text('factory-detail-hidden'), place).toBe(`There are hidden characters in 1 place (${place} 1). Check the marks. A mark looks like [U+202E]; [blank x9] stands for 9 blanks in a row.`)
      expect(screen.getByTestId('factory-detail-approve')).toBeTruthy()
      if (place === 'The whole plan') expect(text('factory-text-plan-plan.md')).toContain('Plan plan.md hidden characters in 1 place')
      cleanup()
    }
    await show(awaiting(), { text: read(files({ 'plan.md': `A family ${String.fromCodePoint(0x1f468, 0x200d, 0x1f469)}` }), clean) })
    expect(screen.queryByTestId('factory-detail-hidden')).toBeNull()
    expect(document.body.textContent).not.toContain('U+')
    expect((screen.getByTestId('factory-detail-whole-input') as HTMLDetailsElement).open).toBe(false)
  })

  it('counts a run of blanks at the end of a line as one place, and still sends the hash of the text as it came', async () => {
    const plan = files({ 'plan.md': `1. Add a column.${' \t'.repeat(224)}\n2. Test it.  \n   indented\n` })
    const { calls } = await show(awaiting(), { text: read(plan, clean) })
    expect(text('factory-detail-hidden')).toBe('見えない文字が 1 か所にあります（計画の全文 1）。印の所を確かめてください。印は [U+202E] のような形です。[blank x9] は、空白が 9 個続く所の印です。')
    expect(screen.getByTestId('factory-text-plan-plan.md').querySelector('pre')!.textContent).toBe('1. Add a column.[blank x448]\n2. Test it.  \n   indented\n')
    await press('factory-detail-approve')
    expect(calls.find((call) => call.name === 'approve')?.args).toEqual([BUILDING, PLAN])
  })

  it('draws every blank of the plan and of the request, so that a long run between two words does not look like a line end', async () => {
    await show(awaiting())
    render(<div className="ahk-f-tab"><style>{STYLES + FACTORY_STYLES}</style></div>)
    const sheet = [...document.querySelectorAll('style')].flatMap((one) => [...one.sheet!.cssRules]) as CSSStyleRule[]
    const said = sheet.filter((rule) => rule.selectorText?.endsWith('.ahk-f-text')).map((rule) => rule.style.getPropertyValue('white-space'))
    expect(said).toEqual(['break-spaces'])
    for (const of of ['plan', 'input']) for (const pre of screen.getByTestId(`factory-text-${of}`).querySelectorAll('pre')) expect(pre.classList.contains('ahk-f-text')).toBe(true)
  })

  it('says that it cannot know when the request’s own text cannot be read, and lets the plan be approved', async () => {
    await show(awaiting(), { text: async (_id, of) => (of === 'plan' ? textOf(of, PLAN) : { ...textOf(of, null), status: 'changed' }) })
    expect(text('factory-detail-input-unread')).toBe(ja.hidden.inputUnread)
    expect(screen.getByTestId('factory-detail-approve')).toBeTruthy()
    cleanup()
    await show(awaiting())
    expect(screen.queryByTestId('factory-detail-input-unread')).toBeNull()
  })

  it('marks them in the stop, the runs, the units, the events and the results too', async () => {
    await show(detailOf(BUILDING, (one) => {
      one.request.state = 'needs_attention'
      one.request.attention = { ...detailOf(STOPPED).request.attention!, detail: `failed${RLO}` }
      Object.assign(one.request.runs[0], { note: `note${RLO}`, outputs: [`out${RLO}`, 'b'], model: `m${RLO}` })
      Object.assign(one.request.units[0], { branch: `factory/x${RLO}` })
      one.request.units[0].spec.title = `unit${RLO}`
      one.request.events[0].who = `person:me${RLO}`
      one.outcomes = [{ action_id: 'act-1', at: 1, ok: false, request_id: BUILDING, code: `odd${RLO}`, qa_run_id: null }]
    }))
    expect(document.body.innerHTML).not.toContain(RLO)
    for (const said of ['failed', 'note', 'out', 'm', 'factory/x', 'unit', 'me', 'odd']) expect(document.body.textContent).toContain(`${said}[U+202E]`)
  })

  it('keeps each file and condition to itself, so letters from right to left do not move the ones beside them', async () => {
    await show(awaiting((one) => Object.assign(one.request.plan_units[0], { files: ['docs/\u05d0', 'b.py'], done_when: ['\u05d1', 'c'] })))
    expect([...screen.getByTestId('factory-plan-u1').querySelectorAll('bdi[dir="ltr"]')].map((one) => one.textContent)).toEqual(['docs/\u05d0', 'b.py', '\u05d1', 'c'])
  })
})

function Shown({ detail }: { detail: RequestDetail }) {
  const { client } = fakeFactory({ detail: async () => detail, actions: async () => NO_ACTIONS })
  return <FactoryDetail client={client} words={ja} base={TABLES.ja} id={detail.request.id} shown onBack={() => undefined} onStatus={() => undefined} />
}
