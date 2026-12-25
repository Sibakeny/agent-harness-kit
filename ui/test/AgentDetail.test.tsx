import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AgentDetail } from '../src/AgentDetail'
import { client } from '../src/api'
import { STYLES } from '../src/styles'
import { fakeBackend, helperDetail, rows } from './sample'

const helper = rows.find((row) => row.name === 'my-helper')!

describe('AgentDetail', () => {
  it('shows the capabilities read from the definition', async () => {
    const { api } = fakeBackend()
    render(<AgentDetail client={client(api)} row={helper} project="" onSaved={() => undefined} onTags={() => undefined} />)
    await waitFor(() => expect(screen.getByTestId('agent-description').textContent).toBe('A helper the person wrote themselves.'))
    expect(screen.getByText('github')).toBeTruthy()
    expect(screen.getByText('my-skills/tidy')).toBeTruthy()
    expect(screen.getByText('You help with small chores around the house of code.')).toBeTruthy()
  })

  it('has an agent of the machine checked by the backend and saved by the dashboard', async () => {
    const { api, posts } = fakeBackend()
    const onSaved = vi.fn()
    render(<AgentDetail client={client(api)} row={helper} project="" onSaved={onSaved} onTags={() => undefined} />)
    await waitFor(() => screen.getByTestId('agent-edit'))
    fireEvent.click(screen.getByTestId('agent-edit'))
    fireEvent.change(screen.getByTestId('agent-field-description'), { target: { value: 'Now tidier.' } })
    fireEvent.submit(screen.getByTestId('agent-form'))
    await waitFor(() => expect(screen.getByTestId('agent-said').textContent).toContain('保存しました'))
    expect(posts).toEqual([
      { path: '/apps/agent-harness-kit/api/agents/edit', body: { path: helper.path, version: 'v1', changes: { description: 'Now tidier.' } } },
      { path: '/api/agents/detail/my-helper', body: { description: 'Now tidier.' } },
    ])
    expect(onSaved).toHaveBeenCalled()
  })

  it('says so when the dashboard saved, and this file does not hold what was asked', async () => {
    // The dashboard finds a file by name. This one answers that it saved and leaves the file the backend checked as it was.
    const { api } = fakeBackend({ '/api/agents/detail/my-helper': () => ({ ok: true }) })
    const onSaved = vi.fn()
    render(<AgentDetail client={client(api)} row={helper} project="" onSaved={onSaved} onTags={() => undefined} />)
    await waitFor(() => screen.getByTestId('agent-edit'))
    fireEvent.click(screen.getByTestId('agent-edit'))
    fireEvent.change(screen.getByTestId('agent-field-description'), { target: { value: 'Now tidier.' } })
    fireEvent.submit(screen.getByTestId('agent-form'))
    await waitFor(() => expect(screen.getByTestId('agent-error').textContent).toContain('頼んだとおりの中身になっていません'))
    expect(screen.queryByTestId('agent-said')).toBeNull()
    // The form goes back to what the file holds, so a second save does not start from a file that is not there;
    // the message stays, and the list is read again because something may have been saved.
    await waitFor(() => expect((screen.getByTestId('agent-field-description') as HTMLInputElement).value).toBe('A helper the person wrote themselves.'))
    expect(screen.getByTestId('agent-error').textContent).toContain('いまの中身を読み直して出しました')
    expect(onSaved).toHaveBeenCalled()
  })

  it('starts every field of the form at the same left edge', async () => {
    const { api } = fakeBackend()
    render(
      <div className="ahk-page">
        <style>{STYLES}</style>
        <AgentDetail client={client(api)} row={helper} project="" onSaved={() => undefined} onTags={() => undefined} />
      </div>,
    )
    await waitFor(() => screen.getByTestId('agent-edit'))
    fireEvent.click(screen.getByTestId('agent-edit'))
    for (const name of ['description', 'model', 'prompt', 'extra']) {
      expect(getComputedStyle(screen.getByTestId(`agent-field-${name}`)).marginLeft || '0px', name).toMatch(/^0(px)?$/)
    }
  })

  it('leaves an agent of a project to the backend alone', async () => {
    const { api, posts } = fakeBackend()
    render(<AgentDetail client={client(api)} row={helper} project="/tmp/project-a" onSaved={() => undefined} onTags={() => undefined} />)
    await waitFor(() => screen.getByTestId('agent-edit'))
    fireEvent.click(screen.getByTestId('agent-edit'))
    fireEvent.change(screen.getByTestId('agent-field-description'), { target: { value: 'Now tidier.' } })
    fireEvent.submit(screen.getByTestId('agent-form'))
    await waitFor(() => expect(screen.getByTestId('agent-said').textContent).toContain('保存しました'))
    expect(posts.map((p) => p.path)).toEqual(['/apps/agent-harness-kit/api/agents/edit'])
    expect(screen.getByTestId('agent-description').textContent).toBe('Now tidier.')
  })

  it('says nothing was saved when the dashboard refuses', async () => {
    const { api } = fakeBackend({ '/api/agents/detail/my-helper': () => Promise.reject(Object.assign(new Error('x'), { status: 409, body: '{"error":"Template is read-only (package)","code":"template_read_only"}' })) })
    render(<AgentDetail client={client(api)} row={helper} project="" onSaved={() => undefined} onTags={() => undefined} />)
    await waitFor(() => screen.getByTestId('agent-edit'))
    fireEvent.click(screen.getByTestId('agent-edit'))
    fireEvent.change(screen.getByTestId('agent-field-model'), { target: { value: 'auto' } })
    fireEvent.submit(screen.getByTestId('agent-form'))
    await waitFor(() => expect(screen.getByTestId('agent-error').textContent).toContain('書き換えられません'))
    expect(screen.queryByTestId('agent-said')).toBeNull()
  })

  it('offers no edit for a Markdown definition of the machine, and does for one of a project', async () => {
    const notes = rows.find((row) => row.name === 'notes')!
    const answer = (origin: string) => fakeBackend({ '/apps/agent-harness-kit/api/agents/detail': () => ({ ...helperDetail, name: 'notes', format: 'markdown', origin }) }).api
    const { unmount } = render(<AgentDetail client={client(answer('machine'))} row={notes} project="" onSaved={() => undefined} onTags={() => undefined} />)
    await waitFor(() => expect(screen.getByTestId('agent-in-file').textContent).toContain('直接編集'))
    expect(screen.queryByTestId('agent-edit')).toBeNull()
    unmount()
    render(<AgentDetail client={client(answer('project'))} row={notes} project="/tmp/project-a" onSaved={() => undefined} onTags={() => undefined} />)
    await waitFor(() => screen.getByTestId('agent-edit'))
    expect(screen.queryByTestId('agent-in-file')).toBeNull()
  })

  it('tells the person to look again when the file changed underneath (409)', async () => {
    const { api } = fakeBackend({ '/apps/agent-harness-kit/api/agents/edit': () => Promise.reject(Object.assign(new Error('x'), { status: 409, body: '{"error":"conflict"}' })) })
    render(<AgentDetail client={client(api)} row={helper} project="" onSaved={() => undefined} onTags={() => undefined} />)
    await waitFor(() => screen.getByTestId('agent-edit'))
    fireEvent.click(screen.getByTestId('agent-edit'))
    fireEvent.change(screen.getByTestId('agent-field-model'), { target: { value: 'auto' } })
    fireEvent.submit(screen.getByTestId('agent-form'))
    await waitFor(() => expect(screen.getByTestId('agent-error').textContent).toContain('読み直した'))
  })

  it('saves nothing when nothing changed', async () => {
    const { api, posts } = fakeBackend()
    render(<AgentDetail client={client(api)} row={helper} project="" onSaved={() => undefined} onTags={() => undefined} />)
    await waitFor(() => screen.getByTestId('agent-edit'))
    fireEvent.click(screen.getByTestId('agent-edit'))
    fireEvent.submit(screen.getByTestId('agent-form'))
    await waitFor(() => expect(screen.getByTestId('agent-said').textContent).toBe('変えた項目がありません。'))
    expect(posts).toHaveLength(0)
  })

  it('adds and removes a tag through the app, never the definition', async () => {
    const { api, posts } = fakeBackend()
    const onTags = vi.fn()
    render(<AgentDetail client={client(api)} row={helper} project="" onSaved={() => undefined} onTags={onTags} />)
    await waitFor(() => screen.getByTestId('agent-edit'))
    fireEvent.change(screen.getByTestId('agent-tag-input'), { target: { value: 'home' } })
    fireEvent.click(screen.getByTestId('agent-tag-add'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toEqual({ path: '/apps/agent-harness-kit/api/tags', body: { name: 'my-helper', tags: ['chores', 'home'] } })
    expect(onTags).toHaveBeenCalledWith(['chores', 'home'])
    fireEvent.click(screen.getByTestId('agent-tag-remove-chores'))
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1].body).toEqual({ name: 'my-helper', tags: [] })
  })

  it('shows the built-in agent as read only, with no edit button', async () => {
    const builtin = rows.find((row) => row.name === 'kirocrew')!
    const { api } = fakeBackend({ '/apps/agent-harness-kit/api/agents/detail': () => ({ name: 'kirocrew', origin: 'builtin', path: builtin.path, format: 'json', description: 'd', model: 'fable', prompt: '', tools: [], mcp_servers: [], skills: [], resources: [], readonly: true, version: 'v' }) })
    render(<AgentDetail client={client(api)} row={builtin} project="" onSaved={() => undefined} onTags={() => undefined} />)
    await waitFor(() => expect(screen.getByText(/読むだけ/)).toBeTruthy())
    expect(screen.queryByTestId('agent-edit')).toBeNull()
  })
})
