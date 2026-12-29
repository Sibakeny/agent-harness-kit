// The factory's settings: the repository and its default branch, the merge
// method, the language it writes in, the four labels, the limits, the QA mode's
// seven items, and a model and a reasoning effort per role. Saving sends only the fields that changed,
// as an action the resident process takes on its next round; the box waits for
// it and reads the settings again.
//
// The form is the card itself, in six groups, and its last part is the bar that stays in sight with the button and what
// is wrong. While a save waits there is no form, and what the backend refused is said at the top of the card.

import { Btn } from '@kirocrew/app-sdk/ui'
import { useEffect, useState, type FormEvent } from 'react'
import { EFFORTS, MERGE_METHODS, ROLE_EFFORTS, ROLES, WRITING_LANGUAGES, type Action, type Labels, type Outcome, type Settings, type SettingsBody } from '../factoryTypes'
import { Failure, Loading, Screen } from '../Screen'
import type { Words } from '../words'
import type { FactoryClient } from './api'
import { FormDock, said, STAGE_ROLE, useFormFocus, Waiting, wrongBy } from './parts'
import type { FactoryWords } from './words'

export interface FactorySettingsProps {
  client: FactoryClient
  words: FactoryWords
  base: Words
  /** Read while the page is the one on screen; defaults to always. */
  shown?: boolean
  /** Open the factory status page. */
  onStatus: () => void
}

/**
 * The numbers in the order the form shows them, each with the least and the most the factory takes
 * (`Settings` in backend/factory/model.py). The two ceilings may have a fraction and must be above
 * their least; the rest are whole numbers. The last two stand in the QA group.
 */
const RANGES = {
  cost_ceiling_usd: [0, 100000],
  stage_timeout_seconds: [60, 86400],
  stage_retries: [0, 10],
  start_approval_wait_seconds: [60, 86400],
  start_retries: [0, 10],
  github_writes_per_hour: [1, 1000],
  max_ci_red: [1, 20],
  max_not_ready: [1, 20],
  max_verify_failed: [1, 20],
  max_merge_failed: [1, 20],
  poll_seconds: [5, 3600],
  max_parallel_runs: [1, 8],
  max_parallel_units: [1, 12],
  qa_stage_timeout_seconds: [60, 86400],
  qa_cost_ceiling_usd: [0, 100000],
} as const satisfies Partial<Record<keyof Settings, readonly [number, number]>>
type NumberField = keyof typeof RANGES
const NUMBERS = Object.keys(RANGES) as NumberField[]
/** The numbers of the QA group (docs/factory.md, section 17.8); the others are the limits. */
const QA_NUMBERS: readonly NumberField[] = ['qa_stage_timeout_seconds', 'qa_cost_ceiling_usd']
const LIMIT_NUMBERS = NUMBERS.filter((key) => !QA_NUMBERS.includes(key))
/** The two ceilings: a fraction is fine, and 0 is not. */
const AMOUNTS: readonly NumberField[] = ['cost_ceiling_usd', 'qa_cost_ceiling_usd']
/** The most a tag pattern may be (`qa_tag_pattern` in backend/factory/model.py). */
const MAX_TAG_PATTERN = 64
/** The two switches of the QA group. */
const QA_SWITCHES = ['qa_on_pull_requests', 'qa_factory_prs'] as const
type Switch = (typeof QA_SWITCHES)[number]
/** The roles the factory runs, which is not every role of the kit: `ahk-crew` runs no stage. */
const RUN_ROLES = ROLES.filter((role) => Object.values(STAGE_ROLE).includes(role))
type LabelKey = { key: keyof Labels; word: 'labelTrigger' | 'labelApprove' | 'labelStop' | 'labelStatePrefix' | 'labelQaTrigger' | 'labelQaPrefix' }
const LABEL_KEYS: LabelKey[] = [
  { key: 'trigger', word: 'labelTrigger' },
  { key: 'approve', word: 'labelApprove' },
  { key: 'stop', word: 'labelStop' },
  { key: 'state_prefix', word: 'labelStatePrefix' },
]
/** The two labels of the QA mode, in its group. */
const QA_LABEL_KEYS: LabelKey[] = [
  { key: 'qa_trigger', word: 'labelQaTrigger' },
  { key: 'qa_prefix', word: 'labelQaPrefix' },
]

/** The ids that tie a heading to its group, and a field that is wrong to the sentence that says how. */
const REPO = 'ahk-f-settings-repo'
const LABELS = 'ahk-f-settings-labels'
const LANGUAGE_NOTE = 'ahk-f-settings-language-note'
const LIMITS = 'ahk-f-settings-limits'
const QA = 'ahk-f-settings-qa'
const MODELS = 'ahk-f-settings-models'
const EFFORT = 'ahk-f-settings-efforts'
const TOLD = 'ahk-f-settings-told'

/** The form's text for every field, as typed. A role's effort is '' while it is left at the kit's default. */
interface Draft {
  default_branch: string
  merge_method: string
  language: string
  labels: Record<keyof Labels, string>
  numbers: Record<NumberField, string>
  qa_on_pull_requests: boolean
  qa_factory_prs: boolean
  qa_tag_pattern: string
  role_models: Record<string, string>
  role_efforts: Record<string, string>
}

/** The field the sentence in the bar is about: a number out of its range, or the tag pattern too long. */
type Bad = NumberField | 'qa_tag_pattern'

/**
 * The shipped values of the fields the form shows (`Settings` in backend/factory/model.py). A backend from before one of them
 * leaves it out of its answer; the form then shows the default, which is what such a factory ran with, and sends nothing for it.
 */
const DEFAULTS = {
  language: 'ja',
  cost_ceiling_usd: 20,
  stage_timeout_seconds: 1800,
  stage_retries: 2,
  start_approval_wait_seconds: 600,
  start_retries: 3,
  github_writes_per_hour: 120,
  max_ci_red: 3,
  max_not_ready: 2,
  max_verify_failed: 3,
  max_merge_failed: 2,
  poll_seconds: 60,
  max_parallel_runs: 1,
  max_parallel_units: 2,
  qa_on_pull_requests: true,
  qa_factory_prs: false,
  qa_tag_pattern: 'v*',
  qa_stage_timeout_seconds: 3600,
  qa_cost_ceiling_usd: 10,
} as const satisfies Partial<Settings>

/** The settings with every field the form shows filled in: the backend's value where it gave one, else the default. */
export function filled(settings: Settings): Settings {
  const whole = { ...settings }
  for (const key of Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]) {
    if (whole[key] === undefined || whole[key] === null) (whole as Record<string, unknown>)[key] = DEFAULTS[key]
  }
  return whole
}

function draftOf(given: Settings): Draft {
  const settings = filled(given)
  return {
    default_branch: settings.default_branch,
    merge_method: settings.merge_method,
    language: settings.language,
    labels: { ...settings.labels },
    numbers: Object.fromEntries(NUMBERS.map((key) => [key, String(settings[key])])) as Record<NumberField, string>,
    qa_on_pull_requests: settings.qa_on_pull_requests,
    qa_factory_prs: settings.qa_factory_prs,
    qa_tag_pattern: settings.qa_tag_pattern,
    role_models: Object.fromEntries(RUN_ROLES.map((role) => [role, settings.role_models[role] ?? ''])),
    role_efforts: Object.fromEntries(RUN_ROLES.map((role) => [role, settings.role_efforts[role] ?? ''])),
  }
}

/** The map as it is to be sent: the roles the form shows as drawn, the others as they were, and none with an empty value. */
function perRole(before: Record<string, string>, drawn: Record<string, string>): Record<string, string> | null {
  const after = Object.fromEntries(Object.entries({ ...before, ...drawn }).map(([role, value]) => [role, value.trim()]).filter(([, value]) => value))
  const changed = Object.keys(after).length !== Object.keys(before).length || Object.entries(after).some(([role, value]) => before[role] !== value)
  return changed ? after : null
}

/** What changed between the settings read and the form, as the body to send; `bad` names the first field the factory would refuse. */
export function changes(given: Settings, draft: Draft): { body: SettingsBody; bad: Bad | null } {
  // Against the filled-in settings: a field the backend left out is its default on the form, and typing nothing sends nothing.
  const settings = filled(given)
  const body: SettingsBody = {}
  if (draft.default_branch.trim() && draft.default_branch.trim() !== settings.default_branch) body.default_branch = draft.default_branch.trim()
  if (draft.merge_method !== settings.merge_method && (MERGE_METHODS as readonly string[]).includes(draft.merge_method)) body.merge_method = draft.merge_method as Settings['merge_method']
  if (draft.language !== settings.language && (WRITING_LANGUAGES as readonly string[]).includes(draft.language)) body.language = draft.language as Settings['language']
  const labels: Labels = { ...settings.labels }
  for (const key of Object.keys(draft.labels) as (keyof Labels)[]) labels[key] = draft.labels[key].trim()
  // A label left blank keeps its old value: every label is always sent, the six together.
  if ([...LABEL_KEYS, ...QA_LABEL_KEYS].some(({ key }) => labels[key] && labels[key] !== settings.labels[key])) body.labels = { ...settings.labels, ...Object.fromEntries(Object.entries(labels).filter(([, value]) => value)) }
  for (const key of NUMBERS) {
    const text = draft.numbers[key].trim()
    const value = Number(text)
    const [low, high] = RANGES[key]
    const fits = AMOUNTS.includes(key) ? value > low && value <= high : Number.isInteger(value) && value >= low && value <= high
    if (!text || !fits) return { body, bad: key }
    if (value !== settings[key]) body[key] = value
  }
  for (const key of QA_SWITCHES) if (draft[key] !== settings[key]) body[key] = draft[key]
  const pattern = draft.qa_tag_pattern.trim()
  if (pattern.length > MAX_TAG_PATTERN) return { body, bad: 'qa_tag_pattern' }
  if (pattern !== settings.qa_tag_pattern) body.qa_tag_pattern = pattern
  // A model or an effort set for a role the form does not show is kept as it is.
  const models = perRole(settings.role_models, draft.role_models)
  if (models) body.role_models = models
  const efforts = perRole(settings.role_efforts, draft.role_efforts)
  if (efforts) body.role_efforts = efforts
  return { body, bad: null }
}

export function FactorySettings({ client, words, base, shown = true, onStatus }: FactorySettingsProps) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  const [told, setTold] = useState<'nothingChanged' | { bad: Bad } | null>(null)
  // The field that sentence is about, until something is typed in it. The sentence stays: it says the range.
  const [wrong, setWrong] = useState<Bad | null>(null)
  const [busy, setBusy] = useState(false)
  const [action, setAction] = useState<Action | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null | undefined>(undefined)
  const focus = useFormFocus()

  const read = async () => {
    try {
      // Both together: a save made before this page was opened must not show the old values as if nothing was sent.
      const [next, list] = await Promise.all([client.settings(), client.actions().catch(() => null)])
      const waiting = list?.pending.filter((one) => one.kind === 'settings' && !list.settled.some((done) => done.action_id === one.id)).at(-1)
      if (waiting) {
        setAction(waiting)
        setOutcome(undefined)
      }
      setSettings(next)
      setDraft(draftOf(next))
      setThrown(null)
    } catch (error) {
      setThrown(error ?? new Error('unknown'))
    }
  }
  useEffect(() => {
    void read()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    // Enter in a field saves as the button does, also while the button is at work.
    if (!settings || !draft || busy) return
    setTold(null)
    setThrown(null)
    const { body, bad } = changes(settings, draft)
    setWrong(bad)
    if (bad) {
      setTold({ bad })
      return focus.refused()
    }
    if (!Object.keys(body).length) return setTold('nothingChanged')
    setBusy(true)
    try {
      const accepted = await client.saveSettings(body)
      setAction(accepted.action)
      setOutcome(undefined)
      focus.sent()
    } catch (error) {
      setThrown(error ?? new Error('unknown'))
    } finally {
      setBusy(false)
    }
  }

  const settled = (result: Outcome | null) => {
    setOutcome(result)
    // Taken: the resident process has saved them. Read them again so the form shows what it holds now.
    if (result?.ok) void read()
  }

  const badText = (field: Bad) => {
    if (field === 'qa_tag_pattern') return words.settings.badPattern(words.settings[field], MAX_TAG_PATTERN)
    const [low, high] = RANGES[field]
    return AMOUNTS.includes(field) ? words.settings.badAmount(words.settings[field], high) : words.settings.badNumber(words.settings[field], low, high)
  }
  /** A number's field: its range, its step, and the mark while it is the one that is wrong. */
  const numberField = (key: NumberField) => (
    <label key={key} className="ahk-field">
      {words.settings[key]}
      <input
        type="number"
        min={RANGES[key][0]}
        max={RANGES[key][1]}
        step={AMOUNTS.includes(key) ? 0.5 : 1}
        value={draft?.numbers[key] ?? ''}
        onChange={(event) => {
          set((before) => ({ ...before, numbers: { ...before.numbers, [key]: event.target.value } }))
          setWrong((before) => (before === key ? null : before))
        }}
        {...wrongBy(wrong === key && TOLD)}
        data-testid={`factory-settings-${key}`}
      />
      {AMOUNTS.includes(key) ? <span className="ahk-note">{words.cost.ceilingNote}</span> : null}
    </label>
  )
  const labelField = ({ key, word }: LabelKey) => (
    <label key={key} className="ahk-field">
      {words.settings[word]}
      <input type="text" value={draft?.labels[key] ?? ''} onChange={(event) => set((before) => ({ ...before, labels: { ...before.labels, [key]: event.target.value } }))} data-testid={`factory-settings-label-${key}`} />
    </label>
  )
  const switchField = (key: Switch) => (
    <label key={key} className="ahk-field ahk-f-check">
      <input type="checkbox" checked={draft?.[key] ?? false} onChange={(event) => set((before) => ({ ...before, [key]: event.target.checked }))} data-testid={`factory-settings-${key}`} />
      {words.settings[key]}
    </label>
  )
  const set = (change: (before: Draft) => Draft) => setDraft((before) => (before ? change(before) : before))

  const errorNotice = thrown ? <Failure data-testid="factory-settings-error">{said(thrown, words, base)}</Failure> : null

  return (
    <Screen data-testid="factory-settings" title={words.settings.heading} intro={words.settings.intro}>
      {settings && draft && !action ? (
        // The page says what is wrong with a number in its own words, so the browser's own bubble is not asked for (noValidate).
        <form className="ahk-card" ref={focus.form} onSubmit={(event) => void save(event)} noValidate data-testid="factory-settings-form">
          <div className="ahk-f-group" role="group" aria-labelledby={REPO}>
            <h3 id={REPO}>{words.settings.groupRepo}</h3>
            <div className="ahk-f-form">
              <div className="ahk-field">
                {words.settings.repo}
                <span className="ahk-mono" data-testid="factory-settings-repo">
                  {settings.repo}
                </span>
                <span className="ahk-note">{settings.repo ? words.settings.repoNote : words.settings.repoUnset}</span>
              </div>
              <label className="ahk-field">
                {words.settings.default_branch}
                <input type="text" value={draft.default_branch} onChange={(event) => set((before) => ({ ...before, default_branch: event.target.value }))} data-testid="factory-settings-default_branch" />
              </label>
              <label className="ahk-field">
                {words.settings.merge_method}
                <select value={draft.merge_method} onChange={(event) => set((before) => ({ ...before, merge_method: event.target.value }))} data-testid="factory-settings-merge_method">
                  {MERGE_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {words.mergeMethod[method]}
                    </option>
                  ))}
                </select>
              </label>
              {/* The note is tied to the select by aria-describedby, not put in its name: a screen reader says the short name, then the note once. */}
              <label className="ahk-field">
                {words.settings.language}
                <select value={draft.language} onChange={(event) => set((before) => ({ ...before, language: event.target.value }))} aria-describedby={LANGUAGE_NOTE} data-testid="factory-settings-language">
                  {WRITING_LANGUAGES.map((language) => (
                    <option key={language} value={language}>
                      {words.writingLanguage[language]}
                    </option>
                  ))}
                </select>
                <span className="ahk-note" id={LANGUAGE_NOTE} data-testid="factory-settings-language-note">
                  {words.settings.languageNote}
                </span>
              </label>
            </div>
          </div>
          <div className="ahk-f-group" role="group" aria-labelledby={LABELS}>
            <h3 id={LABELS}>{words.settings.labels}</h3>
            <div className="ahk-f-form">{LABEL_KEYS.map(labelField)}</div>
          </div>
          <div className="ahk-f-group" role="group" aria-labelledby={LIMITS}>
            <h3 id={LIMITS}>{words.settings.limits}</h3>
            <div className="ahk-f-form">{LIMIT_NUMBERS.map(numberField)}</div>
          </div>
          <div className="ahk-f-group" role="group" aria-labelledby={QA} data-testid="factory-settings-qa">
            <h3 id={QA}>{words.settings.groupQa}</h3>
            <div className="ahk-f-form">
              {QA_SWITCHES.map(switchField)}
              <label className="ahk-field">
                {words.settings.qa_tag_pattern}
                <input
                  type="text"
                  value={draft.qa_tag_pattern}
                  maxLength={MAX_TAG_PATTERN}
                  onChange={(event) => {
                    set((before) => ({ ...before, qa_tag_pattern: event.target.value }))
                    setWrong((before) => (before === 'qa_tag_pattern' ? null : before))
                  }}
                  {...wrongBy(wrong === 'qa_tag_pattern' && TOLD)}
                  data-testid="factory-settings-qa_tag_pattern"
                />
                <span className="ahk-note" data-testid="factory-settings-qa_tag_pattern-hint">
                  {words.settings.qaTagPatternHint}
                </span>
              </label>
              {QA_NUMBERS.map(numberField)}
              {QA_LABEL_KEYS.map(labelField)}
            </div>
          </div>
          <div className="ahk-f-group" role="group" aria-labelledby={MODELS}>
            <h3 id={MODELS}>{words.settings.roleModels}</h3>
            <p className="ahk-note">{words.settings.roleModelsNote}</p>
            <div className="ahk-f-form">
              {RUN_ROLES.map((role) => (
                <label key={role} className="ahk-field">
                  <span className="ahk-mono">{role}</span>
                  <input type="text" value={draft.role_models[role] ?? ''} placeholder={words.settings.roleModelDefault} onChange={(event) => set((before) => ({ ...before, role_models: { ...before.role_models, [role]: event.target.value } }))} data-testid={`factory-settings-model-${role}`} />
                </label>
              ))}
            </div>
          </div>
          <div className="ahk-f-group" role="group" aria-labelledby={EFFORT}>
            <h3 id={EFFORT}>{words.settings.roleEfforts}</h3>
            <p className="ahk-note">{words.settings.roleEffortsNote}</p>
            <div className="ahk-f-form">
              {RUN_ROLES.map((role) => (
                <label key={role} className="ahk-field">
                  <span className="ahk-mono">{role}</span>
                  <select value={draft.role_efforts[role] ?? ''} onChange={(event) => set((before) => ({ ...before, role_efforts: { ...before.role_efforts, [role]: event.target.value } }))} data-testid={`factory-settings-effort-${role}`}>
                    <option value="">{words.settings.roleEffortDefault}</option>
                    {EFFORTS.map((effort) => (
                      <option key={effort} value={effort}>
                        {effort}
                      </option>
                    ))}
                  </select>
                  {draft.role_efforts[role] ? null : (
                    <span className="ahk-note" data-testid={`factory-settings-effort-default-${role}`}>
                      {words.settings.roleEffortIs(ROLE_EFFORTS[role])}
                    </span>
                  )}
                </label>
              ))}
            </div>
          </div>
          <FormDock
            testId="factory-settings-dock"
            words={words}
            messages={[
              told ? (
                <Failure id={TOLD} data-testid="factory-settings-told">
                  {told === 'nothingChanged' ? words.settings.nothingChanged : badText(told.bad)}
                </Failure>
              ) : null,
              errorNotice,
            ]}
          >
            <Btn primary type="submit" busy={busy} data-testid="factory-settings-save">
              {busy ? words.settings.saving : words.settings.save}
            </Btn>
          </FormDock>
        </form>
      ) : (
        <div className="ahk-card" ref={focus.card} tabIndex={action ? -1 : undefined}>
          {errorNotice}
          {!settings && !thrown ? <Loading>{base.loading}</Loading> : null}
          {action ? (
            <Waiting key={action.id} client={client} action={action} words={words} base={base} shown={shown} onStatus={onStatus} onSettled={settled}>
              {outcome !== undefined ? (
                <div className="ahk-foot">
                  {outcome?.ok ? <span data-testid="factory-settings-saved">{words.settings.saved}</span> : null}
                  <Btn onClick={() => setAction(null)} data-testid="factory-settings-again">
                    {words.settings.heading}
                  </Btn>
                </div>
              ) : null}
            </Waiting>
          ) : null}
        </div>
      )}
    </Screen>
  )
}
