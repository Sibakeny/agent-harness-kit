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
    expect(screen.getByTestId('kit-crew-note').textContent).toContain('ahk-crew')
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

  it('says how to start talking to the coordinator, and marks the row whose tools name Kiro Crew’s own servers', async () => {
    const rows = [
      { name: 'ahk-architect', description: 'Solutions architect', state: 'missing', path: '/x/ahk-architect.json', tools: ['fs_read'] },
      { name: 'ahk-crew', description: 'Coordinator', state: 'missing', path: '/x/ahk-crew.json', tools: ['fs_read', '@kirocrew-core', '@kirocrew-cron'] },
    ]
    const { api } = fakeBackend({ '/apps/agent-harness-kit/api/kit': () => ({ agents: rows }) })
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-crew'))
    expect(screen.getByTestId('kit-crew-note').textContent).toBe('ahk-crew が話し相手です。ほかの 10 役と Kiro Crew 自身のエージェントに、名前を指して仕事を渡します。')
    expect(screen.getByTestId('kit-crew-row-note-ahk-crew').textContent).toContain('変更とは数えません')
    expect(screen.queryByTestId('kit-crew-row-note-ahk-architect')).toBeNull()
    expect(screen.getByText(/新しいチャットでエージェントに ahk-crew を選んでください/)).toBeTruthy()
  })

  it('says so when the dashboard cannot declare Kiro Crew’s own server, without advising a second install', async () => {
    const refusal = { status: 409, body: '{"error":"Could not add kirocrew-core: Kiro Crew cannot find how to start it on this install, so the tool would never load. The Logs panel in a chat shows why.","code":"control_plane_not_declarable","server":"kirocrew-core"}' }
    const rows = [{ name: 'ahk-crew', description: 'Coordinator', state: 'missing', path: '/x/ahk-crew.json', tools: ['fs_read', '@kirocrew-core', '@kirocrew-cron'] }]
    const { api } = fakeBackend({
      '/apps/agent-harness-kit/api/kit': () => ({ agents: rows }),
      [PREPARE]: () => ({ files: [{ name: 'ahk-crew', path: '/x/ahk-crew.json', exists: false, fields: kitFields('ahk-crew') }], skipped: [] }),
      '/api/agents/detail/ahk-crew': () => Promise.reject(Object.assign(new Error('x'), refusal)),
    })
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-crew'))
    fireEvent.click(screen.getByTestId('kit-pick-ahk-crew'))
    await waitFor(() => expect((screen.getByTestId('kit-install') as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByTestId('kit-install'))
    await waitFor(() => expect(screen.getByTestId('kit-failed').textContent).toContain('ahk-crew'))
    const said = screen.getByTestId('kit-failed').textContent ?? ''
    expect(said).toContain('起動の仕方を見つけられず')
    expect(said).toContain('もう一度導入しても同じ結果になります')
    expect(said).not.toContain('Could not add')
    expect(said).not.toContain('もう一度導入すると中身が入ります')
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

  it('fills in an agent an earlier install left unfinished, with no overwrite box and no second making', async () => {
    const unfinished = [{ name: 'ahk-architect', description: 'Solutions architect', state: 'unfinished', path: '/x/ahk-architect.json', tools: ['fs_read'] }]
    const { api, posts } = fakeBackend({
      '/apps/agent-harness-kit/api/kit': () => ({ agents: unfinished }),
      [PREPARE]: () => ({ files: [{ name: 'ahk-architect', path: '/x/ahk-architect.json', exists: true, fields: kitFields('ahk-architect') }], skipped: [] }),
    })
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-architect'))
    expect(screen.getByTestId('kit-state-ahk-architect').textContent).toBe('作りかけ（中身が空）')
    expect(screen.queryByTestId('kit-overwrite-ahk-architect')).toBeNull()
    fireEvent.click(screen.getByTestId('kit-select-missing'))
    await waitFor(() => expect((screen.getByTestId('kit-install') as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByTestId('kit-install'))
    await waitFor(() => screen.getByTestId('kit-result'))
    expect(posts.map((p) => p.path)).toEqual([PREPARE, '/api/agents/detail/ahk-architect'])
  })

  it('says of an unfinished agent that it will be filled in, not that a new file is written', async () => {
    const { api } = fakeBackend({
      '/apps/agent-harness-kit/api/kit/plan': () => ({
        files: [
          { name: 'ahk-architect', path: '/x/ahk-architect.json', content: '{}', exists: false, unfinished: true },
          { name: 'ahk-developer', path: '/x/ahk-developer.json', content: '{}', exists: false, unfinished: false },
        ],
      }),
    })
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-architect'))
    fireEvent.click(screen.getByTestId('kit-pick-ahk-architect'))
    fireEvent.click(screen.getByTestId('kit-pick-ahk-developer'))
    await waitFor(() => screen.getByTestId('kit-plan-ahk-developer'))
    expect(screen.getByTestId('kit-plan-ahk-architect').textContent).toContain('作りかけ（中身が空）です。中身を入れます')
    expect(screen.getByTestId('kit-plan-ahk-developer').textContent).toContain('新しく書きます')
  })

  it('reports an agent the backend would not hand to the dashboard, and asks the dashboard nothing about it', async () => {
    const { api, posts } = fakeBackend({
      [PREPARE]: () => ({ files: [], skipped: [], refused: [{ name: 'ahk-architect', path: '/x/ahk-architect.json', reason: 'ambiguous_template_name' }] }),
    })
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-architect'))
    fireEvent.click(screen.getByTestId('kit-pick-ahk-architect'))
    await waitFor(() => expect((screen.getByTestId('kit-install') as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByTestId('kit-install'))
    await waitFor(() => screen.getByTestId('kit-failed'))
    expect(screen.getByTestId('kit-failed').textContent).toContain('ahk-architect')
    expect(screen.getByTestId('kit-failed').textContent).toContain('同じ名前の定義が 2 つ以上ある')
    expect(posts.map((p) => p.path)).toEqual([PREPARE])
  })

  it('says why agents show as changed after an update, once over the list, and only while one does', async () => {
    const row = (name: string, state: string) => ({ name, description: 'x', state, path: `/x/${name}.json`, tools: ['fs_read'] })
    for (const [states, said] of [[['changed', 'changed', 'installed'], 1], [['installed', 'missing', 'unfinished'], 0]] as const) {
      const { api } = fakeBackend({ '/apps/agent-harness-kit/api/kit': () => ({ agents: states.map((state, index) => row(`ahk-${index}`, state)) }) })
      const { unmount } = render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
      await waitFor(() => screen.getByTestId('kit-row-ahk-0'))
      expect(screen.queryAllByTestId('kit-changed-why')).toHaveLength(said)
      if (said) expect(screen.getByTestId('kit-changed-why').textContent).toContain('アプリの更新でキットが新しくなったか')
      unmount()
    }
  })

  it('names the other file when two files answer to one name, and does not say to install again as it is', async () => {
    // The kit's file is there and changed; a second file declares the same name. Installing again would be refused again.
    const changed = [{ name: 'ahk-architect', description: 'Solutions architect', state: 'changed', path: '/x/ahk-architect.json', tools: ['fs_read'] }]
    const { api } = fakeBackend({
      '/apps/agent-harness-kit/api/kit': () => ({ agents: changed }),
      [PREPARE]: () => ({ files: [], skipped: [], refused: [{ name: 'ahk-architect', path: '/x/ahk-architect.json', reason: 'ambiguous_template_name', other: '.copy of architect.json' }] }),
    })
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-architect'))
    fireEvent.click(screen.getByTestId('kit-pick-ahk-architect'))
    fireEvent.click(screen.getByTestId('kit-overwrite-ahk-architect'))
    await waitFor(() => expect((screen.getByTestId('kit-install') as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByTestId('kit-install'))
    await waitFor(() => screen.getByTestId('kit-failed'))
    const said = screen.getByTestId('kit-failed').textContent ?? ''
    expect(said).toContain('同じ名前に答えるファイルがもう 1 つあります（.copy of architect.json）')
    expect(said).toContain('1 つにしてから')
    expect(said).not.toContain('上書きする')
    expect(said).not.toContain('作りかけ')
  })

  it('says what to do next for the state each failed agent is left in, and nothing about the other states', async () => {
    // The dashboard made the agent and then failed to fill it in: the list, read again, shows it unfinished.
    let made = false
    const row = (state: string) => [{ name: 'ahk-architect', description: 'Solutions architect', state, path: '/x/ahk-architect.json', tools: ['fs_read'] }]
    const { api } = fakeBackend({
      '/apps/agent-harness-kit/api/kit': () => ({ agents: row(made ? 'unfinished' : 'missing') }),
      '/api/agents/templates': () => {
        made = true
        return { ok: true }
      },
      '/api/agents/detail/ahk-architect': () => Promise.reject(Object.assign(new Error('x'), { status: 500, body: '{"error":"could not write","code":"template_write_failed"}' })),
    })
    await installArchitect(api)
    await waitFor(() => screen.getByTestId('kit-failed'))
    await waitFor(() => expect(screen.getByTestId('kit-state-ahk-architect').textContent).toBe('作りかけ（中身が空）'))
    const said = screen.getByTestId('kit-failed').textContent ?? ''
    expect(said).toContain('選んでもう一度導入すると中身が入ります')
    expect(said).not.toContain('上書きする')
    // The row says it too, for when the notice is gone, and the button says what it selects.
    expect(screen.getByTestId('kit-hint-ahk-architect').textContent).toBe('選んで導入すると、中身が入ります')
    expect(screen.getByTestId('kit-select-missing').textContent).toBe('未導入と作りかけを全部選ぶ')
  })

  it('reads each file again after the dashboard saved, and counts as written only one that holds the kit', async () => {
    // The dashboard finds a file by name. Here it answers "saved", and the kit's own file still holds something else:
    // it wrote into another file of that name.
    const DETAIL = '/apps/agent-harness-kit/api/agents/detail'
    const changed = [{ name: 'ahk-architect', description: 'Solutions architect', state: 'changed', path: '/x/ahk-architect.json', tools: ['fs_read'] }]
    const { api, gets } = fakeBackend({
      '/apps/agent-harness-kit/api/kit': () => ({ agents: changed }),
      [DETAIL]: () => ({ name: 'ahk-architect', description: 'mine', prompt: 'mine', tools: ['fs_read'], version: 'v1' }),
    })
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-architect'))
    fireEvent.click(screen.getByTestId('kit-pick-ahk-architect'))
    fireEvent.click(screen.getByTestId('kit-overwrite-ahk-architect'))
    await waitFor(() => expect((screen.getByTestId('kit-install') as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByTestId('kit-install'))
    await waitFor(() => screen.getByTestId('kit-failed'))
    expect(gets.some((path) => path === `${DETAIL}?path=%2Fx%2Fahk-architect.json`)).toBe(true)
    const said = screen.getByTestId('kit-failed').textContent ?? ''
    expect(said).toContain('ahk-architect')
    expect(said).toContain('このファイルはキットの中身になっていません')
    expect(said).toContain('~/.kiro/agents/ を確かめてください')
    // Installing again as it is would end the same way, so that is not what is said.
    expect(said).not.toContain('上書きする')
    expect(said).not.toContain('作りかけ')
    expect(screen.queryByTestId('kit-result')).toBeNull()
  })

  it('does not count an agent as written when its file could not be read again', async () => {
    const { api } = fakeBackend({
      '/apps/agent-harness-kit/api/agents/detail': () => Promise.reject(Object.assign(new Error('x'), { status: 404, body: '{"error":"not_found","message":"no such definition"}' })),
    })
    await installArchitect(api)
    await waitFor(() => screen.getByTestId('kit-failed'))
    expect(screen.getByTestId('kit-failed').textContent).toContain('ahk-architect')
    expect(screen.queryByTestId('kit-result')).toBeNull()
  })

  it('gives no next step of its own when the agent is still not there: the reason says it', async () => {
    const { api } = fakeBackend({ '/api/agents/templates': () => Promise.reject(Object.assign(new Error('x'), { status: 409, body: '{"error":"A template named ...","code":"name_taken"}' })) })
    await installArchitect(api)
    await waitFor(() => screen.getByTestId('kit-failed'))
    const said = screen.getByTestId('kit-failed').textContent ?? ''
    expect(said).not.toContain('作りかけ')
    expect(said).not.toContain('上書きする')
    expect(screen.queryByTestId('kit-hint-ahk-architect')).toBeNull()
    expect(screen.getByTestId('kit-select-missing').textContent).toBe('未導入のものを全部選ぶ')
  })

  it('keeps the install button off while the files shown are not the files chosen', async () => {
    const waiting: (() => void)[] = []
    const { api } = fakeBackend({
      '/apps/agent-harness-kit/api/kit/plan': (path) =>
        new Promise((answer) => {
          const names = (new URLSearchParams(path.split('?')[1]).get('names') ?? '').split(',')
          waiting.push(() => answer({ files: names.map((name) => ({ name, path: `/x/${name}.json`, content: '{}', exists: false })) }))
        }),
    })
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    await waitFor(() => screen.getByTestId('kit-row-ahk-architect'))
    const button = () => screen.getByTestId('kit-install') as HTMLButtonElement
    const answerAll = () => {
      while (waiting.length) waiting.shift()!()
    }
    fireEvent.click(screen.getByTestId('kit-pick-ahk-architect'))
    fireEvent.click(screen.getByTestId('kit-pick-ahk-developer'))
    await waitFor(() => expect(waiting.length).toBe(2))
    answerAll()
    await waitFor(() => expect(button().disabled).toBe(false))
    // One is taken off and another put on: as many as before, and not the ones shown.
    fireEvent.click(screen.getByTestId('kit-pick-ahk-architect'))
    fireEvent.click(screen.getByTestId('kit-pick-ahk-quality'))
    await waitFor(() => expect(waiting.length).toBe(2))
    expect(screen.queryByTestId('kit-plan-ahk-architect')).toBeTruthy()
    expect(button().disabled).toBe(true)
    answerAll()
    await waitFor(() => expect(button().disabled).toBe(false))
    expect(screen.queryByTestId('kit-plan-ahk-quality')).toBeTruthy()
    expect(screen.queryByTestId('kit-plan-ahk-architect')).toBeNull()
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

  it('says so when Kiro Crew keeps its agents in another folder, and asks the dashboard nothing', async () => {
    const { api, posts } = fakeBackend({
      [PREPARE]: () => Promise.reject(Object.assign(new Error('x'), { status: 409, body: '{"error":"kiro_home_moved","message":"Kiro Crew keeps its agents in another folder here"}' })),
    })
    await installArchitect(api)
    await waitFor(() => expect(screen.getByTestId('kit-error').textContent).toContain('別のフォルダに置いています（KIRO_HOME）'))
    expect(screen.getByTestId('kit-error').textContent).toContain('何も書いていません')
    expect(posts.map((post) => post.path)).toEqual([PREPARE])
  })
})
