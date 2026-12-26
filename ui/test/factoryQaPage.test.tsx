// The QA page: the list of runs from the example answers, the verdict words per state, and the form that runs QA and waits
// for the factory.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { costText } from '../src/factory/parts'
import { QaPage } from '../src/factory/QaPage'
import { FACTORY_TABLES } from '../src/factory/words'
import type { ActionAccepted, ActionList, QaBody, QaList, QaRow } from '../src/factoryTypes'
import { dollars, TABLES } from '../src/words'
import { example, fakeFactory, NO_ACTIONS, refusal, running } from './factorySample'

const ja = FACTORY_TABLES.ja
const STOPPED = 'qa-21e6dbf2940d'
const CHECKING = 'qa-453ca434311f'
const REPORTED = 'qa-e81f4494ea4f'

async function show(over: Parameters<typeof fakeFactory>[0] = {}, lang: 'ja' | 'en' = 'ja') {
  const fake = fakeFactory({ actions: async () => NO_ACTIONS, ...over })
  const onOpen = vi.fn()
  const onStatus = vi.fn()
  await act(async () => {
    render(<QaPage client={fake.client} words={FACTORY_TABLES[lang]} base={TABLES[lang]} shown onOpen={onOpen} onStatus={onStatus} />)
  })
  return { ...fake, onOpen, onStatus }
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
const type = (value: string) => fireEvent.change(screen.getByTestId('factory-qa-target'), { target: { value } })
const rows = () => [...screen.getByTestId('factory-qa-table').querySelectorAll('tbody tr')].map((row) => row.getAttribute('data-testid'))

describe('QaPage', () => {
  afterEach(() => vi.useRealTimers())

  it('shows every run of the example list in the order the backend gives: the one that needs a person first, then the newest', async () => {
    await show()
    expect(rows()).toEqual([`factory-qa-row-${STOPPED}`, `factory-qa-row-${CHECKING}`, `factory-qa-row-${REPORTED}`])
    expect(screen.getByTestId(`factory-qa-row-${STOPPED}`).getAttribute('data-attention')).toBe('true')
    expect(screen.getByTestId(`factory-qa-row-${REPORTED}`).hasAttribute('data-attention')).toBe(false)
  })

  it('says each target as a pull request, a tag or the name that was typed, with what started it and the first twelve characters of the head', async () => {
    await show()
    expect([STOPPED, CHECKING, REPORTED].map((id) => text(`factory-qa-target-${id}`))).toEqual(['feature/cost-column', 'tag v0.3.0', 'PR #7'])
    expect([STOPPED, CHECKING, REPORTED].map((id) => text(`factory-qa-source-${id}`))).toEqual(['この画面', 'tag が push された', 'PR が開いた'])
    expect(text(`factory-qa-head-${REPORTED}`)).toBe('444444444444')
    expect([...screen.getByTestId('factory-qa-table').querySelectorAll('th')].map((one) => one.textContent)).toEqual(['対象', 'commit', '状態', '判定', '費用', 'いつ'])
    expect(screen.getByTestId(`factory-qa-head-${REPORTED}`).getAttribute('title')).toBe('4'.repeat(40))
    const link = screen.getByTestId(`factory-qa-link-${REPORTED}`)
    expect([link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel')]).toEqual(['https://github.com/example-org/example-app/pull/7', '_blank', 'noopener noreferrer'])
    // The pull request's title beside its number; a tag's or a branch's name is not said twice.
    expect(text(`factory-qa-open-${REPORTED}`)).toContain('Show the cost of each request on the list')
    expect(text(`factory-qa-open-${CHECKING}`)).toBe('tag v0.3.0')
    expect(text(`factory-qa-open-${STOPPED}`)).toBe('feature/cost-column')
  })

  it('says the state and the verdict of each run in words, a stop with its reason, and the cost and the time', async () => {
    await show()
    expect([STOPPED, CHECKING, REPORTED].map((id) => text(`factory-qa-state-${id}`))).toEqual(['要注意', '検分中（段 1）', '報告済み'])
    expect([STOPPED, CHECKING, REPORTED].map((id) => text(`factory-qa-verdict-${id}`))).toEqual(['判定はまだ', '判定はまだ', 'READY（出せる）'])
    expect(screen.getByTestId(`factory-qa-verdict-${REPORTED}`).getAttribute('data-tone')).toBe('ok')
    expect(text(`factory-qa-attention-${STOPPED}`)).toContain(ja.attention.cost_ceiling.what)
    // The factory's detail of the stop, said from its two amounts in the page's language.
    expect(text(`factory-qa-attention-${STOPPED}`)).toContain(ja.cost.spentOfCeiling(dollars(10.42, TABLES.ja), dollars(10, TABLES.ja)))
    expect(text(`factory-qa-attention-${STOPPED}`)).not.toContain('US dollars')
    expect(screen.queryByTestId(`factory-qa-attention-${REPORTED}`)).toBeNull()
    const list = example<QaList>('qa-list.json')
    expect(text(`factory-qa-cost-${REPORTED}`)).toBe(costText(list.runs[2].cost, TABLES.ja))
    expect(text(`factory-qa-cost-${CHECKING}`)).toBe(TABLES.ja.spend.noAmount)
    expect(text(`factory-qa-when-${REPORTED}`)).not.toBe('')
  })

  it('has a verdict word for every state: NOT-READY in the danger colour, none at all for a cancelled run, none yet before the report', async () => {
    const list = example<QaList>('qa-list.json')
    const [stopped, checking, reported] = list.runs
    const as = (row: QaRow, id: string, state: QaRow['run']['state'], verdict: QaRow['run']['verdict']): QaRow => ({ ...row, run: { ...row.run, id, state, verdict, attention: null } })
    list.runs = [as(reported, 'qa-000000000001', 'reported', 'NOT-READY'), as(checking, 'qa-000000000002', 'cancelled', null), as(checking, 'qa-000000000003', 'judging', null), as(checking, 'qa-000000000004', 'received', null), as(stopped, 'qa-000000000005', 'needs_attention', null)]
    await show({ qa: async () => list })
    const said = (n: number) => [text(`factory-qa-verdict-qa-00000000000${n}`), screen.getByTestId(`factory-qa-verdict-qa-00000000000${n}`).getAttribute('data-tone')]
    expect(said(1)).toEqual(['NOT-READY（出せない）', 'warn'])
    expect(said(2)).toEqual(['判定なし', 'muted'])
    expect(said(3)).toEqual(['判定はまだ', 'muted'])
    expect(said(4)).toEqual(['判定はまだ', 'muted'])
    expect(said(5)).toEqual(['判定はまだ', 'muted'])
    expect([1, 2, 3, 4, 5].map((n) => text(`factory-qa-state-qa-00000000000${n}`))).toEqual(['報告済み', '取り消し', '判断中（段 2）', '受け付け', '要注意'])
    expect([1, 2, 3, 4, 5].map((n) => screen.getByTestId(`factory-qa-state-qa-00000000000${n}`).getAttribute('data-tone'))).toEqual(['ok', 'muted', 'plain', 'muted', 'warn'])
  })

  it('speaks English when the dashboard does', async () => {
    await show({}, 'en')
    expect(screen.getByTestId('factory-qa').querySelector('h2')!.textContent).toBe('QA')
    expect(text(`factory-qa-state-${CHECKING}`)).toBe('Checking (phase 1)')
    expect(text(`factory-qa-verdict-${REPORTED}`)).toBe('READY (can be released)')
    expect(text(`factory-qa-verdict-${STOPPED}`)).toBe('no verdict yet')
    expect(text(`factory-qa-source-${REPORTED}`)).toBe('pull request opened')
    expect(text(`factory-qa-source-${CHECKING}`)).toBe('tag pushed')
    expect(text('factory-qa-run')).toBe('Run QA')
    expect(text(`factory-qa-attention-${STOPPED}`)).toContain(FACTORY_TABLES.en.cost.spentOfCeiling(dollars(10.42, TABLES.en), dollars(10, TABLES.en)))
  })

  it('opens a run from its row', async () => {
    const { onOpen } = await show()
    await press(`factory-qa-open-${REPORTED}`)
    expect(onOpen).toHaveBeenCalledWith(REPORTED)
    expect(screen.getByTestId(`factory-qa-open-${REPORTED}`).getAttribute('aria-label')).toBe('PR #7 Show the cost of each request on the list の詳細を開く')
  })

  it('says, with no run yet, what starts one, naming the label from the settings', async () => {
    await show({ qa: async () => ({ now: '2026-12-23T06:26:40Z', runs: [] }) })
    expect(screen.queryByTestId('factory-qa-table')).toBeNull()
    expect(text('factory-qa-empty')).toContain('QA の実行はまだありません。')
    expect(text('factory-qa-empty')).toContain('「factory:qa」ラベル')
    expect(text('factory-qa-empty')).toContain('「QA を走らせる」')
  })

  it("opens the form from the button beside the heading, with the field focused, says that the code runs under the owner's account, and keeps what was typed", async () => {
    await show()
    expect(screen.queryByTestId('factory-qa-form')).toBeNull()
    const button = screen.getByTestId('factory-qa-run')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(button.closest('.ahk-screen-actions')).toBeTruthy() // right of the heading
    await press('factory-qa-run')
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(screen.getByTestId('factory-qa-target'))
    expect(screen.getByTestId('factory-qa-form').querySelector('h3')!.textContent).toBe('QA を走らせる')
    expect(text('factory-qa-runs-as-owner')).toBe(ja.qa.runsAsOwner)
    expect(ja.qa.runsAsOwner).toContain('あなたのアカウントの権限で動きます')
    expect(ja.qa.runsAsOwner).toContain('外の人の PR も')
    expect(FACTORY_TABLES.en.qa.runsAsOwner).toContain("your account's rights")
    expect(FACTORY_TABLES.en.qa.runsAsOwner).toContain('An outside pull request too')
    expect(screen.getByTestId('factory-qa-form').textContent).toContain(ja.qa.targetHint)
    // Under the hint: a run from here writes nothing to GitHub.
    expect(text('factory-qa-form-writes-nothing')).toBe(ja.qa.pageWritesNothing)
    expect(FACTORY_TABLES.en.qa.pageWritesNothing).toContain('writes nothing to GitHub')
    // The form stands above the list, in the body of the screen.
    const body = [...screen.getByTestId('factory-qa').querySelector('.ahk-screen-body')!.children]
    expect(body.findIndex((one) => one.contains(screen.getByTestId('factory-qa-form')))).toBeLessThan(body.findIndex((one) => one.contains(screen.getByTestId('factory-qa-table'))))
    // Closed again, what was typed stays for the next opening.
    type('v1.')
    await press('factory-qa-run')
    expect(screen.getByTestId('factory-qa-form-box').hasAttribute('hidden')).toBe(true)
    expect(button.getAttribute('aria-expanded')).toBe('false')
    await press('factory-qa-run')
    expect((screen.getByTestId('factory-qa-target') as HTMLInputElement).value).toBe('v1.')
  })

  it('refuses an empty target and one the factory would refuse, without sending', async () => {
    const { calls } = await show()
    await press('factory-qa-run')
    await press('factory-qa-send')
    expect(text('factory-qa-form-missing')).toBe(ja.qa.needTarget)
    expect(screen.getByTestId('factory-qa-target').getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(screen.getByTestId('factory-qa-target'))
    for (const odd of ['-x', '/a', 'a/', 'a..b', 'a@b', 'a b', 'x'.repeat(201), 'ü', 'a;b']) {
      type(odd)
      await press('factory-qa-send')
      expect(text('factory-qa-form-missing'), odd).toBe(ja.qa.badTarget)
    }
    expect(calls.some((call) => call.name === 'qaCreate')).toBe(false)
    type('v1.2.3')
    expect(screen.getByTestId('factory-qa-target').hasAttribute('aria-invalid')).toBe(false) // typing takes the mark off
  })

  it('posts the target as the example body, waits for the factory, and offers the run it made', async () => {
    vi.useFakeTimers()
    // The action is in the inbox until the factory takes it.
    let actions: ActionList = { pending: [example<ActionAccepted>('action-accepted.json').action], settled: [] }
    const { calls, onOpen } = await show({ actions: async () => actions })
    await press('factory-qa-run')
    const body = example<QaBody>('qa-create.body.json')
    type(` ${body.target} `)
    await press('factory-qa-send')
    expect(calls.find((call) => call.name === 'qaCreate')?.args).toEqual([body])
    expect(text('factory-waiting')).toContain(ja.waiting.heading)
    expect(screen.queryByTestId('factory-qa-target')).toBeNull()
    // The factory took it and made a run: a button leads to it.
    const { action } = example<ActionAccepted>('action-accepted.json')
    actions = { pending: [], settled: [{ action_id: action.id, at: action.at + 60, ok: true, request_id: null, code: 'taken', qa_run_id: REPORTED }] }
    await pass(5000)
    expect(screen.getByTestId('factory-settled').getAttribute('data-ok')).toBe('true')
    await press('factory-qa-form-open')
    expect(onOpen).toHaveBeenCalledWith(REPORTED)
    await press('factory-qa-form-another')
    expect((screen.getByTestId('factory-qa-target') as HTMLInputElement).value).toBe('')
  })

  it('says a refusal in words: no such target on GitHub, the same commit still running', async () => {
    vi.useFakeTimers()
    const { action } = example<ActionAccepted>('action-accepted.json')
    for (const [code, said] of [
      ['qa_target_not_found', ja.outcomes.qa_target_not_found],
      ['qa_running', ja.outcomes.qa_running],
    ]) {
      cleanup()
      await show({ actions: async () => ({ pending: [], settled: [{ action_id: action.id, at: action.at + 60, ok: false, request_id: null, code, qa_run_id: null }] }) })
      await press('factory-qa-run')
      type('#999')
      await press('factory-qa-send')
      await pass(0)
      expect(text('factory-settled'), code).toContain(said)
      expect(screen.getByTestId('factory-settled').getAttribute('data-ok')).toBe('false')
      expect(screen.queryByTestId('factory-qa-form-open')).toBeNull()
      expect(screen.getByTestId('factory-qa-form-another')).toBeTruthy()
    }
  })

  it('says when the send itself failed, and keeps the form', async () => {
    await show({ qaCreate: async () => Promise.reject(refusal(400, 'bad_request', 'x')) })
    await press('factory-qa-run')
    type('#7')
    await press('factory-qa-send')
    expect(text('factory-qa-form-error')).toBe(TABLES.ja.errors.bad_request)
    expect((screen.getByTestId('factory-qa-target') as HTMLInputElement).value).toBe('#7')
  })

  it('reads the list again every five seconds while shown, keeps what it read when a read fails, and says so', async () => {
    vi.useFakeTimers()
    let fail = false
    const { calls } = await show({ qa: async () => (fail ? Promise.reject(refusal(500, 'state_unreadable', 'x')) : example<QaList>('qa-list.json')) })
    const reads = () => calls.filter((call) => call.name === 'qa').length
    expect(reads()).toBe(1)
    await pass(5000)
    expect(reads()).toBe(2)
    fail = true
    await pass(5000)
    expect(text('factory-qa-error')).toBe(ja.errors.state_unreadable)
    expect(screen.getByTestId('factory-qa-table')).toBeTruthy()
    expect(text('factory-qa-refreshed')).toContain(ja.list.autoRefresh)
  })

  it('has a note of its own on the permission to start, which the Run button is described by', async () => {
    const asked = async () => ({ ...running(true), unattended_possible: false, approval_mode: 'auto' })
    await show({ status: asked })
    await press('factory-qa-run')
    const note = screen.getByTestId('factory-qa-start-note')
    expect(note.id).toBe('ahk-f-start-note-qa')
    expect(screen.getByTestId('factory-qa-send').getAttribute('aria-describedby')).toBe('ahk-f-start-note-qa')
    expect(note.textContent).toContain(ja.startPermission.qa)
    expect(note.textContent).not.toContain(ja.startPermission.create) // how often for a request is another number
    expect(screen.queryByTestId('factory-create-start-note')).toBeNull()
    expect(note.getAttribute('style')).toBeNull() // its room is a class of the stylesheet
    cleanup()
    await show()
    await press('factory-qa-run')
    expect(screen.queryByTestId('factory-qa-start-note')).toBeNull()
    expect(screen.getByTestId('factory-qa-send').hasAttribute('aria-describedby')).toBe(false)
  })

  it('says at the top when the factory is not running, with the way to the status page', async () => {
    const { onStatus } = await show({ status: async () => running(false) })
    expect(text('factory-not-running')).toContain(ja.waiting.notRunning)
    await press('factory-not-running-status')
    expect(onStatus).toHaveBeenCalled()
  })
})
