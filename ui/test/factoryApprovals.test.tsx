// Allowing a role to start from its request's page. The page talks to a made-up dashboard through the real client, so what
// is counted here is what would be sent. No real dashboard has answered any of this yet.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { APPROVALS_LEVEL, approvalsClient, questionOf, type Question } from '../src/factory/approvals'
import { FactoryDetail } from '../src/factory/FactoryDetail'
import { FOUND, STAGE_ROLE, WAITS } from '../src/factory/parts'
import { FACTORY_STYLES } from '../src/factory/styles'
import { FACTORY_TABLES } from '../src/factory/words'
import type { ActionList, FactoryStatus, Request, RequestDetail, RequestList, StageRun } from '../src/factoryTypes'
import { TABLES } from '../src/words'
import { example, fakeFactory, later, NO_ACTIONS, refusal, running, settledAs } from './factorySample'
import { fakeBackend, setApi } from './sample-app'
import { FakeApiError, setLocale, setSdkLevel, type FakeApi } from './sdk-stub'

const ID = 'req-0123456789ab'
const IMPLEMENT = 'u1:implement:1'
const VERIFY = 'u1:verify:1'
const LIST = '/api/approvals'
const ja = FACTORY_TABLES.ja.approval
const RLO = '\u202e'

type Asked = Record<string, unknown>
const runOf = (request: Request, id: string) => request.runs.find((run) => run.id === id)!

/** The example request with these runs waiting for permission. */
function waiting(ids: string[] = [IMPLEMENT], change: (detail: RequestDetail) => void = () => undefined): RequestDetail {
  const detail = example<RequestDetail>('request-detail.json')
  for (const id of ids) Object.assign(runOf(detail.request, id), { status: 'starting', ended_at: null, note: WAITS })
  change(detail)
  return detail
}

/** The question Kiro Crew 0.16.1 lists for a run: the first 80 characters of its task, in `spawn_run(...)`. */
function asked(detail: RequestDetail, id = IMPLEMENT, over: Asked = {}): Asked {
  const run = runOf(detail.request, id)
  const task = `Factory run: ${ID}/${run.unit_id ?? '-'}/${run.stage}/${run.attempt}\n\nYou are one stage of a software factory that runs without a person.`
  return { id: `spawn:${run.ref!.id}`, instance: `asking-${run.stage}`, source: 'subagent', tool: `spawn_run(${task.slice(0, 80)})`, tool_input: '', tool_purpose: '', slot: '', ts: 1798007000, ...over }
}

/** The dashboard's side: what it lists and how it answers a press, changed by the test as it goes. */
function dashboard(list: unknown = []) {
  const gets: string[] = []
  const posts: { path: string; body: unknown }[] = []
  const say = { list: async (): Promise<unknown> => list, press: async (): Promise<unknown> => ({ ok: true }) }
  const api = {
    get: (path: string) => (gets.push(path), say.list()),
    post: (path: string, body: unknown) => (posts.push({ path, body }), say.press()),
  } as unknown as FakeApi
  return { gets, posts, say, lists: (next: unknown) => void (say.list = async () => next), approvals: approvalsClient(api) }
}
const http = (status: number, body: unknown = { error: 'x' }) => async () => Promise.reject(new FakeApiError(status, JSON.stringify(body)))
/** What the SDK throws before it sends anything, while a permission is not approved. */
const notPermitted = async () => Promise.reject(new Error(`[app-sdk] App "agent-harness-kit" not permitted to access ${LIST}. Declared: [/x]`))
const asking = (): FactoryStatus => ({ ...running(true), warnings: ['runs_waiting_for_start_approval'] })

interface Shown {
  detail: RequestDetail
  status?: FactoryStatus
  board: ReturnType<typeof dashboard>
  lang?: 'ja' | 'en'
  noApprovals?: boolean
  over?: Parameters<typeof fakeFactory>[0]
}

async function show({ detail, status = asking(), board, lang = 'ja', noApprovals, over }: Shown) {
  const now = { detail, status }
  const fake = fakeFactory({ detail: async () => structuredClone(now.detail), status: async () => now.status, actions: async () => NO_ACTIONS, ...over })
  const page = (shown: boolean, language: 'ja' | 'en') => (
    <div className="ahk-f-tab">
      <FactoryDetail client={fake.client} approvals={noApprovals ? null : board.approvals} words={FACTORY_TABLES[language]} base={TABLES[language]} id={ID} shown={shown} onBack={() => undefined} onStatus={() => undefined} />
    </div>
  )
  let view!: ReturnType<typeof render>
  await act(async () => {
    view = render(page(true, lang))
  })
  return { ...fake, now, unmount: view.unmount, again: (shown: boolean, language = lang) => act(async () => view.rerender(page(shown, language))) }
}
const text = (id: string) => screen.getByTestId(id).textContent ?? ''
const there = (id: string) => screen.queryByTestId(id) !== null
const button = (id = IMPLEMENT) => screen.queryByTestId(`factory-start-allow-${id}`)
const press = (id = IMPLEMENT) =>
  act(async () => {
    fireEvent.click(button(id)!)
  })
const pass = (ms = 5000) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
const target = (path: string) => ({ path: decodeURIComponent(path.split('?')[0]), ...Object.fromEntries(new URLSearchParams(path.split('?')[1])) })

beforeEach(() => void vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('the client of the approvals', () => {
  it('gives out the questions about the runs it is asked for, as they came, and drops every other', async () => {
    const detail = waiting()
    const board = dashboard([null, 'x', asked(detail, IMPLEMENT, { tool_purpose: 'why', tool: `a${RLO}b`, slot: null }), asked(detail, VERIFY), { id: 'cron:1', instance: 'i', tool: 'rm -rf /' }])
    expect(await board.approvals.questions(['1122334455667788'])).toEqual([{ id: 'spawn:1122334455667788', instance: 'asking-implement', source: 'subagent', slot: '', text: `a${RLO}b`, input: '', purpose: 'why', at: 1798007000 }])
    expect(board.gets).toEqual([LIST])
    for (const odd of [{ approvals: [] }, null, 'no', undefined]) {
      board.lists(odd)
      await expect(board.approvals.questions(['1122334455667788'])).rejects.toThrow()
    }
  })

  it('allows the one question by its id, its session and its asking, under the name of the press', async () => {
    const board = dashboard()
    const question: Question = { id: 'spawn:1122334455667788', instance: 'one&two', source: 'subagent', slot: '', text: '', input: '', purpose: '', at: null }
    await board.approvals.allow(question, 'press-1')
    // The session is named even when it is empty: Kiro Crew refuses the target without it.
    expect(board.posts).toEqual([{ path: `${LIST}/spawn%3A1122334455667788/approve?origin=coordinator&slot=&instance=one%26two`, body: { response_id: 'press-1' } }])
    await board.approvals.allow({ ...question, slot: 'chat 1' }, 'press-1')
    expect(target(board.posts[1].path)).toEqual({ path: `${LIST}/spawn:1122334455667788/approve`, origin: 'coordinator', slot: 'chat 1', instance: 'one&two' })
    for (const odd of [{ ok: false }, { ok: 'true' }, null, undefined, 'ok']) {
      board.say.press = async () => odd
      await expect(board.approvals.allow(question, 'press-1')).rejects.toThrow()
    }
  })
})

describe('which question belongs to a run', () => {
  const detail = waiting([IMPLEMENT, '-:intake:1'])
  const { request } = detail
  const run = runOf(request, IMPLEMENT)
  const question = (over: Partial<Question> = {}): Question => {
    const one = asked(detail)
    return { id: one.id as string, instance: 'i', source: 'subagent', slot: '', text: one.tool as string, input: '', purpose: '', at: null, ...over }
  }
  const line = `Factory run: ${ID}/u1/implement/1`

  it('is the one with its id whose first line and role agree with the record', () => {
    const one = question()
    expect(questionOf(request, run, [question({ id: 'spawn:other' }), one])).toBe(one)
    const whole = runOf(request, '-:intake:1')
    const first = question({ id: `spawn:${whole.ref!.id}`, text: `spawn_run(Factory run: ${ID}/-/intake/1\nmore)` })
    expect(questionOf(request, whole, [first])).toBe(first)
    // A sentence of Kiro Crew's own before the call, and a task that is the line alone.
    for (const said of [`The sandbox is off. spawn_run(${line}\n\nYou)`, `spawn_run(${line})`, `spawn_run(${line}`]) expect(questionOf(request, run, [question({ text: said })]), said).not.toBeNull()
  })

  it.each<[string, Partial<Question>[], Partial<StageRun>]>([
    ['another id, the same text', [{ id: 'spawn:ffffffffffffffff' }], {}],
    ['the id without its kind', [{ id: '1122334455667788' }], {}],
    ['another request', [{ text: `spawn_run(Factory run: req-ba9876543210/u1/implement/1\n` }], {}],
    ['another unit', [{ text: `spawn_run(Factory run: ${ID}/u2/implement/1\n` }], {}],
    ['another stage, so another role', [{ text: `spawn_run(Factory run: ${ID}/u1/verify/1\n` }], {}],
    ['another attempt', [{ text: `spawn_run(Factory run: ${ID}/u1/implement/2\n` }], {}],
    ['an attempt that only begins the same', [{ text: `spawn_run(Factory run: ${ID}/u1/implement/12\n` }], {}],
    ['more words on the line', [{ text: `spawn_run(${line}x\n` }], {}],
    ['the line further down', [{ text: `spawn_run(Hello\n${line}\n` }], {}],
    ['the line in a second call', [{ text: `spawn_run(x) spawn_run(${line}\n` }], {}],
    ['no call at all', [{ text: `${line}\n` }], {}],
    ['no asking', [{ instance: '' }], {}],
    ['another kind of question', [{ source: 'cron' }], {}],
    ['two with the id', [{}, { instance: 'j' }], {}],
    ['two with the id, one without an asking', [{}, { instance: '' }], {}],
    ['none', [], {}],
    ['a role the stage does not have', [{}], { role: 'ahk-quality' }],
    ['a run found by the first line of its task', [{}], { note: `${WAITS}; ${FOUND}` }],
    ['the same before it waits', [{}], { note: FOUND }],
    ['a run that has begun', [{}], { status: 'running' }],
    ['a run without an id', [{}], { ref: null }],
  ])('is none for %s', (_name, questions, over) => {
    expect(questionOf(request, { ...run, ...over }, questions.map(question))).toBeNull()
  })

  it('knows the role of every stage', () => {
    for (const [stage, role] of Object.entries(STAGE_ROLE)) {
      const one = { ...run, stage, role } as StageRun
      const ask = question({ text: `spawn_run(Factory run: ${ID}/u1/${stage}/1\n` })
      expect(questionOf(request, one, [ask]), stage).toBe(ask)
      expect(questionOf(request, { ...one, role: 'ahk-crew' }, [ask]), stage).toBeNull()
    }
  })
})

describe('allowing a start on the page', () => {
  it('shows the role, the stage, the unit, the whole question and the button', async () => {
    const detail = waiting()
    await show({ detail, board: dashboard([asked(detail, IMPLEMENT, { tool_input: 'the input', tool_purpose: '' })]) })
    const box = screen.getByRole('group', { name: '始める許可: u1 · 実装' })
    expect([...box.querySelectorAll('dt, dd')].map((one) => one.textContent)).toEqual(['役', 'ahk-developer', '工程', '実装', 'unit', 'u1'])
    expect(text(`factory-start-question-${IMPLEMENT}`)).toBe(asked(detail).tool)
    expect(text(`factory-start-input-${IMPLEMENT}`)).toBe('the input')
    expect(there(`factory-start-purpose-${IMPLEMENT}`)).toBe(false)
    expect(within(box).getByRole('region', { name: 'Kiro Crew の問い: u1 · 実装 · ahk-developer' }).tabIndex).toBe(0)
    expect(box.textContent).toContain(ja.cut)
    expect(box.textContent).toContain(ja.final)
    expect(within(box).getByRole('button', { name: '許可する: u1 · 実装 · ahk-developer' }).textContent).toBe('許可する')
    expect(there(`factory-start-dead-${IMPLEMENT}`)).toBe(false)
    expect(there('factory-detail-start')).toBe(false) // neither "go to Approvals" nor "if it does not start"
  })

  it('names no unit for a stage of the whole request, and says which attempt from the second on', async () => {
    const detail = waiting(['-:intake:1'], (one) => void (runOf(one.request, '-:intake:1').attempt = 2))
    await show({ detail, board: dashboard([asked(detail, '-:intake:1')]), lang: 'en' })
    const box = screen.getByRole('group', { name: 'Permission to start: Intake' })
    expect([...box.querySelectorAll('dt, dd')].map((one) => one.textContent)).toEqual(['Role', 'ahk-product', 'Stage', 'Intake (attempt 2)'])
    expect(screen.getByRole('button', { name: 'Allow: Intake · ahk-product' })).toBeTruthy()
  })

  it('does not wait for the factory to say that the run waits', async () => {
    const detail = waiting([IMPLEMENT], (one) => void (runOf(one.request, IMPLEMENT).note = ''))
    await show({ detail, status: running(true), board: dashboard([asked(detail)]) })
    expect(button()).not.toBeNull()
  })

  it('shows the question as plain characters, with a mark for what is not seen, and matches it as it came', async () => {
    const detail = waiting()
    const odd = `${asked(detail).tool} <img src=x onerror=alert(1)> **b** ${RLO}[a](https://example.org)`
    await show({ detail, board: dashboard([asked(detail, IMPLEMENT, { tool: odd, tool_purpose: `p${RLO}` })]) })
    const shown = screen.getByTestId(`factory-start-question-${IMPLEMENT}`)
    expect(shown.textContent).toBe(odd.replace(RLO, '[U+202E]'))
    expect(shown.querySelector('bdi[dir="ltr"]')!.children).toHaveLength(0)
    expect(document.querySelector('img, [data-markdown]')).toBeNull()
    expect(document.body.innerHTML).not.toContain(RLO)
    expect(text(`factory-start-hidden-${IMPLEMENT}`)).toBe('見えない文字 2 か所')
    expect(button()).not.toBeNull()
    cleanup()
    // Hidden in the line that is compared, it is another line.
    await show({ detail, board: dashboard([asked(detail, IMPLEMENT, { tool: String(asked(detail).tool).replace('implement', `imple${RLO}ment`) })]) })
    expect(button()).toBeNull()
  })

  it('sends one yes for the one question, cannot be pressed while it does, says it was allowed, and goes once the run begins', async () => {
    const detail = waiting()
    const board = dashboard([asked(detail, IMPLEMENT, { slot: 'dashboard:chat-1' })])
    const answer = later<unknown>()
    board.say.press = () => answer.promise
    const { now } = await show({ detail, board })
    await act(async () => {
      fireEvent.click(button()!)
      fireEvent.click(button()!) // a second press before the page is drawn again
    })
    expect(board.posts).toHaveLength(1)
    expect(target(board.posts[0].path)).toEqual({ path: `${LIST}/spawn:1122334455667788/approve`, origin: 'coordinator', slot: 'dashboard:chat-1', instance: 'asking-implement' })
    expect((board.posts[0].body as { response_id: string }).response_id).toMatch(/^[0-9a-f]{32}$/)
    expect(button()!.textContent).toBe('送っています')
    expect(button()!.getAttribute('aria-label')).toBe('送っています: u1 · 実装 · ahk-developer')
    expect(button()!.getAttribute('aria-busy')).toBe('true')
    expect((button() as HTMLButtonElement).disabled).toBe(false) // it keeps the focus
    await press()
    board.lists([]) // Kiro Crew took it off the list before it answered
    await pass()
    expect(button()!.textContent).toBe('送っています')
    expect(board.posts).toHaveLength(1)
    await act(async () => answer.resolve({ ok: true, decision: {} }))
    expect(button()).toBeNull()
    expect(text(`factory-start-says-${IMPLEMENT}`)).toBe(ja.allowed)
    expect(screen.getByTestId(`factory-start-says-${IMPLEMENT}`).querySelector('[data-tone="ok"]')).not.toBeNull()
    expect(there('factory-detail-start')).toBe(false) // not "allowed" and "answer under Approvals" side by side
    // An old reading of the list does not bring the button back.
    board.lists([asked(detail)])
    await pass()
    expect(button()).toBeNull()
    expect(text(`factory-start-says-${IMPLEMENT}`)).toBe(ja.allowed)
    now.detail = waiting([], (one) => void Object.assign(runOf(one.request, IMPLEMENT), { status: 'running', ended_at: null, note: '' }))
    await pass()
    expect(there(`factory-start-${IMPLEMENT}`)).toBe(false)
    const reads = board.gets.length
    await pass(20000)
    expect(board.gets).toHaveLength(reads) // nothing waits, nothing is read
    expect(board.posts).toHaveLength(1)
  })

  it('answers one of two and leaves the other waiting', async () => {
    const detail = waiting([IMPLEMENT, VERIFY])
    const board = dashboard([asked(detail, VERIFY), asked(detail)])
    await show({ detail, board })
    // In the order of the table of runs, under names of their own.
    expect(screen.getAllByRole('button', { name: /^許可する/ }).map((one) => one.getAttribute('aria-label'))).toEqual(['許可する: u1 · 実装 · ahk-developer', '許可する: u1 · 検査 · ahk-quality'])
    await press(VERIFY)
    expect(board.posts.map(({ path }) => target(path).path)).toEqual([`${LIST}/spawn:99aabbccddeeff00/approve`])
    expect(button(VERIFY)).toBeNull()
    expect(text(`factory-start-says-${VERIFY}`)).toBe(ja.allowed)
    board.lists([asked(detail)])
    await pass()
    expect(button(IMPLEMENT)!.textContent).toBe('許可する')
    expect(text(`factory-start-says-${IMPLEMENT}`)).toBe('')
    expect(board.posts).toHaveLength(1)
  })

  it.each<[string, (detail: RequestDetail) => unknown[], (run: StageRun) => void]>([
    ['another run with the same text', (detail) => [asked(detail, IMPLEMENT, { id: 'spawn:ffffffffffffffff' })], () => undefined],
    ['a first line of another stage', (detail) => [asked(detail, VERIFY, { id: asked(detail).id })], () => undefined],
    ['a role the stage does not have', (detail) => [asked(detail)], (run) => void (run.role = 'ahk-quality')],
    ['a run found by the first line of its task', (detail) => [asked(detail)], (run) => void (run.note = `${WAITS}; ${FOUND}`)],
    ['a question without an asking', (detail) => [asked(detail, IMPLEMENT, { instance: undefined })], () => undefined],
    ['two questions of one id', (detail) => [asked(detail), asked(detail, IMPLEMENT, { instance: 'b' })], () => undefined],
    ['an empty list', () => [], () => undefined],
  ])('has no button and sends nothing for %s, and says to answer under Approvals', async (_name, list, change) => {
    const detail = waiting([IMPLEMENT], (one) => change(runOf(one.request, IMPLEMENT)))
    const board = dashboard(list(detail))
    await show({ detail, board })
    await pass(60000)
    expect(screen.queryAllByRole('button', { name: /^許可する/ })).toEqual([])
    expect(text('factory-detail-start')).toBe(ja.fallback)
    expect(screen.getByTestId('factory-detail-start').getAttribute('role')).toBe('status')
    expect(board.posts).toEqual([])
  })

  it('names the run it has no button for beside one that has', async () => {
    const detail = waiting([IMPLEMENT, VERIFY], (one) => void (runOf(one.request, VERIFY).note = `${WAITS}; ${FOUND}`))
    const board = dashboard([asked(detail), asked(detail, VERIFY)])
    await show({ detail, board })
    expect(text('factory-start-others')).toBe('ボタンを出せない実行: u1 · 検査 · ahk-quality')
    expect(text('factory-detail-start')).toContain(ja.fallback)
    await press()
    expect(text('factory-start-others')).toBe('ボタンを出せない実行: u1 · 検査 · ahk-quality') // not the one that was allowed
  })

  it.each<[string, () => Promise<unknown>, string, boolean]>([
    ['answered before', http(409, { error: 'this decision was already answered', code: 'already_resolved' }), ja.already, false],
    ['expired or gone', http(404, { error: 'not found or expired' }), ja.notFound, false],
    ['not the owner', http(403, { error: 'only the dashboard owner', code: 'approval_owner_required' }), ja.forbidden, true],
    ['a permission not approved', notPermitted, `${ja.notApproved} ${ja.appPage}`, true],
    ['no connection', async () => Promise.reject(new TypeError('Failed to fetch')), ja.unknown, true],
    ['a server error', http(500), `${ja.unknown}（HTTP 500）`, true],
    ['another conflict', http(409, { error: 'x', code: 'approval_ambiguous' }), `${ja.unknown}（HTTP 409）`, true],
    ['an answer that is no yes', async () => ({ ok: false }), ja.unknown, true],
  ])('says what happened and what to do, and never "allowed", for: %s', async (_name, answer, said, again) => {
    const detail = waiting()
    const board = dashboard([asked(detail)])
    board.say.press = answer
    await show({ detail, board })
    await press()
    const alert = screen.getByTestId(`factory-start-failed-${IMPLEMENT}`)
    expect(alert.textContent).toBe(said)
    expect(alert.getAttribute('role')).toBe('alert')
    expect(document.body.textContent).not.toContain('許可しました')
    expect(text(`factory-start-says-${IMPLEMENT}`)).toBe('')
    expect(button() !== null).toBe(again)
    await pass() // it stays after the next reading, and the button does not come back
    expect(text(`factory-start-failed-${IMPLEMENT}`)).toBe(said)
    expect(button() !== null).toBe(again)
    expect(board.posts).toHaveLength(1)
    if (!again) return
    board.say.press = async () => ({ ok: true })
    await press()
    expect(board.posts).toHaveLength(2)
    expect(board.posts[1]).toEqual(board.posts[0]) // the same press again, by its name too
    expect(text(`factory-start-says-${IMPLEMENT}`)).toBe(ja.allowed)
    expect(there(`factory-start-failed-${IMPLEMENT}`)).toBe(false)
  })

  it('leads to the app’s page where permissions are approved, in the same window', async () => {
    const detail = waiting()
    const board = dashboard([asked(detail)])
    board.say.press = notPermitted
    await show({ detail, board })
    await press()
    const link = within(screen.getByTestId(`factory-start-failed-${IMPLEMENT}`)).getByRole('link')
    expect([link.getAttribute('href'), link.getAttribute('target')]).toEqual(['/apps/detail/agent-harness-kit', null])
  })

  it('takes the button away when a press failed and the question is then gone', async () => {
    const detail = waiting()
    const board = dashboard([asked(detail)])
    board.say.press = http(502)
    await show({ detail, board })
    await press()
    board.lists([])
    await pass()
    expect(button()).toBeNull()
    expect(text(`factory-start-says-${IMPLEMENT}`)).toBe(ja.vanished)
    expect(there(`factory-start-failed-${IMPLEMENT}`)).toBe(false)
  })

  it('says a question is new when another takes its place, with a button and a press of its own', async () => {
    const detail = waiting()
    const board = dashboard([asked(detail)])
    board.say.press = http(500)
    await show({ detail, board })
    await press()
    const before = button()
    board.lists([asked(detail, IMPLEMENT, { instance: 'second' })])
    await pass()
    expect(button()).not.toBe(before) // a press begun on the first lands on nothing
    fireEvent.click(before!)
    expect(board.posts).toHaveLength(1)
    expect(text(`factory-start-says-${IMPLEMENT}`)).toBe(ja.replaced)
    expect(there(`factory-start-failed-${IMPLEMENT}`)).toBe(false)
    await press()
    expect(target(board.posts[1].path)).toMatchObject({ instance: 'second' })
    expect(board.posts[1].body).not.toEqual(board.posts[0].body)
    cleanup()
    // Also when nobody pressed.
    const other = dashboard([asked(detail)])
    await show({ detail, board: other })
    other.lists([asked(detail, IMPLEMENT, { instance: 'second' })])
    await pass()
    expect(text(`factory-start-says-${IMPLEMENT}`)).toBe(ja.replaced)
    expect(other.posts).toEqual([])
  })

  it('sends nothing unless it is pressed: not by the clock, a change of language, or leaving and coming back', async () => {
    const detail = waiting([IMPLEMENT, VERIFY])
    const board = dashboard([asked(detail), asked(detail, VERIFY)])
    const { again, unmount } = await show({ detail, board })
    await pass(10 * 60_000)
    await again(true, 'en')
    expect(screen.getAllByRole('button', { name: /^Allow: / })).toHaveLength(2)
    await pass()
    await again(false)
    const reads = board.gets.length
    await pass(60_000)
    expect(board.gets).toHaveLength(reads) // not read either while the page is not the one on screen
    await again(true)
    await pass()
    expect(board.gets.length).toBeGreaterThan(reads)
    button()!.focus()
    button()!.blur()
    unmount()
    await show({ detail, board })
    await pass(60_000)
    expect(button()).not.toBeNull()
    expect(board.posts).toEqual([])
  })

  it('says how to approve the missing permission and that Approvals works meanwhile, and the rest of the page works', async () => {
    const detail = waiting()
    const board = dashboard()
    board.say.list = notPermitted
    await show({ detail, board })
    const box = screen.getByTestId('factory-start-denied')
    expect(box.textContent).toBe(`${ja.notApproved} ${ja.appPage}`)
    expect(box.textContent).toContain('Approvals で答えられます')
    expect(within(box).getByRole('link').getAttribute('href')).toBe('/apps/detail/agent-harness-kit')
    expect(there('factory-detail-start')).toBe(false)
    expect(there('factory-start-unread')).toBe(false)
    expect(there('factory-detail-plan')).toBe(true)
    expect(screen.getByTestId('factory-detail-runs').querySelectorAll('tbody tr')).toHaveLength(9)
    fireEvent.click(screen.getByTestId('factory-detail-cancel'))
    expect(there('factory-detail-cancel-ask')).toBe(true)
    // Approved meanwhile: the next reading has the question.
    board.lists([asked(detail)])
    await pass()
    expect(there('factory-start-denied')).toBe(false)
    expect(button()).not.toBeNull()
    // And taken back: no button that could only fail.
    board.say.list = notPermitted
    await pass()
    expect(there('factory-start-denied')).toBe(true)
    expect(button()).toBeNull()
  })

  it('does not say that a question is gone when it is the list that cannot be read any more', async () => {
    const detail = waiting()
    const board = dashboard([asked(detail)])
    board.say.press = notPermitted
    await show({ detail, board })
    await press()
    board.say.list = notPermitted
    await pass()
    expect(there(`factory-start-${IMPLEMENT}`)).toBe(false)
    expect(text('factory-start-denied')).toContain(ja.notApproved)
  })

  it('takes the button away when the question was answered under Approvals', async () => {
    const detail = waiting()
    const board = dashboard([asked(detail)])
    await show({ detail, board })
    board.lists([])
    await pass()
    expect(there(`factory-start-${IMPLEMENT}`)).toBe(false)
    expect(text('factory-detail-start')).toBe(ja.fallback) // "if you already did, ..."
    expect(board.posts).toEqual([])
  })

  it('shows the new question on the same page after a stop and "resume"', async () => {
    const stopped = waiting([], (one) => {
      Object.assign(runOf(one.request, IMPLEMENT), { status: 'blocked_on_approval', ended_at: 2 })
      Object.assign(one.request, { state: 'needs_attention', attention: { reason: 'awaiting_tool_approval', detail: '', since: 1, unit_id: 'u1', resume_to: 'building', actions: ['resume', 'cancel'] } })
    })
    const board = dashboard([])
    let actions: ActionList = NO_ACTIONS
    const { now, calls } = await show({ detail: stopped, board, over: { actions: async () => actions, resume: async () => ({ action: (actions = example<ActionList>('actions.json')).pending[0] }) } })
    expect(board.gets).toEqual([])
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-detail-resume'))
    })
    expect(calls.some((call) => call.name === 'resume')).toBe(true)
    const next = waiting([], (one) => void one.request.runs.push({ ...runOf(one.request, IMPLEMENT), id: 'u1:implement:2', attempt: 2, status: 'starting', ended_at: null, note: WAITS, ref: { kind: 'subagent', id: 'abcdefabcdefabcd' } }))
    now.detail = next
    actions = settledAs(true, 'taken', ID)
    board.lists([asked(next, 'u1:implement:2', { instance: 'again' })])
    await pass()
    await pass()
    await press('u1:implement:2')
    expect(board.posts.map(({ path }) => target(path))).toEqual([{ path: `${LIST}/spawn:abcdefabcdefabcd/approve`, origin: 'coordinator', slot: '', instance: 'again' }])
  })
})

describe('what stands there when there is no question', () => {
  it('reads nothing and says nothing without a run that starts, or for a request that is over', async () => {
    for (const change of [
      (one: RequestDetail) => void (runOf(one.request, IMPLEMENT).status = 'running'),
      (one: RequestDetail) => void (one.request.state = 'done'),
      (one: RequestDetail) => void (one.request.state = 'cancelled'),
    ]) {
      const detail = waiting([IMPLEMENT], change)
      const board = dashboard([asked(detail)])
      await show({ detail, board })
      await pass()
      expect(board.gets).toEqual([])
      expect(text('factory-start')).toBe('')
      cleanup()
    }
  })

  it('reads nothing on a Kiro Crew too old for it, and says what it said before', async () => {
    const detail = waiting()
    const board = dashboard([asked(detail)])
    await show({ detail, board, noApprovals: true })
    await pass()
    expect(text('factory-detail-start')).toBe(ja.fallback)
    cleanup()
    await show({ detail, board, noApprovals: true, status: running(true) })
    expect(text('factory-detail-start')).toBe(FACTORY_TABLES.ja.now.startHint)
    expect(board.gets).toEqual([])
  })

  it('says it is reading until the first answer, only when it knows that a run waits', async () => {
    const detail = waiting()
    const answer = later<unknown>()
    const board = dashboard()
    board.say.list = () => answer.promise
    await show({ detail, board })
    expect(text('factory-start-reading')).toBe(ja.reading)
    expect(there('factory-detail-start')).toBe(false)
    await act(async () => answer.resolve([asked(detail)]))
    expect(there('factory-start-reading')).toBe(false)
    expect(button()).not.toBeNull()
    cleanup()
    board.say.list = () => later<unknown>().promise
    await show({ detail, board, status: running(true) })
    expect(there('factory-start-reading')).toBe(false)
    expect(text('factory-detail-start')).toBe(FACTORY_TABLES.ja.now.startHint)
  })

  it('says why the list cannot be read, keeps a question that was read before, and goes on reading', async () => {
    const detail = waiting()
    const board = dashboard()
    board.say.list = http(500, { error: 'server_error', message: 'x' })
    await show({ detail, board })
    expect(text('factory-start-unread')).toContain(ja.unread)
    expect(text('factory-start-unread').length).toBeGreaterThan(ja.unread.length + 5) // and the reason
    expect(text('factory-detail-start')).toBe(ja.fallback)
    board.lists([asked(detail)])
    await pass()
    expect(there('factory-start-unread')).toBe(false)
    board.lists({ not: 'a list' })
    await pass()
    expect(text('factory-start-unread')).toBe(ja.stale)
    await press()
    expect(target(board.posts[0].path)).toMatchObject({ instance: 'asking-implement' })
    cleanup()
    // Not known to wait: the old hint, beside why nothing can be read.
    board.say.list = http(500)
    await show({ detail, board, status: running(true) })
    expect(there('factory-start-unread')).toBe(true)
    expect(text('factory-detail-start')).toBe(FACTORY_TABLES.ja.now.startHint)
  })

  it('says before and after the press that the page stands still while the factory does not run', async () => {
    const detail = waiting()
    await show({ detail, status: running(false), board: dashboard([asked(detail)]) })
    expect(text(`factory-start-dead-${IMPLEMENT}`)).toBe(ja.deadBefore)
    await press()
    expect(text(`factory-start-says-${IMPLEMENT}`)).toBe(ja.allowedDead)
  })
})

describe('a request that is being cancelled', () => {
  const cancel = async () => {
    fireEvent.click(screen.getByTestId('factory-detail-cancel'))
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-detail-cancel-yes'))
    })
  }

  it('has no button from the press until the factory answers, nor after it took it, and has one again when it was refused', async () => {
    const detail = waiting()
    for (const [ok, code] of [[true, 'taken'], [false, 'not_valid']] as const) {
      const board = dashboard([asked(detail)])
      let actions: ActionList = NO_ACTIONS
      const sent = later<unknown>()
      const [pending] = example<ActionList>('actions.json').pending
      await show({ detail, board, over: { actions: async () => actions, cancel: async () => (await sent.promise, (actions = { pending: [{ ...pending, kind: 'cancel', request_id: ID }], settled: [] }), { action: actions.pending[0] }) } })
      await cancel()
      expect(button()).toBeNull()
      expect(text(`factory-start-says-${IMPLEMENT}`)).toBe(ja.cancelPending)
      await act(async () => sent.resolve(null))
      await pass()
      expect(button()).toBeNull()
      actions = settledAs(ok, code, ID)
      await pass()
      expect(screen.getByTestId('factory-settled').getAttribute('data-ok')).toBe(String(ok))
      expect(button() === null, code).toBe(ok)
      expect(board.posts).toEqual([])
      cleanup()
    }
  })

  it('takes the button away after a press that failed, too', async () => {
    const detail = waiting()
    const board = dashboard([asked(detail)])
    board.say.press = http(500)
    await show({ detail, board })
    await press()
    expect(button()).not.toBeNull()
    await cancel()
    expect(button()).toBeNull()
    expect(text(`factory-start-says-${IMPLEMENT}`)).toBe(ja.cancelPending)
  })

  it('keeps the button while another press waits', async () => {
    const detail = waiting()
    await show({ detail, board: dashboard([asked(detail)]), over: { actions: async () => ({ pending: [{ ...example<ActionList>('actions.json').pending[0], kind: 'resume', request_id: ID }], settled: [] }) } })
    expect(there('factory-waiting')).toBe(true)
    expect(button()).not.toBeNull()
  })
})

describe('the focus and what a screen reader hears', () => {
  it('says once which starts can be allowed, and draws nothing again on every reading', async () => {
    const detail = waiting([IMPLEMENT, VERIFY])
    const board = dashboard([asked(detail), asked(detail, VERIFY)])
    await show({ detail, board })
    const ready = screen.getByTestId('factory-start-ready')
    expect([ready.getAttribute('role'), ready.className]).toEqual(['status', 'ahk-hidden'])
    expect(ready.textContent).toBe('始める許可を出せます: u1 · 実装 · ahk-developer、u1 · 検査 · ahk-quality')
    expect(document.activeElement).toBe(document.body) // a box that comes takes no focus
    const seen: string[] = []
    const watch = new MutationObserver((records) => records.forEach((one) => seen.push(one.type)))
    watch.observe(screen.getByTestId('factory-start'), { childList: true, characterData: true, attributes: true, subtree: true })
    await pass(30_000)
    expect(board.gets.length).toBeGreaterThan(5)
    expect(seen).toEqual([])
    watch.disconnect()
    await press()
    expect(ready.textContent).toBe('始める許可を出せます: u1 · 検査 · ahk-quality')
  })

  it.each<[string, () => Promise<unknown>, string]>([
    ['allowed', async () => ({ ok: true }), 'factory-start-says'],
    ['answered before', http(409, { error: 'x', code: 'already_resolved' }), 'factory-start-failed'],
    ['gone', http(404), 'factory-start-failed'],
  ])('moves from the button to what is said in its place: %s', async (_name, answer, at) => {
    const detail = waiting()
    const board = dashboard([asked(detail)])
    board.say.press = answer
    const { now } = await show({ detail, board })
    button()!.focus()
    await press()
    expect(document.activeElement).toBe(screen.getByTestId(`${at}-${IMPLEMENT}`))
    // The box goes too: to the part of the page it stood in, not to the top.
    now.detail = waiting([])
    await pass()
    expect(document.activeElement).toBe(screen.getByTestId('factory-start'))
  })

  it('stays on the button while it sends and when it can be pressed again, and is left alone elsewhere', async () => {
    const detail = waiting()
    const board = dashboard([asked(detail)])
    board.say.press = http(500)
    await show({ detail, board })
    button()!.focus()
    await press()
    expect(document.activeElement).toBe(button())
    board.lists([])
    await pass()
    expect(document.activeElement).toBe(screen.getByTestId(`factory-start-says-${IMPLEMENT}`)) // the button went, with the question
    cleanup()
    const other = dashboard([asked(detail)])
    await show({ detail, board: other })
    button()!.focus()
    screen.getByTestId('factory-detail-back').focus()
    other.lists([])
    await pass()
    expect(document.activeElement).toBe(screen.getByTestId('factory-detail-back'))
  })

  it('does not come back to a page the person has left with it, and does when only the window lost it', async () => {
    const detail = waiting()
    for (const leave of [true, false]) {
      const board = dashboard([asked(detail)])
      await show({ detail, board })
      button()!.focus()
      // A window that is left blurs the button too, and the button stays the one with the focus.
      if (leave) button()!.blur()
      else fireEvent.blur(button()!)
      board.lists([])
      await pass()
      expect(document.activeElement).toBe(leave ? document.body : screen.getByTestId('factory-start'))
      cleanup()
    }
  })

  it('writes the small print of a box in the colour of the text: the muted one is too faint on its background', () => {
    expect(FACTORY_STYLES).toMatch(/\.ahk-f-approve \.ahk-note, [^{]*dt { color: var\(--text\); }/)
  })

  it('draws the ring of the focus in the colour of the theme', () => {
    expect(FACTORY_STYLES).toMatch(/\.ahk-f-text:focus-visible[^{]*{ outline: 2px solid var\(--accent\)/)
  })
})

describe('the whole app', () => {
  const FACTORY = '/apps/agent-harness-kit/api/factory'
  const open = async (level: number) => {
    vi.useRealTimers()
    setSdkLevel(level)
    const detail = waiting()
    const backend = fakeBackend({
      [`${FACTORY}/requests`]: () => ({ now: detail.now, requests: [{ request: detail.request, cost: detail.cost, current: detail.current }] }) satisfies RequestList,
      [`${FACTORY}/requests/detail`]: () => detail,
      [`${FACTORY}/status`]: asking,
      [`${FACTORY}/settings`]: () => example('settings.json'),
      [`${FACTORY}/actions`]: () => NO_ACTIONS,
      [LIST]: () => [asked(detail)],
      [`${LIST}/spawn%3A1122334455667788/approve?origin=coordinator&slot=&instance=asking-implement`]: () => ({ ok: true }),
    })
    setApi(backend.api)
    render(<App />)
    fireEvent.click(screen.getByTestId('tab-factory'))
    fireEvent.click(await screen.findByTestId(`factory-open-${ID}`))
    await waitFor(() => expect(there('factory-detail')).toBe(true))
    return backend
  }
  afterEach(() => setSdkLevel(7))

  it('allows the start from the factory tab, in the language of the dashboard', async () => {
    const { gets, posts } = await open(APPROVALS_LEVEL)
    await waitFor(() => expect(button()).not.toBeNull())
    act(() => setLocale('en'))
    expect(button()!.getAttribute('aria-label')).toBe('Allow: u1 · Implement · ahk-developer')
    expect(posts).toEqual([])
    await press()
    expect(text(`factory-start-says-${IMPLEMENT}`)).toBe(FACTORY_TABLES.en.approval.allowed)
    expect(posts).toHaveLength(1)
    expect(gets).toContain(LIST)
  })

  it('does not read the list on a dashboard whose permissions have no `*` inside a path', async () => {
    const { gets, posts } = await open(APPROVALS_LEVEL - 1)
    await waitFor(() => expect(text('factory-detail-start')).toBe(ja.fallback))
    expect(button()).toBeNull()
    expect(gets).not.toContain(LIST)
    expect(posts).toEqual([])
  })

  it('says what went wrong in the same sentence as the rest of the page', async () => {
    const detail = waiting()
    const board = dashboard()
    board.say.list = async () => Promise.reject(refusal(500, 'server_error', 'x'))
    await show({ detail, board, lang: 'en' })
    expect(text('factory-start-unread')).toMatch(/^The question about the start cannot be read\. Trying again every 5 seconds\. \S/)
  })
})
