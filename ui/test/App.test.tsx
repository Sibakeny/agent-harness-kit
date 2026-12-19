import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from '../src/App'
import { fakeBackend, setApi } from './sample-app'
import { setAppInfo, setLocale } from './sdk-stub'

describe('App', () => {
  it('has four tabs that the arrow keys move between', async () => {
    const { api } = fakeBackend()
    setApi(api)
    render(<App />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['いま', 'エージェント', '費用', 'キット'])
    expect(screen.getByTestId('tab-live').getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' })
    expect(screen.getByTestId('tab-agents').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(screen.getByTestId('tab-agents'))
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowLeft' })
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowLeft' })
    expect(screen.getByTestId('tab-kit').getAttribute('aria-selected')).toBe('true')
    await waitFor(() => screen.getByTestId('kit-panel'))
  })

  it('remembers the project and sends it to the backend', async () => {
    const { api, gets } = fakeBackend()
    setApi(api)
    render(<App />)
    fireEvent.click(screen.getByTestId('project-pick'))
    fireEvent.click(screen.getByText('pick /work/picked'))
    await waitFor(() => expect(screen.getByTestId('project-path').textContent).toBe('/work/picked'))
    expect(window.localStorage.getItem('agent-harness-kit:project')).toBe('/work/picked')
    await waitFor(() => expect(gets.some((path) => path.includes('/agents?project=%2Fwork%2Fpicked'))).toBe(true))
    fireEvent.click(screen.getByTestId('project-clear'))
    await waitFor(() => expect(screen.getByTestId('project-path').textContent).toContain('選んでいません'))
  })

  it('saves the dormant threshold and reads the list again', async () => {
    const { api, posts, gets } = fakeBackend()
    setApi(api)
    render(<App />)
    await waitFor(() => expect((screen.getByTestId('settings-days') as HTMLInputElement).value).toBe('30'))
    const before = gets.filter((path) => path.endsWith('/agents')).length
    fireEvent.change(screen.getByTestId('settings-days'), { target: { value: '60' } })
    fireEvent.submit(screen.getByTestId('settings-form'))
    await waitFor(() => expect(posts).toContainEqual({ path: '/apps/agent-harness-kit/api/settings', body: { dormant_days: 60 } }))
    await waitFor(() => expect(gets.filter((path) => path.endsWith('/agents')).length).toBeGreaterThan(before))
  })

  it('opens an agent from the list into the detail pane', async () => {
    const { api } = fakeBackend()
    setApi(api)
    render(<App />)
    fireEvent.click(screen.getByTestId('tab-agents'))
    await waitFor(() => screen.getByTestId('agent-open-my-helper'))
    fireEvent.click(screen.getByTestId('agent-open-my-helper'))
    await waitFor(() => expect(screen.getByTestId('agent-description').textContent).toBe('A helper the person wrote themselves.'))
  })

  it('shows the tabs in English when the dashboard is in English and in Japanese when it is in Japanese', async () => {
    const tabs = () => screen.getAllByRole('tab').map((tab) => tab.textContent)
    setLocale('en')
    const { api } = fakeBackend()
    setApi(api)
    const english = render(<App />)
    expect(tabs()).toEqual(['Now', 'Agents', 'Spend', 'Kit'])
    expect(screen.getByRole('tablist').getAttribute('aria-label')).toBe('Views')
    expect(screen.getByTestId('project-path').textContent).toContain('No project chosen')
    await waitFor(() => screen.getByTestId('agent-table'))
    english.unmount()
    setLocale('ja-JP')
    render(<App />)
    expect(tabs()).toEqual(['いま', 'エージェント', '費用', 'キット'])
    await waitFor(() => screen.getByTestId('agent-table'))
  })

  it('draws the whole page again in the new language when the language is switched', async () => {
    const { api } = fakeBackend()
    setApi(api)
    render(<App />)
    fireEvent.click(screen.getByTestId('tab-agents'))
    await waitFor(() => screen.getByTestId('agent-open-my-helper'))
    fireEvent.click(screen.getByTestId('agent-open-my-helper'))
    await waitFor(() => screen.getByTestId('agent-edit'))
    expect(screen.getByTestId('agent-state-my-helper').textContent).toBe('休眠')
    expect(screen.getByTestId('agent-edit').textContent).toBe('編集する')
    act(() => setLocale('en'))
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Now', 'Agents', 'Spend', 'Kit'])
    expect(screen.getByTestId('agent-state-my-helper').textContent).toBe('Dormant')
    expect(screen.getByTestId('agent-edit').textContent).toBe('Edit')
    expect(screen.getByTestId('settings-save').textContent).toBe('Save')
    expect(screen.getByTestId('ledger-note').textContent).toContain('every 10 minutes')
    fireEvent.click(screen.getByTestId('tab-kit'))
    await waitFor(() => expect(screen.getByTestId('kit-state-ahk-quality').textContent).toBe('Installed (contents changed)'))
    act(() => setLocale('ja'))
    expect(screen.getByTestId('kit-state-ahk-quality').textContent).toBe('導入済み（中身が変わっている）')
    expect(screen.getByTestId('ledger-note').textContent).toContain('10 分ごと')
  })
})

describe('sending a request', () => {
  const link = () => screen.getByTestId('request-link') as HTMLAnchorElement

  it('opens the form in the repository in a new window, with the version and nothing about the project', async () => {
    const { api } = fakeBackend()
    setApi(api)
    render(<App />)
    expect(screen.getByTestId('project-path').textContent).toContain('選んでいません') // there before a project is picked
    const address = new URL(link().href)
    expect(address.origin + address.pathname).toBe('https://github.com/Sibakeny/agent-harness-kit/issues/new')
    expect([...address.searchParams]).toEqual([
      ['template', 'request.yml'],
      ['version', '9.8.7'],
    ])
    expect(link().target).toBe('_blank')
    expect(link().rel).toBe('noopener noreferrer')
    // A screen reader hears that it opens elsewhere; a sighted person sees the label alone.
    expect(screen.getByRole('link', { name: /^GitHub で要望・不具合を送る\s*（別の画面で開きます）$/ })).toBe(link())
    // Picking a project and moving between the tabs changes nothing about the link: no project path, agent name or error text.
    fireEvent.click(screen.getByTestId('project-pick'))
    fireEvent.click(screen.getByText('pick /work/picked'))
    await waitFor(() => expect(screen.getByTestId('project-path').textContent).toBe('/work/picked'))
    for (const tab of ['agents', 'spend', 'kit', 'live']) {
      fireEvent.click(screen.getByTestId(`tab-${tab}`))
      expect(link().href).toBe(address.href)
    }
    await waitFor(() => screen.getByTestId('kit-panel'))
  })

  it('carries no version on a dashboard that does not say one, and speaks the dashboard\'s language', () => {
    setAppInfo(false)
    setLocale('en')
    const { api } = fakeBackend()
    setApi(api)
    render(<App />)
    expect([...new URL(link().href).searchParams]).toEqual([['template', 'request.yml']])
    expect(screen.getByRole('link', { name: /^Send a request or bug report on GitHub\s*\(opens in a new window\)$/ })).toBe(link())
  })
})
