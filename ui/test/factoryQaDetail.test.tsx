// One QA run's page: the verdict and the five stages from the example answers, the report with its marks, the pull request's
// text behind its heading, the stop with its two buttons, and the narrow layout of the stages table.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { questionOf, type Question } from '../src/factory/approvals'
import { QaDetail } from '../src/factory/QaDetail'
import { FACTORY_NARROW_STYLES } from '../src/factory/styles'
import { FACTORY_TABLES } from '../src/factory/words'
import type { ActionAccepted, ActionList, QaDetail as QaDetailAnswer, QaText, RequestBody } from '../src/factoryTypes'
import { dollars, TABLES } from '../src/words'
import { example, fakeFactory, NO_ACTIONS, refusal, running } from './factorySample'

const ja = FACTORY_TABLES.ja
const STOPPED = 'qa-21e6dbf2940d'
const CHECKING = 'qa-453ca434311f'
const REPORTED = 'qa-e81f4494ea4f'
const BOARD = ['qa_function', 'qa_security', 'qa_release', 'qa_experience', 'qa_acceptance']

async function show(over: Parameters<typeof fakeFactory>[0] = {}, id = REPORTED, lang: 'ja' | 'en' = 'ja') {
  const fake = fakeFactory({ actions: async () => NO_ACTIONS, ...over })
  const onBack = vi.fn()
  const onStatus = vi.fn()
  await act(async () => {
    render(<QaDetail client={fake.client} words={FACTORY_TABLES[lang]} base={TABLES[lang]} id={id} shown onBack={onBack} onStatus={onStatus} />)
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
const stageRows = () => [...screen.getByTestId('factory-qa-detail-stages').querySelectorAll('tbody tr')]

describe('QaDetail', () => {
  afterEach(() => vi.useRealTimers())

  it('shows the reported run whole: the target with its link, the state, the verdict, the pinned head', async () => {
    await show()
    expect(text('factory-qa-detail-title')).toBe('Show the cost of each request on the list')
    expect(text('factory-qa-detail-target')).toBe('PR #7')
    expect(text('factory-qa-detail-source')).toContain('PR が開いた')
    expect(text('factory-qa-detail-source')).toContain(REPORTED)
    const link = screen.getByTestId('factory-qa-detail-link')
    expect([link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel'), link.textContent]).toEqual(['https://github.com/example-org/example-app/pull/7', '_blank', 'noopener noreferrer', `GitHub で開く${ja.list.newWindow}`])
    expect(text('factory-qa-detail-state')).toBe('報告済み')
    expect(text('factory-qa-detail-verdict')).toBe('READY（出せる）')
    expect(screen.getByTestId('factory-qa-detail-verdict').getAttribute('data-tone')).toBe('ok')
    expect(text('factory-qa-detail-pinned')).toContain('検分するのは commit 444444444444 です。その後の push では変わりません。')
    expect(text('factory-qa-detail-pinned')).toContain('4'.repeat(40))
    expect(screen.queryByTestId('factory-qa-detail-now')).toBeNull() // over: nothing goes on
    expect(screen.queryByTestId('factory-qa-detail-no-recipe')).toBeNull()
    expect(text('factory-qa-detail-writes')).toBe(ja.qa.writesNote)
    // The facts: the head whole, the base, who started it, when.
    expect(text('factory-qa-detail-facts')).toContain('4'.repeat(40))
    expect(text('factory-qa-detail-facts')).toContain('5555555')
    expect(text('factory-qa-detail-facts')).toContain('maintainer')
  })

  it('lists the five stages in board order, each with its role, its verdict and its one-line summary', async () => {
    await show()
    const rows = stageRows()
    expect(rows.map((row) => row.getAttribute('data-testid'))).toEqual(BOARD.map((stage) => `factory-qa-stage-${stage}`))
    expect(rows.map((row) => row.children[0].textContent)).toEqual(['QA: 動くか', 'QA: 安全', 'QA: リリースの形', 'QA: 使う人の目', 'QA: 約束'])
    expect(rows.map((row) => row.children[1].textContent)).toEqual(['ahk-quality', 'ahk-devsecops', 'ahk-pipeline-deploy', 'ahk-design', 'ahk-product-lead'])
    expect(rows.map((row) => row.children[2].textContent)).toEqual(Array(5).fill('READY（出せる）'))
    expect(rows.map((row) => row.children[2].querySelector('[data-verdict]')!.getAttribute('data-tone'))).toEqual(Array(5).fill('ok'))
    const detail = example<QaDetailAnswer>('qa-detail.json')
    expect(rows.map((row) => row.children[3].textContent)).toEqual(detail.run.verdicts.map((one) => one.summary))
    // A NOT-READY stage in the danger colour.
    cleanup()
    detail.run.verdicts[1] = { ...detail.run.verdicts[1], verdict: 'NOT-READY', summary: 'A token is in the tree.' }
    detail.run.verdict = 'NOT-READY'
    await show({ qaDetail: async () => detail })
    expect([text('factory-qa-stage-verdict-qa_security'), screen.getByTestId('factory-qa-stage-verdict-qa_security').getAttribute('data-tone')]).toEqual(['NOT-READY（出せない）', 'warn'])
    expect(text('factory-qa-stage-summary-qa_security')).toBe('A token is in the tree.')
    expect([text('factory-qa-detail-verdict'), screen.getByTestId('factory-qa-detail-verdict').getAttribute('data-tone')]).toEqual(['NOT-READY（出せない）', 'warn'])
  })

  it('shows the whole report as the factory composed it, as characters, read once', async () => {
    const { calls } = await show()
    const report = screen.getByTestId('factory-qa-text-report')
    expect(report.getAttribute('data-state')).toBe('recorded')
    const pre = report.querySelector('pre')!
    expect(pre.textContent).toContain('Verdict: READY')
    // The Markdown as characters: the table and a heading per stage, whichever form the factory gives the cells.
    expect(pre.textContent).toContain('qa_function')
    expect(pre.textContent).toContain('ahk-quality')
    expect(pre.textContent).toContain('| READY |')
    expect(pre.textContent).toContain('\n### ')
    expect(pre.querySelector('table, h3, details')).toBeNull() // not drawn as HTML
    expect(report.querySelector('summary')!.textContent).toContain('報告')
    expect(calls.filter((call) => call.name === 'qaText').map((call) => call.args)).toEqual([[REPORTED, 'report']])
  })

  it("says over the report of a tag's run where it stands with GitHub: on its way, or given up with the error, and nothing once sent", async () => {
    const detail = example<QaDetailAnswer>('qa-detail.json')
    detail.run.source = { ...detail.run.source, kind: 'tag', pr_number: null, tag: 'v0.3.0', url: 'https://github.com/example-org/example-app/releases/tag/v0.3.0' }
    detail.report = 'failed'
    detail.report_error = 'comment_on_commit: HTTP 502'
    await show({ qaDetail: async () => detail })
    expect(text('factory-qa-detail-report-failed')).toBe('報告は 3 回試しても GitHub に書けませんでした: comment_on_commit: HTTP 502。報告はこのページに在ります。')
    expect(screen.getByTestId('factory-qa-detail-report-failed').getAttribute('role')).toBe('note')
    expect(screen.queryByTestId('factory-qa-detail-report-sending')).toBeNull()
    expect(screen.getByTestId('factory-qa-text-report').getAttribute('data-state')).toBe('recorded') // the report itself is still here
    cleanup()
    detail.report_error = null // a ledger that says `failed` without the error: the sentence without it
    await show({ qaDetail: async () => detail })
    expect(text('factory-qa-detail-report-failed')).toBe('報告は 3 回試しても GitHub に書けませんでした。報告はこのページに在ります。')
    cleanup()
    detail.report = 'sending'
    await show({ qaDetail: async () => detail })
    expect(text('factory-qa-detail-report-sending')).toBe('報告を GitHub に送っています。')
    expect(screen.queryByTestId('factory-qa-detail-report-failed')).toBeNull()
    cleanup()
    for (const report of ['sent', null] as const) {
      detail.report = report
      await show({ qaDetail: async () => detail })
      expect(screen.queryByTestId('factory-qa-detail-report-sending')).toBeNull()
      expect(screen.queryByTestId('factory-qa-detail-report-failed')).toBeNull()
      cleanup()
    }
    // A run from the page writes nothing to GitHub, so nothing is said of a report there, whatever the ledger holds.
    detail.run.source = { ...detail.run.source, kind: 'page', tag: null, ref: 'feature/cost-column' }
    detail.report = 'failed'
    detail.report_error = 'x'
    await show({ qaDetail: async () => detail })
    expect(screen.queryByTestId('factory-qa-detail-report-failed')).toBeNull()
    cleanup()
    // In English, on a pull request's run.
    detail.run.source = { ...detail.run.source, kind: 'pull_request', pr_number: 7, ref: null }
    await show({ qaDetail: async () => detail }, REPORTED, 'en')
    expect(text('factory-qa-detail-report-failed')).toBe('The report could not be posted to GitHub after three tries: x. It is on this page.')
  })

  it('marks what is drawn as nothing in the report, like the plan, and counts the marks', async () => {
    const answer = example<QaText>('qa-text.json')
    answer.parts.report = `Verdict: READY${String.fromCodePoint(0x202e)}\nsee docs${String.fromCodePoint(0x200b)}/x`
    await show({ qaText: async () => answer })
    const pre = screen.getByTestId('factory-qa-text-report').querySelector('pre')!
    expect(pre.textContent).toBe('Verdict: READY[U+202E]\nsee docs[U+200B]/x')
    expect(text('factory-qa-text-report')).toContain('見えない文字 2 か所')
  })

  it("says so while the report is not there yet, and when the factory's copy cannot be read", async () => {
    await show({}, CHECKING)
    expect(text('factory-qa-text-report')).toBe(ja.qa.noReport)
    cleanup()
    await show({ qaText: async () => ({ id: REPORTED, of: 'report', status: 'unreadable', parts: {} }) })
    expect(text('factory-qa-text-report')).toBe(ja.qa.textUnreadable)
    cleanup()
    await show({ qaText: async () => ({ id: REPORTED, of: 'report', status: 'none', parts: {} }) })
    expect(text('factory-qa-text-report')).toBe(ja.qa.noReport)
    cleanup()
    await show({ qaText: async () => Promise.reject(refusal(500, 'state_unreadable', 'x')) })
    expect(text('factory-qa-text-report')).toBe(`${ja.errors.state_unreadable} ${ja.text.again}`)
  })

  it("reads the pull request's title and body only when their heading is opened", async () => {
    const { calls } = await show()
    const whole = screen.getByTestId('factory-qa-detail-whole-pr') as HTMLDetailsElement
    expect(whole.querySelector('summary')!.textContent).toBe(ja.qa.prHeading)
    expect(calls.filter((call) => call.name === 'qaText' && call.args[1] === 'pr')).toHaveLength(0)
    await act(async () => {
      whole.open = true
      fireEvent(whole, new Event('toggle'))
    })
    expect(calls.filter((call) => call.name === 'qaText' && call.args[1] === 'pr')).toHaveLength(1)
    expect(text('factory-qa-text-pr-title')).toContain('題名')
    expect(screen.getByTestId('factory-qa-text-pr-title').querySelector('pre')!.textContent).toBe('Show the cost of each request on the list')
    expect(screen.getByTestId('factory-qa-text-pr-body').querySelector('pre')!.textContent).toContain('The list shows')
  })

  it("names a tag's message for a tag, and has no such heading for a branch", async () => {
    await show({}, CHECKING)
    expect(screen.getByTestId('factory-qa-detail-whole-pr').querySelector('summary')!.textContent).toBe(ja.qa.tagHeading)
    expect(text('factory-qa-detail-target')).toBe('tag v0.3.0')
    expect(text('factory-qa-detail-source')).toContain('tag が push された · tag v0.3.0') // what started it, then the target: not "tag · tag"
    expect(text('factory-qa-detail-facts')).toContain('commit') // the column of the head is named by what it is
    cleanup()
    await show({}, STOPPED)
    expect(screen.queryByTestId('factory-qa-detail-whole-pr')).toBeNull()
    expect(text('factory-qa-detail-target')).toBe('feature/cost-column')
  })

  it("shows the stopped run with its reason, what to do, and the two buttons, which post the run's id", async () => {
    vi.useFakeTimers()
    // The action is in the inbox until the factory takes it.
    let actions: ActionList = { pending: [example<ActionAccepted>('action-accepted.json').action], settled: [] }
    const { calls } = await show({ actions: async () => actions }, STOPPED)
    expect(text('factory-qa-detail-state')).toBe('要注意')
    expect(text('factory-qa-detail-verdict')).toBe('判定はまだ')
    const box = screen.getByTestId('factory-qa-detail-attention')
    expect(box.getAttribute('data-reason')).toBe('cost_ceiling')
    expect(box.getAttribute('role')).toBe('alert')
    expect(box.textContent).toContain(ja.attention.cost_ceiling.what)
    // The advice names the QA ceiling by its name in Settings, not the requests' ceiling; the factory goes on by itself once it is raised.
    expect(text('factory-qa-detail-before')).toContain(ja.attention.cost_ceiling.beforeQa!)
    expect(ja.attention.cost_ceiling.beforeQa).toContain(`「${ja.settings.qa_cost_ceiling_usd}」`)
    expect(FACTORY_TABLES.en.attention.cost_ceiling.beforeQa).toContain(`'${FACTORY_TABLES.en.settings.qa_cost_ceiling_usd}'`)
    expect(box.textContent).toContain('再開すると「検分中（段 1）」に戻ります')
    // The factory's detail, said from its two amounts in the page's language, not as English in monospace.
    expect(text('factory-qa-detail-why')).toBe(`詳細: ${ja.cost.spentOfCeiling(dollars(10.42, TABLES.ja), dollars(10, TABLES.ja))}`)
    expect(text('factory-qa-detail-why')).not.toContain('US dollars')
    expect(text('factory-qa-detail-now')).toBe('いま: 止まっています')
    expect(text('factory-qa-detail-resume')).toBe('再開する')
    expect(screen.getByTestId('factory-qa-detail-resume').hasAttribute('data-primary')).toBe(false) // offered, not urged
    expect(text('factory-qa-detail-cancel')).toBe('取り消す')
    expect(text('factory-qa-detail-ceiling')).toContain(ja.qa.ceilingSetting)
    expect(ja.qa.ceilingSetting).toContain(ja.settings.qa_cost_ceiling_usd)
    await press('factory-qa-detail-resume')
    expect(calls.find((call) => call.name === 'qaResume')?.args).toEqual([example<RequestBody>('qa-resume.body.json').id])
    expect(screen.getByTestId('factory-waiting')).toBeTruthy()
    expect(screen.queryByTestId('factory-qa-detail-resume')).toBeNull() // no button while a press waits
    // Taken: the buttons come back with the state the action left.
    const { action } = example<ActionAccepted>('action-accepted.json')
    actions = { pending: [], settled: [{ action_id: action.id, at: action.at + 60, ok: true, request_id: null, code: 'taken', qa_run_id: STOPPED }] }
    await pass(5000)
    expect(screen.getByTestId('factory-settled').getAttribute('data-ok')).toBe('true')
    expect(screen.getByTestId('factory-qa-detail-resume')).toBeTruthy()
  })

  it('says of another stop what to do for a QA run, with Resume as the first button', async () => {
    const detail = example<QaDetailAnswer>('qa-detail.json')
    detail.run.state = 'needs_attention'
    detail.run.verdict = null
    detail.run.attention = { reason: 'run_failed_repeatedly', detail: 'qa_function, attempt 3: it did not end in time', since: 1798000521, unit_id: null, resume_to: 'checking', actions: ['resume', 'cancel'] }
    await show({ qaDetail: async () => detail })
    expect(text('factory-qa-detail-before')).toBe(`次にすること: ${ja.attention.run_failed_repeatedly.beforeQa}`)
    expect(ja.attention.run_failed_repeatedly.beforeQa).toContain(`「${ja.settings.qa_stage_timeout_seconds}」`)
    expect(screen.getByTestId('factory-qa-detail-resume').hasAttribute('data-primary')).toBe(true)
    expect(text('factory-qa-detail-why')).toContain('時間内に終わりませんでした')
    cleanup()
    detail.run.attention = { ...detail.run.attention, reason: 'unattended_not_possible', detail: '' }
    await show({ qaDetail: async () => detail })
    expect(text('factory-qa-detail-before')).toBe(`次にすること: ${ja.attention.unattended_not_possible.beforeQa}`)
    expect(ja.attention.unattended_not_possible.beforeQa).toContain('この QA の実行')
    expect(ja.attention.unattended_not_possible.beforeQa).not.toContain('この依頼')
  })

  it("asks before it cancels, by what started the run, and posts the run's id", async () => {
    const { calls } = await show({ actions: async () => example<ActionList>('actions.json') }, STOPPED)
    await press('factory-qa-detail-cancel')
    // A run from the page: nothing on GitHub to change.
    expect(text('factory-qa-detail-cancel-ask')).toContain(ja.qa.cancelConfirm('page'))
    expect(ja.qa.cancelConfirm('page')).toContain('GitHub には何も書きません')
    expect(ja.qa.cancelConfirm('page')).not.toContain('コメント')
    expect(document.activeElement).toBe(screen.getByTestId('factory-qa-detail-cancel-ask'))
    expect(calls.some((call) => call.name === 'qaCancel')).toBe(false)
    await press('factory-qa-detail-cancel-no')
    expect(screen.queryByTestId('factory-qa-detail-cancel-ask')).toBeNull()
    await press('factory-qa-detail-cancel')
    await press('factory-qa-detail-cancel-yes')
    expect(calls.find((call) => call.name === 'qaCancel')?.args).toEqual([STOPPED])
    expect(Object.keys(example<RequestBody>('qa-cancel.body.json'))).toEqual(['id'])
    expect(screen.getByTestId('factory-waiting')).toBeTruthy()
    // A tag's run: its comment on the commit comes only with the report, so a cancel writes nothing. A pull request's: the comment and the label change.
    cleanup()
    await show({}, CHECKING)
    await press('factory-qa-detail-cancel')
    expect(text('factory-qa-detail-cancel-ask')).toContain(ja.qa.cancelConfirm('tag'))
    expect(ja.qa.cancelConfirm('tag')).toContain('GitHub には何も書きません')
    expect(ja.qa.cancelConfirm('tag')).toContain('報告ができた時にだけ')
    cleanup()
    const detail = example<QaDetailAnswer>('qa-detail.json')
    detail.run.state = 'judging'
    detail.run.verdict = null
    await show({ qaDetail: async () => detail })
    await press('factory-qa-detail-cancel')
    expect(text('factory-qa-detail-cancel-ask')).toContain(ja.qa.cancelConfirm('pull_request'))
    expect(ja.qa.cancelConfirm('pull_request')).toContain('コメント')
    expect(ja.qa.cancelConfirm('pull_request')).toContain('ラベル')
    expect(ja.qa.cancelConfirm('label')).toBe(ja.qa.cancelConfirm('pull_request'))
    for (const kind of ['page', 'tag', 'pull_request'] as const) expect(FACTORY_TABLES.en.qa.cancelConfirm(kind)).toContain('Cancel this QA run?')
    expect(FACTORY_TABLES.en.qa.cancelConfirm('tag')).toContain('Nothing is written to GitHub')
  })

  it('offers cancel alone on a run that is going, and nothing on one that is over', async () => {
    await show({}, CHECKING)
    expect(screen.getByTestId('factory-qa-detail-cancel')).toBeTruthy()
    expect(screen.queryByTestId('factory-qa-detail-resume')).toBeNull()
    expect(screen.queryByTestId('factory-qa-detail-attention')).toBeNull()
    cleanup()
    await show({}, REPORTED)
    expect(screen.queryByTestId('factory-qa-detail-cancel')).toBeNull()
  })

  it('says what the run is doing now, and for a stage without a report the state of its run', async () => {
    await show({}, CHECKING)
    expect(text('factory-qa-detail-now')).toContain('QA: 動くか（ahk-quality、始めてから')
    expect(text('factory-qa-detail-now')).toContain('QA: 安全（ahk-devsecops')
    expect(text('factory-qa-detail-now')).toContain('QA: リリースの形（ahk-pipeline-deploy')
    expect(text('factory-qa-detail-verdict')).toBe('判定はまだ')
    expect(text('factory-qa-stage-verdict-qa_function')).toBe(ja.runStatus.running)
    expect(text('factory-qa-stage-verdict-qa_experience')).toBe(ja.qa.noSummary)
    expect(text('factory-qa-stage-summary-qa_function')).toBe(ja.qa.noSummary)
    expect(stageRows().map((row) => row.children[1].textContent)).toEqual(['ahk-quality', 'ahk-devsecops', 'ahk-pipeline-deploy', 'ahk-design', 'ahk-product-lead'])
    expect(text('factory-qa-detail-since')).toContain('「検分中（段 1）」になって')
    // The history: three runs, two events.
    expect(screen.getByTestId('factory-qa-detail-runs').querySelectorAll('tbody tr')).toHaveLength(3)
    expect(screen.getByTestId('factory-qa-detail-events').querySelectorAll('li')).toHaveLength(2)
    expect(text('factory-qa-detail-events')).toContain('QA を始めた')
  })

  it('lists the five runs, the four events and the outcome of a press of the reported run', async () => {
    await show()
    expect(screen.getByTestId('factory-qa-detail-runs').querySelectorAll('tbody tr')).toHaveLength(5)
    expect(screen.getByTestId('factory-qa-detail-events').querySelectorAll('li')).toHaveLength(4)
    // The first event is a QA run's, not a request's.
    expect(text('factory-qa-detail-events')).toContain(ja.qa.eventCreated)
    expect(text('factory-qa-detail-events')).not.toContain(ja.eventKind.created)
    expect(text('factory-qa-detail-events')).toContain(ja.eventKind.qa_started)
    expect(text('factory-qa-detail-outcomes')).toContain(ja.outcomes.not_needs_attention)
    expect(text('factory-qa-detail-runs-folder')).toContain('/data/agent-harness-kit/factory/qa/qa-e81f4494ea4f')
    expect(text('factory-qa-detail-cost')).not.toBe('')
  })

  it('names every cell of the stages table for a narrow page, where the table is stacked', async () => {
    await show()
    const heads = [...screen.getByTestId('factory-qa-detail-stages').querySelectorAll('th')].map((one) => one.textContent)
    expect(heads).toEqual(['工程', '役', '判定', '要約'])
    for (const stage of BOARD) expect([...screen.getByTestId(`factory-qa-stage-${stage}`).querySelectorAll('td')].map((one) => one.getAttribute('data-label')), stage).toEqual(heads)
    expect(FACTORY_NARROW_STYLES).toContain('.ahk-f-qa-stages td::before { content: attr(data-label)')
    expect(FACTORY_NARROW_STYLES).toContain('.ahk-f-qa-stages thead { display: none; }')
  })

  it('says when the default branch had no recipe, and that a run from the page writes nothing to GitHub', async () => {
    const detail = example<QaDetailAnswer>('qa-detail.json')
    detail.run.recipe = false
    await show({ qaDetail: async () => detail })
    expect(text('factory-qa-detail-no-recipe')).toBe(ja.qa.noRecipe)
    cleanup()
    await show({}, STOPPED)
    expect(text('factory-qa-detail-writes')).toContain(ja.qa.pageWritesNothing)
    expect(text('factory-qa-detail-pinned')).toBe(`検分するのは commit 888888888888 です。 ${'8'.repeat(40)}`)
    expect(text('factory-qa-detail-facts')).toContain(ja.detail.who.page)
  })

  it('ties a question of Kiro Crew to a run of a QA run by the first line of its task, with a dash where a request has the unit', async () => {
    const { run } = example<QaDetailAnswer>('qa-detail.json')
    const starting = { ...run.runs[0], status: 'starting' as const, ended_at: null, note: '' }
    const question: Question = { id: `spawn:${starting.ref!.id}`, instance: 'i-1', source: 'subagent', slot: 's-1', text: `spawn_run(Factory run: ${REPORTED}/-/qa_function/1\n\nCheck the head.)`, input: '', purpose: '', at: null }
    expect(questionOf(run, starting, [question])).toBe(question)
    expect(questionOf(run, starting, [{ ...question, text: `spawn_run(Factory run: ${REPORTED}/u1/qa_function/1)` }])).toBeNull()
    expect(questionOf(run, { ...starting, role: 'ahk-developer' }, [question])).toBeNull()
  })

  it('goes back, and says when the read failed', async () => {
    const { onBack } = await show()
    await press('factory-qa-detail-back')
    expect(onBack).toHaveBeenCalled()
    cleanup()
    await show({ qaDetail: async () => Promise.reject(refusal(404, 'not_found', 'x')) })
    expect(screen.getByTestId('factory-qa-detail-error')).toBeTruthy()
    expect(screen.getByTestId('factory-qa-detail-back')).toBeTruthy()
  })

  it('ties the note on the permission to start to the Run button of its own form, apart from the one of a new request', async () => {
    const asked = async () => ({ ...running(true), unattended_possible: false, approval_mode: 'auto' })
    await show({ status: asked }, STOPPED)
    // The detail has no form: the note is not here, and the question of Kiro Crew is answered on the dashboard.
    expect(screen.queryByTestId('factory-qa-start-note')).toBeNull()
    expect(screen.queryByTestId('factory-create-start-note')).toBeNull()
  })

  it('speaks English when the dashboard does', async () => {
    await show({}, REPORTED, 'en')
    expect(text('factory-qa-detail-state')).toBe('Reported')
    expect(text('factory-qa-detail-facts')).toContain('Commit')
    expect(text('factory-qa-detail-verdict')).toBe('READY (can be released)')
    expect(text('factory-qa-detail-pinned')).toContain('Commit 444444444444 is checked.')
    expect(stageRows()[0].children[0].textContent).toBe('QA: does it work')
    expect(text('factory-qa-detail-back')).toBe('Back to the QA list')
  })
})
