import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { client } from '../src/api'
import { KitPanel } from '../src/KitPanel'
import { fakeBackend, kitFields } from './sample'

const PREPARE = '/apps/agent-harness-kit/api/kit/prepare'

async function installArchitect(api: ReturnType<typeof fakeBackend>['api']) {
  render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
  await waitFor(() => screen.getByTestId('kit-row-ahk-architect'))
  fireEvent.click(screen.getByTestId('kit-pick-ahk-architect'))
  await waitFor(() => expect((screen.getByTestId('kit-install') as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByTestId('kit-install'))
}

describe('KitPanel', () => {
  it('shows the three states and an overwrite box only where a file exists', async () => {
    const { api } = fakeBackend()
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-architect'))
    expect(screen.getByTestId('kit-state-ahk-architect').textContent).toBe('未導入')
    expect(screen.getByTestId('kit-state-ahk-developer').textContent).toBe('導入済み')
    expect(screen.getByTestId('kit-state-ahk-quality').textContent).toBe('導入済み（中身が変わっている）')
    expect(screen.queryByTestId('kit-overwrite-ahk-architect')).toBeNull()
    expect(screen.getByTestId('kit-overwrite-ahk-developer')).toBeTruthy()
    expect(screen.getByTestId('kit-overwrite-ahk-quality')).toBeTruthy()
  })

  it('previews what would be written before anything is written, then has the dashboard save each agent', async () => {
    const { api, posts, gets } = fakeBackend()
    const onInstalled = vi.fn()
    render(<KitPanel client={client(api)} onInstalled={onInstalled} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-architect'))
    expect((screen.getByTestId('kit-install') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('kit-pick-ahk-architect'))
    fireEvent.click(screen.getByTestId('kit-pick-ahk-quality'))
    await waitFor(() => screen.getByTestId('kit-plan-ahk-quality'))
    expect(screen.getByTestId('kit-plan-ahk-architect').textContent).toContain('新しく書きます')
    expect(screen.getByTestId('kit-plan-ahk-quality').textContent).toContain('飛ばします')
    expect(gets.some((path) => path.includes('/kit/plan?names=ahk-architect%2Cahk-quality'))).toBe(true)
    expect(posts).toHaveLength(0) // nothing written yet
    fireEvent.click(screen.getByTestId('kit-overwrite-ahk-quality'))
    await waitFor(() => expect(screen.getByTestId('kit-plan-ahk-quality').textContent).toContain('上書きする'))
    await waitFor(() => expect((screen.getByTestId('kit-install') as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByTestId('kit-install'))
    await waitFor(() => expect(screen.getByTestId('kit-result').textContent).toContain('ahk-architect'))
    // The app's own backend cannot write ~/.kiro/agents, so the dashboard makes the new one and changes both.
    expect(posts).toEqual([
      { path: PREPARE, body: { names: ['ahk-architect', 'ahk-quality'], overwrite: ['ahk-quality'] } },
      { path: '/api/agents/templates', body: { name: 'ahk-architect', description: 'About ahk-architect' } },
      { path: '/api/agents/detail/ahk-architect', body: kitFields('ahk-architect') },
      { path: '/api/agents/detail/ahk-quality', body: kitFields('ahk-quality') },
    ])
    expect(screen.queryByTestId('kit-failed')).toBeNull()
    expect(onInstalled).toHaveBeenCalled()
  })

  it('leaves a file that is there alone unless it is ticked', async () => {
    const { api, posts } = fakeBackend()
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-quality'))
    fireEvent.click(screen.getByTestId('kit-pick-ahk-quality'))
    await waitFor(() => expect((screen.getByTestId('kit-install') as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByTestId('kit-install'))
    await waitFor(() => expect(screen.getByTestId('kit-result').textContent).toContain('ahk-quality'))
    expect(posts.map((p) => p.path)).toEqual([PREPARE])
  })

  it('names the agents the dashboard did not save, and why', async () => {
    const { api } = fakeBackend({ '/api/agents/templates': () => Promise.reject(Object.assign(new Error('x'), { status: 409, body: '{"error":"A template named ...","code":"name_taken"}' })) })
    await installArchitect(api)
    await waitFor(() => expect(screen.getByTestId('kit-failed').textContent).toContain('ahk-architect'))
    expect(screen.getByTestId('kit-failed').textContent).toContain('同じ名前のエージェントがすでにあります')
    expect(screen.queryByTestId('kit-result')).toBeNull()
  })

  it('says to approve the permission when the dashboard has not let the app ask yet', async () => {
    const refused = () => Promise.reject(new Error('[app-sdk] App "agent-harness-kit" not permitted to access /api/agents/templates. Declared: []'))
    const { api } = fakeBackend({ '/api/agents/templates': refused })
    await installArchitect(api)
    await waitFor(() => expect(screen.getByTestId('kit-failed').textContent).toContain('許可がまだ承認されていません'))
  })

  it('selects every missing agent with one button', async () => {
    const { api } = fakeBackend()
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-select-missing'))
    fireEvent.click(screen.getByTestId('kit-select-missing'))
    await waitFor(() => expect((screen.getByTestId('kit-pick-ahk-architect') as HTMLInputElement).checked).toBe(true))
    expect((screen.getByTestId('kit-pick-ahk-developer') as HTMLInputElement).checked).toBe(false)
  })

  it('shows the backend refusal as a sentence', async () => {
    const { api } = fakeBackend({ [PREPARE]: () => Promise.reject(Object.assign(new Error('x'), { status: 403, body: '{"error":"person_only"}' })) })
    await installArchitect(api)
    await waitFor(() => expect(screen.getByTestId('kit-error').textContent).toContain('本人だけ'))
  })
})
