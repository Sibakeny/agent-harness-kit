// The QA group of the settings form: the seven items of docs/factory.md, section 17.8, read, checked and sent as changes.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { changes, FactorySettings, filled } from '../src/factory/FactorySettings'
import { FACTORY_TABLES } from '../src/factory/words'
import type { Settings } from '../src/factoryTypes'
import { TABLES } from '../src/words'
import { example, fakeFactory } from './factorySample'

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

type Draft = Parameters<typeof changes>[1]
/** The form as read from the example settings, with `over` typed into it. */
function drafted(settings: Settings, over: Partial<Draft> = {}): Draft {
  return {
    default_branch: settings.default_branch,
    merge_method: settings.merge_method,
    language: settings.language,
    labels: { ...settings.labels },
    numbers: Object.fromEntries(Object.entries(settings).filter(([, value]) => typeof value === 'number').map(([key, value]) => [key, String(value)])) as Draft['numbers'],
    qa_on_pull_requests: settings.qa_on_pull_requests,
    qa_factory_prs: settings.qa_factory_prs,
    qa_tag_pattern: settings.qa_tag_pattern,
    role_models: {},
    role_efforts: {},
    ...over,
  }
}

describe('the QA group of the settings', () => {
  it('shows the seven items of the QA mode as read: two switches, the tag pattern, two numbers with their ranges, two labels', async () => {
    await show()
    const group = screen.getByTestId('factory-settings-qa')
    expect(group.querySelector('h3')!.textContent).toBe('QA')
    expect(field('qa_on_pull_requests').checked).toBe(true)
    expect(field('qa_factory_prs').checked).toBe(false)
    expect(field('qa_tag_pattern').value).toBe('v*')
    expect(field('qa_tag_pattern').maxLength).toBe(64)
    expect(field('qa_stage_timeout_seconds').value).toBe('3600')
    expect([field('qa_stage_timeout_seconds').min, field('qa_stage_timeout_seconds').max, field('qa_stage_timeout_seconds').step]).toEqual(['60', '86400', '1'])
    expect(field('qa_cost_ceiling_usd').value).toBe('10')
    expect([field('qa_cost_ceiling_usd').min, field('qa_cost_ceiling_usd').max, field('qa_cost_ceiling_usd').step]).toEqual(['0', '100000', '0.5'])
    expect(field('label-qa_trigger').value).toBe('factory:qa')
    expect(field('label-qa_prefix').value).toBe('qa:')
    for (const name of ['qa_on_pull_requests', 'qa_factory_prs', 'qa_tag_pattern', 'qa_stage_timeout_seconds', 'qa_cost_ceiling_usd', 'label-qa_trigger', 'label-qa_prefix']) expect(group.contains(field(name)), name).toBe(true)
    for (const said of [ja.settings.qa_on_pull_requests, ja.settings.qa_factory_prs, ja.settings.qa_tag_pattern, ja.settings.qa_stage_timeout_seconds, ja.settings.qa_cost_ceiling_usd, ja.settings.labelQaTrigger, ja.settings.labelQaPrefix]) expect(group.textContent).toContain(said)
    // The two switches are checkboxes with their sentence as the label.
    expect(field('qa_on_pull_requests').type).toBe('checkbox')
    expect(field('qa_on_pull_requests').closest('label')!.textContent).toBe(ja.settings.qa_on_pull_requests)
    // The QA labels are no longer in the labels group, which keeps its four.
    expect(screen.getByText(ja.settings.labels).closest('.ahk-f-group')!.querySelectorAll('.ahk-field')).toHaveLength(4)
    // Two examples under the pattern.
    expect(text('factory-settings-qa_tag_pattern-hint')).toBe(ja.settings.qaTagPatternHint)
    expect(ja.settings.qaTagPatternHint).toContain('v*')
    expect(ja.settings.qaTagPatternHint).toContain('release-*')
  })

  it('shows the shipped default for a QA field a backend from before the QA mode leaves out, and sends nothing for it', async () => {
    const before = example<Settings>('settings.json') as Partial<Settings>
    for (const key of ['qa_on_pull_requests', 'qa_factory_prs', 'qa_tag_pattern', 'qa_stage_timeout_seconds', 'qa_cost_ceiling_usd'] as const) delete before[key]
    const { calls } = await show({ settings: async () => before as Settings })
    expect(field('qa_stage_timeout_seconds').value).toBe('3600')
    expect(field('qa_cost_ceiling_usd').value).toBe('10')
    expect(field('qa_tag_pattern').value).toBe('v*')
    expect(field('qa_on_pull_requests').checked).toBe(true)
    expect(field('qa_factory_prs').checked).toBe(false)
    expect(screen.getByTestId('factory-settings-form').textContent).not.toContain('undefined')
    // Nothing typed, nothing sent: the form says that nothing changed.
    await save()
    expect(text('factory-settings-told')).toBe(ja.settings.nothingChanged)
    expect(calls.some((call) => call.name === 'saveSettings')).toBe(false)
    // The same by the function the form uses.
    const whole = filled(before as Settings)
    expect([whole.qa_stage_timeout_seconds, whole.qa_cost_ceiling_usd, whole.qa_tag_pattern, whole.qa_on_pull_requests, whole.qa_factory_prs]).toEqual([3600, 10, 'v*', true, false])
    expect(filled(example<Settings>('settings.json'))).toEqual(example<Settings>('settings.json'))
  })

  it('works out the body: a switch, the pattern (empty runs no tag), a number, and a QA label among the six', () => {
    const settings = example<Settings>('settings.json')
    const numbers = drafted(settings).numbers
    expect(changes(settings, drafted(settings))).toEqual({ body: {}, bad: null })
    expect(changes(settings, drafted(settings, { qa_factory_prs: true })).body).toEqual({ qa_factory_prs: true })
    expect(changes(settings, drafted(settings, { qa_on_pull_requests: false })).body).toEqual({ qa_on_pull_requests: false })
    expect(changes(settings, drafted(settings, { qa_tag_pattern: '  ' })).body).toEqual({ qa_tag_pattern: '' })
    expect(changes(settings, drafted(settings, { qa_tag_pattern: ' release-* ' })).body).toEqual({ qa_tag_pattern: 'release-*' })
    expect(changes(settings, drafted(settings, { qa_tag_pattern: 'v'.repeat(64) })).bad).toBeNull()
    expect(changes(settings, drafted(settings, { qa_tag_pattern: 'v'.repeat(65) })).bad).toBe('qa_tag_pattern')
    for (const text of ['0', '-1', '100001', '', 'ten']) expect(changes(settings, drafted(settings, { numbers: { ...numbers, qa_cost_ceiling_usd: text } })).bad, text).toBe('qa_cost_ceiling_usd')
    expect(changes(settings, drafted(settings, { numbers: { ...numbers, qa_cost_ceiling_usd: '2.5' } })).body).toEqual({ qa_cost_ceiling_usd: 2.5 })
    for (const text of ['59', '86401', '2.5']) expect(changes(settings, drafted(settings, { numbers: { ...numbers, qa_stage_timeout_seconds: text } })).bad, text).toBe('qa_stage_timeout_seconds')
    expect(changes(settings, drafted(settings, { numbers: { ...numbers, qa_stage_timeout_seconds: '7200' } })).body).toEqual({ qa_stage_timeout_seconds: 7200 })
    // Every label is sent together, the changed one among them; a QA label left blank keeps its value.
    expect(changes(settings, drafted(settings, { labels: { ...settings.labels, qa_prefix: 'quality:' } })).body).toEqual({ labels: { ...settings.labels, qa_prefix: 'quality:' } })
    expect(changes(settings, drafted(settings, { labels: { ...settings.labels, qa_trigger: ' ', approve: 'factory:go' } })).body).toEqual({ labels: { ...settings.labels, approve: 'factory:go' } })
  })

  it('refuses a QA number out of its range and a pattern too long, naming the field, and sends the switch and the pattern together', async () => {
    const { calls } = await show()
    type('qa_cost_ceiling_usd', '0')
    await save()
    expect(text('factory-settings-told')).toBe('「QA の実行 1 件の費用の上限（ドル）」は 0 より大きく 100000 以下の数で書いてください。')
    expect(field('qa_cost_ceiling_usd').getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(field('qa_cost_ceiling_usd'))
    type('qa_cost_ceiling_usd', '10')
    type('qa_stage_timeout_seconds', '59')
    await save()
    expect(text('factory-settings-told')).toBe('「QA の工程 1 回の上限（秒）」は 60 から 86400 の整数で書いてください。')
    type('qa_stage_timeout_seconds', '3600')
    type('qa_tag_pattern', 'v'.repeat(65))
    await save()
    expect(text('factory-settings-told')).toBe('「QA を走らせる tag の名前の形（glob。空で走らせない）」は 64 字までです。空にすると、tag では走らせません。')
    expect(field('qa_tag_pattern').getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(field('qa_tag_pattern'))
    expect(calls.some((call) => call.name === 'saveSettings')).toBe(false)
    type('qa_tag_pattern', '')
    expect(field('qa_tag_pattern').hasAttribute('aria-invalid')).toBe(false)
    fireEvent.click(field('qa_factory_prs'))
    await save()
    expect(calls.find((call) => call.name === 'saveSettings')?.args).toEqual([{ qa_factory_prs: true, qa_tag_pattern: '' }])
  })
})
