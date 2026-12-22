// The factory's settings: the repository and its default branch, the merge
// method, the four labels, the limits, and a model per role. Saving sends only
// the fields that changed, as an action the resident process takes on its
// next round; the box waits for it and reads the settings again.

import { Btn } from '@kirocrew/app-sdk/ui'
import { useEffect, useState, type FormEvent } from 'react'
import { MERGE_METHODS, ROLES, type Action, type Labels, type Outcome, type Settings, type SettingsBody } from '../factoryTypes'
import type { Words } from '../words'
import type { FactoryClient } from './api'
import { said, Waiting } from './parts'
import type { FactoryWords } from './words'

export interface FactorySettingsProps {
  client: FactoryClient
  words: FactoryWords
  base: Words
}

/** The numbers, in the order the form shows them; `cost_ceiling_usd` may have a fraction, the rest are counts. */
const NUMBERS = ['cost_ceiling_usd', 'stage_timeout_seconds', 'stage_retries', 'github_writes_per_hour', 'max_ci_red', 'max_not_ready', 'max_verify_failed', 'max_merge_failed', 'poll_seconds', 'max_parallel_runs'] as const
type NumberField = (typeof NUMBERS)[number]
const LABEL_KEYS: { key: keyof Labels; word: 'labelTrigger' | 'labelApprove' | 'labelStop' | 'labelStatePrefix' }[] = [
  { key: 'trigger', word: 'labelTrigger' },
  { key: 'approve', word: 'labelApprove' },
  { key: 'stop', word: 'labelStop' },
  { key: 'state_prefix', word: 'labelStatePrefix' },
]

/** The form's text for every field, as typed. */
interface Draft {
  default_branch: string
  merge_method: string
  labels: Record<keyof Labels, string>
  numbers: Record<NumberField, string>
  role_models: Record<string, string>
}

function draftOf(settings: Settings): Draft {
  return {
    default_branch: settings.default_branch,
    merge_method: settings.merge_method,
    labels: { trigger: settings.labels.trigger, approve: settings.labels.approve, stop: settings.labels.stop, state_prefix: settings.labels.state_prefix },
    numbers: Object.fromEntries(NUMBERS.map((key) => [key, String(settings[key])])) as Record<NumberField, string>,
    role_models: Object.fromEntries(ROLES.map((role) => [role, settings.role_models[role] ?? ''])),
  }
}

/** What changed between the settings read and the form, as the body to send; `bad` names the first number that is not one. */
export function changes(settings: Settings, draft: Draft): { body: SettingsBody; bad: NumberField | null } {
  const body: SettingsBody = {}
  if (draft.default_branch.trim() && draft.default_branch.trim() !== settings.default_branch) body.default_branch = draft.default_branch.trim()
  if (draft.merge_method !== settings.merge_method && (MERGE_METHODS as readonly string[]).includes(draft.merge_method)) body.merge_method = draft.merge_method as Settings['merge_method']
  const labels: Labels = { trigger: draft.labels.trigger.trim(), approve: draft.labels.approve.trim(), stop: draft.labels.stop.trim(), state_prefix: draft.labels.state_prefix.trim() }
  // A label left blank keeps its old value: every one of the four is always sent.
  if (LABEL_KEYS.some(({ key }) => labels[key] && labels[key] !== settings.labels[key])) body.labels = { ...settings.labels, ...Object.fromEntries(Object.entries(labels).filter(([, value]) => value)) }
  for (const key of NUMBERS) {
    const text = draft.numbers[key].trim()
    const value = Number(text)
    if (!text || !Number.isFinite(value) || value < 0 || (key !== 'cost_ceiling_usd' && !Number.isInteger(value))) return { body, bad: key }
    if (value !== settings[key]) body[key] = value
  }
  const models = Object.fromEntries(Object.entries(draft.role_models).map(([role, model]) => [role, model.trim()]).filter(([, model]) => model))
  const before = settings.role_models
  if (Object.keys(models).length !== Object.keys(before).length || Object.entries(models).some(([role, model]) => before[role] !== model)) body.role_models = models
  return { body, bad: null }
}

export function FactorySettings({ client, words, base }: FactorySettingsProps) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [thrown, setThrown] = useState<unknown>(null)
  const [told, setTold] = useState<'nothingChanged' | { badNumber: NumberField } | null>(null)
  const [busy, setBusy] = useState(false)
  const [action, setAction] = useState<Action | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null | undefined>(undefined)

  const read = async () => {
    try {
      const next = await client.settings()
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
    if (!settings || !draft) return
    setTold(null)
    setThrown(null)
    const { body, bad } = changes(settings, draft)
    if (bad) return setTold({ badNumber: bad })
    if (!Object.keys(body).length) return setTold('nothingChanged')
    setBusy(true)
    try {
      const accepted = await client.saveSettings(body)
      setAction(accepted.action)
      setOutcome(undefined)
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

  const set = (change: (before: Draft) => Draft) => setDraft((before) => (before ? change(before) : before))

  return (
    <div className="ahk-card" data-testid="factory-settings">
      <h2>{words.settings.heading}</h2>
      <p className="ahk-muted">{words.settings.intro}</p>
      {thrown ? (
        <p className="ahk-notice" data-tone="error" role="alert" data-testid="factory-settings-error">
          {said(thrown, words, base)}
        </p>
      ) : null}
      {!settings && !thrown ? <p className="ahk-muted">{base.loading}</p> : null}
      {action ? (
        <Waiting client={client} action={action} words={words} base={base} onSettled={settled}>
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
      {/* The page says what is wrong with a number in its own words, so the browser's own bubble is not asked for (noValidate). */}
      {settings && draft && !action ? (
        <form onSubmit={(event) => void save(event)} noValidate data-testid="factory-settings-form">
          <div className="ahk-f-form">
            <div className="ahk-field">
              {words.settings.repo}
              <span className="ahk-mono" data-testid="factory-settings-repo">
                {settings.repo}
              </span>
              <span className="ahk-note">{words.settings.repoNote}</span>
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
          </div>
          <h3>{words.settings.labels}</h3>
          <div className="ahk-f-form">
            {LABEL_KEYS.map(({ key, word }) => (
              <label key={key} className="ahk-field">
                {words.settings[word]}
                <input type="text" value={draft.labels[key]} onChange={(event) => set((before) => ({ ...before, labels: { ...before.labels, [key]: event.target.value } }))} data-testid={`factory-settings-label-${key}`} />
              </label>
            ))}
          </div>
          <h3>{words.settings.limits}</h3>
          <div className="ahk-f-form">
            {NUMBERS.map((key) => (
              <label key={key} className="ahk-field">
                {words.settings[key]}
                <input type="number" min={0} step={key === 'cost_ceiling_usd' ? 0.5 : 1} value={draft.numbers[key]} onChange={(event) => set((before) => ({ ...before, numbers: { ...before.numbers, [key]: event.target.value } }))} data-testid={`factory-settings-${key}`} />
                {key === 'cost_ceiling_usd' ? <span className="ahk-note">{words.cost.ceilingNote}</span> : null}
              </label>
            ))}
          </div>
          <h3>{words.settings.roleModels}</h3>
          <p className="ahk-note">{words.settings.roleModelsNote}</p>
          <div className="ahk-f-form">
            {ROLES.map((role) => (
              <label key={role} className="ahk-field">
                <span className="ahk-mono">{role}</span>
                <input type="text" value={draft.role_models[role] ?? ''} placeholder={words.settings.roleModelDefault} onChange={(event) => set((before) => ({ ...before, role_models: { ...before.role_models, [role]: event.target.value } }))} data-testid={`factory-settings-model-${role}`} />
              </label>
            ))}
          </div>
          {told ? (
            <p className="ahk-notice" data-tone="error" role="alert" data-testid="factory-settings-told">
              {told === 'nothingChanged' ? words.settings.nothingChanged : words.settings.badNumber(words.settings[told.badNumber])}
            </p>
          ) : null}
          <div className="ahk-foot">
            <Btn primary type="submit" busy={busy} data-testid="factory-settings-save">
              {busy ? words.settings.saving : words.settings.save}
            </Btn>
          </div>
        </form>
      ) : null}
    </div>
  )
}
