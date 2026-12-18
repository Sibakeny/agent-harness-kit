import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { client } from '../src/api'
import { KitPanel } from '../src/KitPanel'
import { fakeBackend } from './sample'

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

  it('previews what would be written before anything is written, then sends the names and the overwrite list', async () => {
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
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toEqual({ path: '/apps/agent-harness-kit/api/kit/install', body: { names: ['ahk-architect', 'ahk-quality'], overwrite: ['ahk-quality'] } })
    await waitFor(() => expect(screen.getByTestId('kit-result').textContent).toContain('ahk-architect'))
    expect(onInstalled).toHaveBeenCalled()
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
    const { api } = fakeBackend({ '/apps/agent-harness-kit/api/kit/install': () => Promise.reject(Object.assign(new Error('x'), { status: 403, body: '{"error":"person_only"}' })) })
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-architect'))
    fireEvent.click(screen.getByTestId('kit-pick-ahk-architect'))
    await waitFor(() => expect((screen.getByTestId('kit-install') as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByTestId('kit-install'))
    await waitFor(() => expect(screen.getByTestId('kit-error').textContent).toContain('本人だけ'))
  })
})
