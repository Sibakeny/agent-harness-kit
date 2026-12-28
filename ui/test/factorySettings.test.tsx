// The settings form: the values as read, only the changes sent, the wait for the factory, and what it refuses.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { changes, FactorySettings } from '../src/factory/FactorySettings'
import { FACTORY_TABLES } from '../src/factory/words'
import type { ActionList, Settings, SettingsBody } from '../src/factoryTypes'
import { TABLES } from '../src/words'
import { example, fakeFactory, refusal, settledAs } from './factorySample'

const ja = FACTORY_TABLES.ja

async function show(over: Parameters<typeof fakeFactory>[0] = {}) {
  const fake = fakeFactory(over)
  await act(async () => {
    render(<FactorySettings client={fake.client} words={ja} base={TABLES.ja} onStatus={() => undefined} />)
  })
  return fake
}
const field = (name: string) => screen.getByTestId(`factory-settings-${name}`) as HTMLInputElement
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
const save = () =>
  act(async () => {
    fireEvent.click(screen.getByTestId('factory-settings-save'))
  })
const text = (id: string) => screen.getByTestId(id).textContent ?? ''

describe('FactorySettings', () => {
  afterEach(() => vi.useRealTimers())

  it('shows every setting as read, the repository as text that cannot change', async () => {
    await show()
    expect(text('factory-settings-repo')).toBe('example-org/example-app')
    expect(field('default_branch').value).toBe('main')
    expect(field('merge_method').value).toBe('merge')
    expect(field('language').value).toBe('ja')
    expect([...field('language').querySelectorAll('option')].map((option) => option.textContent)).toEqual(['日本語', '英語'])
    expect(text('factory-settings-language-note')).toContain('役が書く PR の文・計画・報告の言葉です')
    expect(field('label-trigger').value).toBe('factory')
    expect(field('label-approve').value).toBe('factory:approved')
    expect(field('label-stop').value).toBe('factory:stop')
    expect(field('label-state_prefix').value).toBe('factory:')
    expect(field('cost_ceiling_usd').value).toBe('20')
    expect(field('stage_timeout_seconds').value).toBe('1800')
    expect(field('max_parallel_runs').value).toBe('1')
    expect(field('max_parallel_units').value).toBe('2')
    expect(field('github_writes_per_hour').value).toBe('120')
    expect(field('model-ahk-developer').value).toBe('')
    expect(field('model-ahk-developer').getAttribute('placeholder')).toBe('キットの既定')
    // The effort: a choice, left at the kit's default, which is said faintly beside it.
    expect(field('effort-ahk-developer').value).toBe('')
    expect([...field('effort-ahk-developer').querySelectorAll('option')].map((option) => option.value)).toEqual(['', 'low', 'medium', 'high', 'xhigh', 'max'])
    expect(text('factory-settings-effort-default-ahk-developer')).toBe('既定は high')
    expect(text('factory-settings-effort-default-ahk-quality')).toBe('既定は medium')
    expect(screen.queryByTestId('factory-settings-effort-ahk-crew')).toBeNull() // runs no stage
    expect(screen.getAllByText(ja.cost.ceilingNote)).toHaveLength(2) // under the requests' ceiling and under the QA runs'
  })

  it('says so when nothing changed, and sends nothing', async () => {
    const { calls } = await show()
    await save()
    expect(text('factory-settings-told')).toBe('変わった項目がありません。')
    expect(calls.some((call) => call.name === 'saveSettings')).toBe(false)
  })

  it('refuses a number that is not one, naming the field', async () => {
    const { calls } = await show()
    type('max_ci_red', '-1')
    await save()
    expect(text('factory-settings-told')).toBe('「unit ごとの赤い CI の回数」は 1 から 20 の整数で書いてください。')
    type('max_ci_red', '2.5')
    await save()
    expect(text('factory-settings-told')).toContain('unit ごとの赤い CI の回数')
    type('max_ci_red', '')
    await save()
    expect(text('factory-settings-told')).toContain('unit ごとの赤い CI の回数')
    expect(calls.some((call) => call.name === 'saveSettings')).toBe(false)
  })

  it('sends only what changed, waits for the factory, then reads the settings again', async () => {
    vi.useFakeTimers()
    let actions: ActionList = example<ActionList>('actions.json')
    const { calls } = await show({ actions: async () => actions })
    type('cost_ceiling_usd', '30')
    type('label-approve', 'factory:go')
    type('model-ahk-developer', 'opus')
    type('effort-ahk-developer', 'xhigh')
    expect(screen.queryByTestId('factory-settings-effort-default-ahk-developer')).toBeNull() // no longer at the default
    type('merge_method', 'squash')
    type('language', 'en')
    await save()
    expect(calls.find((call) => call.name === 'saveSettings')?.args).toEqual([
      {
        merge_method: 'squash',
        language: 'en',
        labels: { trigger: 'factory', approve: 'factory:go', stop: 'factory:stop', state_prefix: 'factory:', qa_trigger: 'factory:qa', qa_prefix: 'qa:' },
        cost_ceiling_usd: 30,
        role_models: { 'ahk-developer': 'opus' },
        role_efforts: { 'ahk-developer': 'xhigh' },
      } satisfies SettingsBody,
    ])
    expect(text('factory-waiting')).toContain('工場が受け取るまで待っています')
    expect(screen.queryByTestId('factory-settings-form')).toBeNull()
    actions = settledAs(true, 'taken', null)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(text('factory-settings-saved')).toBe('工場が設定を受け取りました。')
    expect(calls.filter((call) => call.name === 'settings')).toHaveLength(2)
    fireEvent.click(screen.getByTestId('factory-settings-again'))
    expect(screen.getByTestId('factory-settings-form')).toBeTruthy()
  })

  it("sends a role put back to the kit's default as left out, and keeps an effort set for a role the form does not show", async () => {
    const settings: Settings = { ...example<Settings>('settings.json'), role_efforts: { 'ahk-quality': 'low', 'ahk-crew': 'max' } }
    const { calls } = await show({ settings: async () => settings })
    expect(field('effort-ahk-quality').value).toBe('low')
    expect(screen.queryByTestId('factory-settings-effort-default-ahk-quality')).toBeNull()
    type('effort-ahk-quality', '')
    expect(text('factory-settings-effort-default-ahk-quality')).toBe('既定は medium')
    await save()
    expect(calls.find((call) => call.name === 'saveSettings')?.args).toEqual([{ role_efforts: { 'ahk-crew': 'max' } } satisfies SettingsBody])
  })

  it('shows a save made before the page was opened as waiting, not the old values as if nothing was sent', async () => {
    vi.useFakeTimers()
    const before = example<ActionList>('actions.json')
    const saved = { ...before.pending[0], id: 'act-0000000000cc', kind: 'settings' as const, request_id: null, data: { cost_ceiling_usd: 50 } }
    let actions: ActionList = { ...before, pending: [...before.pending, saved] }
    const settings = example<Settings>('settings.json')
    await show({ actions: async () => actions, settings: async () => ({ ...settings }) })
    expect(text('factory-waiting')).toContain('act-0000000000cc')
    expect(screen.queryByTestId('factory-settings-form')).toBeNull()
    // Taken; for a moment the inbox still holds it too, and it is not waited for again.
    settings.cost_ceiling_usd = 50
    actions = { pending: [saved], settled: [{ action_id: saved.id, at: saved.at + 60, ok: true, request_id: null, code: 'taken', qa_run_id: null }] }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(text('factory-settings-saved')).toBe('工場が設定を受け取りました。')
    fireEvent.click(screen.getByTestId('factory-settings-again'))
    expect(field('cost_ceiling_usd').value).toBe('50')
  })

  it('waits anew for a second save that is in the inbox when the first is settled', async () => {
    vi.useFakeTimers()
    const [first] = example<ActionList>('actions.json').pending.map((one) => ({ ...one, kind: 'settings' as const, request_id: null, data: {} }))
    const second = { ...first, id: 'act-second', at: first.at + 1 }
    let actions: ActionList = { pending: [first], settled: [] }
    await show({ actions: async () => actions })
    expect(text('factory-waiting')).toContain(first.id)
    actions = { pending: [second], settled: settledAs(true, 'taken', null).settled }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(screen.queryByTestId('factory-settled')).toBeNull()
    expect(text('factory-waiting')).toContain('act-second')
  })

  it('shows the form when only another kind of action waits, or when the inbox cannot be read', async () => {
    await show()
    expect(example<ActionList>('actions.json').pending.map((one) => one.kind)).toEqual(['approve'])
    expect(screen.getByTestId('factory-settings-form')).toBeTruthy()
    cleanup()
    await show({ actions: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    expect(screen.getByTestId('factory-settings-form')).toBeTruthy()
  })

  it('says when the repository is set, for a factory that has none yet', async () => {
    await show()
    expect(text('factory-settings-form')).toContain('ここでは変えられません。')
    expect(text('factory-settings-form')).not.toContain('工場を起動する時に決めます。')
    cleanup()
    await show({ settings: async () => ({ ...example<Settings>('settings.json'), repo: '' }) })
    expect(text('factory-settings-form')).toContain('工場を起動する時に決めます。')
    expect(text('factory-settings-form')).not.toContain('ここでは変えられません。')
  })

  it('works out the example body from the example settings', () => {
    const settings = example<Settings>('settings.json')
    const wanted = example<SettingsBody>('settings.body.json')
    const draft = {
      default_branch: settings.default_branch,
      merge_method: settings.merge_method,
      language: settings.language,
      labels: { ...settings.labels },
      numbers: Object.fromEntries(Object.entries(settings).filter(([, value]) => typeof value === 'number').map(([key, value]) => [key, String(value)])) as Record<string, string>,
      qa_on_pull_requests: settings.qa_on_pull_requests,
      qa_factory_prs: settings.qa_factory_prs,
      qa_tag_pattern: settings.qa_tag_pattern,
      role_models: {},
    }
    draft.numbers.cost_ceiling_usd = String(wanted.cost_ceiling_usd)
    const { body, bad } = changes(settings, draft as Parameters<typeof changes>[1])
    expect(bad).toBeNull()
    // The example body also carries fields that did not change; the page sends only the change.
    expect(body).toEqual({ cost_ceiling_usd: 30 })
  })

  it('shows the backend’s refusal of the read and of the save', async () => {
    await show({ settings: async () => Promise.reject(refusal(403, 'owner_only', 'x')) })
    expect(text('factory-settings-error')).toBe('これは、この Kiro Crew の持ち主だけができます。')
    const { calls } = await show({ saveSettings: async () => Promise.reject(refusal(400, 'bad_request', 'x')) })
    type('poll_seconds', '30')
    await save()
    expect(calls.some((call) => call.name === 'saveSettings')).toBe(true)
    expect(screen.getAllByTestId('factory-settings-error').at(-1)!.textContent).toBe('受け付けられない内容でした。入力を確かめてください。')
  })

  it('refuses a number the factory would refuse, with the range of that field, and takes both ends of it', async () => {
    const { calls } = await show()
    const outside: [string, string, string][] = [
      ['cost_ceiling_usd', '0', '「依頼ごとの費用の上限（ドル）」は 0 より大きく 100000 以下の数で書いてください。'],
      ['cost_ceiling_usd', '100001', '「依頼ごとの費用の上限（ドル）」は 0 より大きく 100000 以下の数で書いてください。'],
      ['poll_seconds', '0', '「見回りの間隔（秒）」は 5 から 3600 の整数で書いてください。'],
      ['poll_seconds', '3601', '「見回りの間隔（秒）」は 5 から 3600 の整数で書いてください。'],
      ['max_parallel_runs', '0', '「同時に動かす実行の数」は 1 から 8 の整数で書いてください。'],
      ['max_parallel_runs', '9', '「同時に動かす実行の数」は 1 から 8 の整数で書いてください。'],
      ['max_parallel_units', '0', '「1 つの依頼で同時に進める unit の数（1 で 1 つずつ）」は 1 から 12 の整数で書いてください。'],
      ['max_parallel_units', '-1', '「1 つの依頼で同時に進める unit の数（1 で 1 つずつ）」は 1 から 12 の整数で書いてください。'],
      ['max_parallel_units', '2.5', '「1 つの依頼で同時に進める unit の数（1 で 1 つずつ）」は 1 から 12 の整数で書いてください。'],
      ['max_parallel_units', '13', '「1 つの依頼で同時に進める unit の数（1 で 1 つずつ）」は 1 から 12 の整数で書いてください。'],
    ]
    for (const [name, value, told] of outside) {
      const before = field(name).value
      type(name, value)
      await save()
      expect(text('factory-settings-told'), `${name} ${value}`).toBe(told)
      type(name, before)
    }
    expect(calls.some((call) => call.name === 'saveSettings')).toBe(false)
    type('poll_seconds', '3600')
    type('max_parallel_runs', '8')
    type('max_parallel_units', '1') // one unit at a time, as before
    type('stage_retries', '0') // no retry at all is allowed
    type('cost_ceiling_usd', '0.5')
    await save()
    expect(calls.find((call) => call.name === 'saveSettings')?.args).toEqual([{ cost_ceiling_usd: 0.5, stage_retries: 0, poll_seconds: 3600, max_parallel_runs: 8, max_parallel_units: 1 }])
  })

  it('refuses for the units in flight what the factory refuses: nothing below 1, no fraction, no text that is not a number', () => {
    const settings = example<Settings>('settings.json')
    type Draft = Parameters<typeof changes>[1]
    const typed = (text: string): Draft => ({
      default_branch: settings.default_branch,
      merge_method: settings.merge_method,
      language: settings.language,
      labels: { ...settings.labels },
      numbers: { ...(Object.fromEntries(Object.entries(settings).filter(([, value]) => typeof value === 'number').map(([key, value]) => [key, String(value)])) as Draft['numbers']), max_parallel_units: text },
      qa_on_pull_requests: settings.qa_on_pull_requests,
      qa_factory_prs: settings.qa_factory_prs,
      qa_tag_pattern: settings.qa_tag_pattern,
      role_models: {},
      role_efforts: {},
    })
    for (const text of ['0', '-1', '2.5', '', 'two', '2e']) expect(changes(settings, typed(text)).bad, text).toBe('max_parallel_units')
    for (const [text, sent] of [['2', {}], ['1', { max_parallel_units: 1 }], ['12', { max_parallel_units: 12 }]] as const) expect(changes(settings, typed(text)), text).toEqual({ body: sent, bad: null })
  })

  it('offers a model for the ten roles the factory runs, not for ahk-crew, and keeps a model already set for another', async () => {
    const settings = { ...example<Settings>('settings.json'), role_models: { 'ahk-crew': 'opus' } }
    const { calls } = await show({ settings: async () => structuredClone(settings) })
    const shown = [...screen.getByTestId('factory-settings-form').querySelectorAll('[data-testid^="factory-settings-model-"]')].map((one) => one.getAttribute('data-testid')!.replace('factory-settings-model-', ''))
    expect(shown).toHaveLength(10)
    expect(shown).not.toContain('ahk-crew')
    await save()
    expect(text('factory-settings-told')).toBe('変わった項目がありません。')
    type('model-ahk-quality', 'sonnet')
    await save()
    expect(calls.find((call) => call.name === 'saveSettings')?.args).toEqual([{ role_models: { 'ahk-crew': 'opus', 'ahk-quality': 'sonnet' } }])
  })

  /** The heading of each group of the form, and how a screen reader names that group. */
  const groups = () => [...screen.getByTestId('factory-settings-form').querySelectorAll('[role="group"][aria-labelledby]')].map((one) => [one.querySelector('h3')!.textContent, document.getElementById(one.getAttribute('aria-labelledby')!) === one.querySelector('h3')])
  /** The box in the bar that says what is wrong. */
  const messages = () => screen.getByTestId('factory-settings-dock').querySelector<HTMLElement>('.ahk-dock-messages')!
  /** What a field is marked with, and the sentence that mark leads to. */
  const marksOf = (name: string) => [field(name).getAttribute('aria-invalid'), (field(name).getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent).join(' ')]

  it('is one card in six groups, with the button in the bar at its end', async () => {
    await show()
    const form = screen.getByTestId('factory-settings-form')
    const dock = screen.getByTestId('factory-settings-dock')
    expect(form.matches('.ahk-screen-body > form.ahk-card')).toBe(true)
    expect(groups()).toEqual([['リポジトリとマージ', true], ['ラベル', true], ['上限', true], ['QA', true], ['役ごとのモデル', true], ['役ごとの effort', true]])
    // How many fields each has, the repository that cannot change and the language among them; the QA group has its seven (docs/factory.md, section 17.8).
    expect([...form.querySelectorAll('.ahk-f-group')].map((one) => one.querySelectorAll('.ahk-field').length)).toEqual([4, 4, 13, 7, 10, 10])
    expect(form.lastElementChild).toBe(dock)
    expect(dock.contains(screen.getByTestId('factory-settings-save'))).toBe(true)
    expect(screen.getByTestId('factory-settings-save').getAttribute('type')).toBe('submit')
    expect([messages().childNodes.length, messages().hasAttribute('tabindex'), messages().hasAttribute('role')]).toEqual([0, false, false])
  })

  it('moves the focus to the number that is wrong and marks it until it is typed in, and stays at the button when nothing changed', async () => {
    await show()
    const button = screen.getByTestId('factory-settings-save')
    button.focus()
    await save()
    expect(messages().contains(screen.getByTestId('factory-settings-told'))).toBe(true)
    expect(document.activeElement).toBe(button)
    for (const name of ['cost_ceiling_usd', 'max_parallel_runs']) {
      type(name, '0')
      button.focus()
      await save()
      expect(document.activeElement, name).toBe(field(name))
      expect(marksOf(name)).toEqual(['true', text('factory-settings-told')])
      expect([messages().tabIndex, messages().getAttribute('role'), messages().getAttribute('aria-label')]).toEqual([0, 'group', 'フォームの知らせ'])
      expect(screen.getByTestId('factory-settings-form').querySelectorAll('[aria-invalid]')).toHaveLength(1)
      type(name, '1')
      expect(marksOf(name)).toEqual([null, ''])
      expect(text('factory-settings-told')).toContain('で書いてください。') // the range is still there to read
    }
  })

  it('says in the bar that a save was refused, and at the top of the card that the settings could not be read', async () => {
    await show({ saveSettings: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    type('poll_seconds', '30')
    const button = screen.getByTestId('factory-settings-save')
    button.focus()
    await save()
    expect(messages().contains(screen.getByTestId('factory-settings-error'))).toBe(true)
    expect([document.activeElement, field('poll_seconds').value]).toEqual([button, '30'])
    cleanup()
    await show({ settings: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    expect(screen.queryByTestId('factory-settings-dock')).toBeNull()
    expect(screen.getByTestId('factory-settings-error').parentElement!.matches('.ahk-screen-body > .ahk-card')).toBe(true)
  })

  it('moves the focus to the card that waits after a save, and not when a save was waiting as the page was opened', async () => {
    await show()
    type('poll_seconds', '30')
    screen.getByTestId('factory-settings-save').focus()
    await save()
    expect(document.activeElement).toBe(screen.getByTestId('factory-waiting').closest('.ahk-card[tabindex="-1"]'))
    cleanup()
    const [pending] = example<ActionList>('actions.json').pending
    await show({ actions: async () => ({ pending: [{ ...pending, kind: 'settings', request_id: null, data: {} }], settled: [] }) })
    expect(screen.getByTestId('factory-waiting')).toBeTruthy()
    expect(document.activeElement).toBe(document.body)
  })

  it('saves once, also when Enter is pressed in a field while it is being saved', async () => {
    const { calls } = await show({ saveSettings: () => new Promise(() => undefined) })
    type('poll_seconds', '30')
    for (let press = 0; press < 3; press += 1) await act(async () => void fireEvent.submit(screen.getByTestId('factory-settings-form')))
    expect(calls.filter((call) => call.name === 'saveSettings')).toHaveLength(1)
  })
})
