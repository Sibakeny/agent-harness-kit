// One agent: what it can do, a form to change four fields of it, and its tags.

import { Badge, Btn } from '@kirocrew/app-sdk/ui'
import { useEffect, useRef, useState, type FormEvent, type Ref } from 'react'
import { failure, type Client } from './api'
import { stateOf } from './AgentList'
import { Avatar } from './Avatar'
import { Empty, Failure, Loading } from './Screen'
import type { AgentDetail as Detail, AgentRow, Changes } from './types'
import { useWords } from './words'

const KNOWN_TOOLS = ['fs_read', 'fs_write', 'execute_bash', 'grep', 'glob', 'web_search', 'web_fetch', 'code']

export interface AgentDetailProps {
  client: Client
  row: AgentRow
  project: string
  /** The heading takes the focus when the agent is opened. */
  headingRef?: Ref<HTMLHeadingElement>
  onSaved: () => void
  onTags: (tags: string[]) => void
}

export function AgentDetail({ client, row, project, headingRef, onSaved, onTags }: AgentDetailProps) {
  const words = useWords()
  const [detail, setDetail] = useState<Detail | null>(null)
  // What was thrown and which thing was said, not sentences: those are made when drawing, in the language of that moment.
  const [error, setError] = useState<unknown>(null)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<{ description: string; model: string; prompt: string; tools: string[]; extra: string }>({ description: '', model: '', prompt: '', tools: [], extra: '' })
  const [saving, setSaving] = useState(false)
  // An object, so that the same thing said twice is brought into sight twice.
  const [said, setSaid] = useState<{ what: 'saved' | 'nothing' } | null>(null)
  const [tagText, setTagText] = useState('')
  const notices = useRef<HTMLDivElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const firstField = useRef<HTMLInputElement>(null)
  const wasEditing = useRef(false)

  // `quietly`: read the file again without clearing what the page just said (after a conflict, the message must stay).
  const read = async (quietly = false) => {
    if (!quietly) {
      setError(null)
      setSaid(null)
    }
    try {
      const next = await client.detail(row.path, project)
      setDetail(next)
      setForm({ description: next.description, model: next.model, prompt: next.prompt, tools: next.tools.filter((t) => KNOWN_TOOLS.includes(t)), extra: next.tools.filter((t) => !KNOWN_TOOLS.includes(t)).join(', ') })
    } catch (thrown) {
      setError(thrown ?? new Error('unknown'))
    }
  }

  useEffect(() => {
    setDetail(null)
    setEditing(false)
    if (row.defined && row.path) void read()
    // The row's path names the file; the client and project come with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.path, project])

  // The button that was pressed goes away with the change, and the keyboard must not lose its place with it.
  useEffect(() => {
    if (wasEditing.current === editing) return
    wasEditing.current = editing
    if (editing) firstField.current?.focus()
    // This one comes after an answer of the backend: a person who has gone on to another control meanwhile stays there.
    else if (!document.activeElement || document.activeElement === document.body) editButton.current?.focus()
  }, [editing])

  // What came of a button further down is said near the heading, which may be out of sight. jsdom has no `scrollIntoView`.
  const showNotices = () => notices.current?.scrollIntoView?.({ block: 'nearest' })
  useEffect(() => {
    if (error) showNotices()
  }, [error])
  useEffect(() => {
    if (said) showNotices()
  }, [said])

  // The dashboard saves only JSON definitions in the machine's folder, and this app cannot write there itself.
  const inFile = detail?.format === 'markdown' && detail.origin !== 'project'
  const canEdit = detail !== null && !editing && !detail.readonly && !inFile

  const tools = () => [...form.tools, ...form.extra.split(',').map((t) => t.trim()).filter(Boolean)]

  const changes = (): Changes => {
    if (!detail) return {}
    const out: Changes = {}
    if (form.description !== detail.description) out.description = form.description
    if (form.model !== detail.model) out.model = form.model
    if (form.prompt !== detail.prompt) out.prompt = form.prompt
    const next = tools()
    if (detail.format === 'json' && JSON.stringify(next) !== JSON.stringify(detail.tools)) out.tools = next
    return out
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!detail) return
    const delta = changes()
    if (!Object.keys(delta).length) {
      setSaid({ what: 'nothing' })
      return
    }
    setSaving(true)
    setError(null)
    try {
      const next = await client.edit(detail.path, detail.version, delta, project)
      setDetail(next)
      setEditing(false)
      setSaid({ what: 'saved' })
      onSaved()
    } catch (thrown) {
      setError(thrown ?? new Error('unknown'))
      const code = failure(thrown, words).code
      // Both leave the form holding a file that is no longer the one on disk: show the one on disk, and keep the message.
      if (code === 'conflict' || code === 'saved_differently') void read(true)
      // Something was saved, though not what was asked: the list is read again too.
      if (code === 'saved_differently') onSaved()
    } finally {
      setSaving(false)
    }
  }

  const addTag = async (event: FormEvent) => {
    event.preventDefault()
    const tag = tagText.trim()
    if (!tag || row.tags.includes(tag)) return
    await changeTags([...row.tags, tag])
    setTagText('')
  }

  const changeTags = async (next: string[]) => {
    setError(null)
    try {
      const all = await client.setTags(row.name, next)
      onTags(all[row.name] ?? [])
    } catch (thrown) {
      setError(thrown ?? new Error('unknown'))
    }
  }

  // The same word and tone as the list has for this agent: where the page is narrow the list is not beside the detail.
  const state = stateOf(row, words)

  return (
    <div className="ahk-card" data-testid="agent-detail">
      <div className="ahk-agenthead">
        <Avatar name={row.name} size="large" />
        <h2 ref={headingRef} tabIndex={-1} data-testid="agent-heading">
          {words.detail.heading}: <span className="ahk-mono">{row.name}</span>
        </h2>
        {canEdit ? (
          <Btn ref={editButton} onClick={() => setEditing(true)} data-testid="agent-edit">
            {words.detail.edit}
          </Btn>
        ) : null}
      </div>
      <div className="ahk-agentmeta" data-testid="agent-meta">
        <Badge variant={state.variant}>{state.label}</Badge>
        <span className="ahk-chip">{words.origin[row.origin] ?? row.origin}</span>
      </div>
      {row.path ? (
        <p className="ahk-note">
          {words.detail.pathLabel}: <span className="ahk-mono">{row.path}</span>
        </p>
      ) : null}
      <div ref={notices}>
        {error ? <Failure data-testid="agent-error">{failure(error, words).message}</Failure> : null}
        {said ? (
          <p className="ahk-notice" data-tone="ok" role="status" data-testid="agent-said">
            {words.detail[said.what]}
          </p>
        ) : null}
      </div>
      {!row.defined ? <Empty small>{words.detail.undefined}</Empty> : null}
      {row.defined && !detail && !error ? <Loading>{words.loading}</Loading> : null}
      {detail && !editing ? (
        <>
          {detail.readonly ? <p className="ahk-notice">{words.detail.readonly}</p> : null}
          {inFile && !detail.readonly ? (
            <p className="ahk-notice" data-testid="agent-in-file">
              {words.errors.edit_in_file}
            </p>
          ) : null}
          <dl className="ahk-facts">
            <dt className="ahk-note">{words.detail.description}</dt>
            <dd data-testid="agent-description">{detail.description || words.detail.none}</dd>
            <dt className="ahk-note">{words.detail.model}</dt>
            <dd>{detail.model ? <span className="ahk-chip ahk-mono">{detail.model}</span> : words.detail.none}</dd>
            <dt className="ahk-note">{words.detail.tools}</dt>
            <dd>{detail.tools.length ? detail.tools.map((t) => <span key={t} className="ahk-chip ahk-mono">{t}</span>) : words.detail.none}</dd>
            <dt className="ahk-note">{words.detail.mcp}</dt>
            <dd>{detail.mcp_servers.length ? detail.mcp_servers.join(', ') : words.detail.none}</dd>
            <dt className="ahk-note">{words.detail.skills}</dt>
            <dd>{detail.skills.length ? detail.skills.join(', ') : words.detail.none}</dd>
            <dt className="ahk-note ahk-wide">{words.detail.prompt}</dt>
            <dd className="ahk-wide">
              <pre className="ahk-pre">{detail.prompt || words.detail.none}</pre>
            </dd>
          </dl>
        </>
      ) : null}
      {detail && editing ? (
        <form onSubmit={save} data-testid="agent-form">
          <label className="ahk-field">
            {words.detail.description}
            <input ref={firstField} type="text" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} data-testid="agent-field-description" />
          </label>
          <label className="ahk-field">
            {words.detail.model}
            <input type="text" value={form.model} onChange={(event) => setForm({ ...form, model: event.target.value })} data-testid="agent-field-model" />
          </label>
          <label className="ahk-field">
            {words.detail.prompt}
            <textarea value={form.prompt} onChange={(event) => setForm({ ...form, prompt: event.target.value })} data-testid="agent-field-prompt" />
          </label>
          {detail.format === 'json' ? (
            <>
              <fieldset className="ahk-checks">
                <legend>{words.detail.tools}</legend>
                {KNOWN_TOOLS.map((tool) => (
                  <label key={tool}>
                    <input
                      type="checkbox"
                      checked={form.tools.includes(tool)}
                      onChange={(event) => setForm({ ...form, tools: event.target.checked ? [...form.tools, tool] : form.tools.filter((t) => t !== tool) })}
                      data-testid={`agent-tool-${tool}`}
                    />
                    <span className="ahk-mono">{tool}</span>
                  </label>
                ))}
              </fieldset>
              <label className="ahk-field">
                {words.detail.otherTool}
                <input type="text" value={form.extra} onChange={(event) => setForm({ ...form, extra: event.target.value })} data-testid="agent-field-extra" />
              </label>
            </>
          ) : (
            <p className="ahk-note">{words.detail.markdownTools}</p>
          )}
          <div className="ahk-foot">
            <Btn type="submit" primary busy={saving} data-testid="agent-save">
              {saving ? words.detail.saving : words.detail.save}
            </Btn>
            <Btn type="button" onClick={() => void read().then(() => setEditing(false))} data-testid="agent-cancel">
              {words.detail.cancel}
            </Btn>
          </div>
        </form>
      ) : null}
      <h3>{words.detail.tagsHeading}</h3>
      <p>
        {row.tags.map((tag) => (
          <span key={tag} className="ahk-chip">
            {tag}
            <button type="button" className="ahk-chipbtn" aria-label={words.detail.tagRemove(tag)} onClick={() => void changeTags(row.tags.filter((t) => t !== tag))} data-testid={`agent-tag-remove-${tag}`}>
              ×
            </button>
          </span>
        ))}
      </p>
      <form className="ahk-bar" onSubmit={addTag}>
        <input type="text" value={tagText} maxLength={32} placeholder={words.detail.tagPlaceholder} aria-label={words.detail.tagPlaceholder} onChange={(event) => setTagText(event.target.value)} data-testid="agent-tag-input" />
        <Btn type="submit" data-testid="agent-tag-add">
          {words.detail.tagAdd}
        </Btn>
      </form>
      <p className="ahk-note">{words.detail.tagsNote}</p>
    </div>
  )
}
