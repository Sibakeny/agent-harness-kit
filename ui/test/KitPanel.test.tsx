import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { client } from '../src/api'
import { KitPanel } from '../src/KitPanel'
import { STYLES } from '../src/styles'
import { TABLES } from '../src/words'
import { fakeBackend, kitFields, kitRows, planFor } from './sample'
import { setLocale } from './sdk-stub'

const KIT = '/apps/agent-harness-kit/api/kit'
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

describe('the bar of the kit', () => {
  const at = (id: string) => screen.getByTestId(id)
  const there = (id: string) => screen.queryByTestId(id) !== null
  const press = (id: string) => fireEvent.click(at(id))
  const button = () => at('kit-install') as HTMLButtonElement
  const inBar = (id: string) => at('kit-dock').contains(at(id))
  const after = (first: Element, second: Element) => !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)
  const NEXT = TABLES.ja.kit.afterInstall
  const failing = (body: string, status = 500) => () => Promise.reject(Object.assign(new Error('x'), { status, body }))
  /** A dashboard that makes no agent: every new one ends as failed. */
  const TAKEN = { '/api/agents/templates': failing('{"error":"A template named ...","code":"name_taken"}', 409) }

  async function open(over: Parameters<typeof fakeBackend>[0] = {}) {
    const fake = fakeBackend(over)
    render(<KitPanel client={client(fake.api)} onInstalled={() => undefined} />)
    await waitFor(() => at('kit-row-ahk-architect'))
    return fake
  }
  async function choose(...names: string[]) {
    for (const name of names) press(`kit-pick-${name}`)
    await waitFor(() => expect(button().disabled).toBe(false))
  }

  /** What was brought into sight, and to which edge. */
  let moved: [string, unknown][] = []
  beforeEach(() => {
    moved = []
    Element.prototype.scrollIntoView = function (this: Element, how) {
      moved.push([this.textContent ?? '', how])
    }
  })
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView
  })

  it('holds the button and the number of the chosen, which follows every choice', async () => {
    await open()
    expect(at('kit-dock').className).toBe('ahk-dock')
    expect(at('kit-panel').lastElementChild).toBe(at('kit-dock'))
    expect([inBar('kit-install'), inBar('kit-count')]).toEqual([true, true])
    const count = () => at('kit-count').textContent
    expect([count(), button().disabled, there('kit-see-files'), there('kit-will-skip')]).toEqual(['選択中: 0 件', true, false, false])
    press('kit-pick-ahk-architect')
    expect(count()).toBe('選択中: 1 件')
    press('kit-pick-ahk-quality')
    expect(count()).toBe('選択中: 2 件')
    press('kit-pick-ahk-architect')
    expect(count()).toBe('選択中: 1 件')
    press('kit-select-missing')
    expect(count()).toBe('選択中: 1 件')
    act(() => setLocale('en'))
    expect(count()).toBe('1 selected')
  })

  it('says that the files are being read, and is off until they are shown', async () => {
    const answers: (() => void)[] = []
    await open({ [`${KIT}/plan`]: () => new Promise((answer) => answers.push(() => answer({ files: planFor(['ahk-architect']) }))) })
    expect(at('kit-dock').textContent).not.toContain('読み込んでいます…')
    press('kit-pick-ahk-architect')
    expect(at('kit-dock').textContent).toContain('読み込んでいます…')
    expect([button().disabled, there('kit-plan-ahk-architect')]).toEqual([true, false])
    await act(async () => answers[0]())
    expect([button().disabled, there('kit-plan-ahk-architect')]).toEqual([false, true])
    expect(at('kit-dock').textContent).not.toContain('読み込んでいます…')
  })

  it('says how many of the chosen would be skipped, as the files do, and skips them', async () => {
    const { posts } = await open()
    await choose('ahk-architect', 'ahk-developer', 'ahk-quality')
    const skipped = () => ['ahk-architect', 'ahk-developer', 'ahk-quality'].filter((name) => at(`kit-plan-${name}`).textContent!.includes('飛ばします'))
    expect([at('kit-will-skip').textContent, inBar('kit-will-skip'), skipped()]).toEqual(['うち 2 件は飛ばします', true, ['ahk-developer', 'ahk-quality']])
    press('kit-overwrite-ahk-quality')
    expect([at('kit-will-skip').textContent, skipped()]).toEqual(['うち 1 件は飛ばします', ['ahk-developer']])
    press('kit-overwrite-ahk-developer')
    expect([there('kit-will-skip'), skipped()]).toEqual([false, []])
    press('kit-overwrite-ahk-developer')
    fireEvent.click(button())
    await waitFor(() => expect(at('kit-result').textContent).toContain('飛ばしたもの: ahk-developer'))
    // Nothing was asked to write the one that was not ticked.
    expect(posts[0]).toEqual({ path: PREPARE, body: { names: ['ahk-architect', 'ahk-developer', 'ahk-quality'], overwrite: ['ahk-quality'] } })
    expect(posts.filter((post) => JSON.stringify(post).includes('ahk-developer'))).toHaveLength(1)
  })

  it('does not say how many would be skipped while other files are shown than the chosen', async () => {
    let hold = false
    await open({ [`${KIT}/plan`]: (path) => (hold ? new Promise(() => undefined) : { files: planFor(new URLSearchParams(path.split('?')[1]).get('names')!.split(',')) }) })
    await choose('ahk-developer')
    expect(there('kit-will-skip')).toBe(true)
    hold = true
    press('kit-pick-ahk-quality')
    expect([there('kit-will-skip'), button().disabled, at('kit-count').textContent]).toEqual([false, true, '選択中: 2 件'])
  })

  it('leads to the files that would be written, from the keyboard too', async () => {
    await open()
    press('kit-pick-ahk-architect')
    const way = at('kit-see-files')
    expect([way.tagName, way.getAttribute('type'), way.textContent, inBar('kit-see-files')]).toEqual(['BUTTON', 'button', '書くファイルを見る', true])
    way.focus()
    fireEvent.click(way)
    expect([document.activeElement!.tagName, document.activeElement!.textContent, document.activeElement!.getAttribute('tabindex')]).toEqual(['H3', '書くファイル', '-1'])
    expect(moved).toEqual([['書くファイル', { block: 'start' }]])
  })

  it('has a box for messages that Tab passes by while it is empty, and that has a name once it is not', async () => {
    await open()
    const box = at('kit-messages')
    const says = () => [box.childNodes.length > 0, box.getAttribute('tabindex'), box.getAttribute('role'), box.getAttribute('aria-label')]
    expect(says()).toEqual([false, null, null, null])
    await choose('ahk-architect')
    fireEvent.click(button())
    await waitFor(() => at('kit-result'))
    expect(says()).toEqual([true, '0', 'group', '導入の知らせ'])
    expect(after(box, button())).toBe(true)
  })

  it('says there what was written and where to find it, which is said once at any time', async () => {
    await open()
    expect(screen.getAllByText(NEXT)).toHaveLength(1)
    expect(at('kit-dock').contains(screen.getByText(NEXT))).toBe(false)
    await choose('ahk-architect')
    fireEvent.click(button())
    await waitFor(() => at('kit-result'))
    expect([inBar('kit-result'), at('kit-result').getAttribute('role')]).toEqual([true, 'status'])
    expect(screen.getAllByText(NEXT)).toHaveLength(1)
    expect(at('kit-result').contains(screen.getByText(NEXT))).toBe(true)
  })

  it('leaves where to find them after the files when nothing was written', async () => {
    await open()
    await choose('ahk-developer')
    fireEvent.click(button())
    await waitFor(() => expect(at('kit-result').textContent).toContain('書いたもの: なし'))
    expect(screen.getAllByText(NEXT)).toHaveLength(1)
    expect(at('kit-dock').contains(screen.getByText(NEXT))).toBe(false)
  })

  it('says there what could not be written, before what was', async () => {
    await open(TAKEN)
    await choose('ahk-architect', 'ahk-quality')
    press('kit-overwrite-ahk-quality')
    fireEvent.click(button())
    await waitFor(() => at('kit-failed'))
    expect([inBar('kit-failed'), at('kit-failed').getAttribute('role'), inBar('kit-result')]).toEqual([true, 'alert', true])
    expect(at('kit-messages').firstElementChild).toBe(at('kit-failed'))
    expect(after(at('kit-failed'), at('kit-result'))).toBe(true)
  })

  it('says there that the list could not be read again, with what was written', async () => {
    let refuse = false
    await open({ [KIT]: () => (refuse ? failing('{"error":"server_error"}')() : { agents: kitRows }) })
    await choose('ahk-architect')
    refuse = true
    fireEvent.click(button())
    await waitFor(() => at('kit-error'))
    expect([inBar('kit-error'), inBar('kit-result'), at('kit-messages').firstElementChild]).toEqual([true, true, at('kit-error')])
    expect(screen.getAllByTestId('kit-error')).toHaveLength(1)
  })

  it('is not there while the list is read or could not be read, and the failure is first in the card', async () => {
    const { api } = fakeBackend({ [KIT]: failing('{"error":"server_error"}') })
    render(<KitPanel client={client(api)} onInstalled={() => undefined} />)
    expect([screen.getByText('読み込んでいます…').tagName, there('kit-dock')]).toEqual(['P', false])
    const failed = await screen.findByTestId('kit-error')
    expect(at('kit-panel').querySelector('.ahk-card')!.firstElementChild).toBe(failed)
    expect(there('kit-dock')).toBe(false)
  })

  it('says there that the files could not be read, moves nobody, and reads them again at the next choice', async () => {
    let refuse = true
    await open({ [`${KIT}/plan`]: () => (refuse ? failing('{"error":"server_error"}')() : { files: planFor(['ahk-architect']) }) })
    at('kit-pick-ahk-architect').focus()
    press('kit-pick-ahk-architect')
    await waitFor(() => at('kit-error'))
    expect([inBar('kit-error'), button().disabled, at('kit-count').textContent]).toEqual([true, true, '選択中: 1 件'])
    expect(at('kit-dock').textContent).not.toContain('読み込んでいます…')
    expect(document.activeElement).toBe(at('kit-pick-ahk-architect'))
    refuse = false
    press('kit-select-missing') // the same one is chosen, and read again
    expect(there('kit-error')).toBe(false)
    await waitFor(() => expect(button().disabled).toBe(false))
  })

  it('takes back what it said of the last install at the next choice, and not when Overwrite is ticked', async () => {
    let refuse = false
    await open({ ...TAKEN, [KIT]: () => (refuse ? failing('{"error":"server_error"}')() : { agents: kitRows }) })
    const said = () => ['kit-error', 'kit-failed', 'kit-result'].filter(there)
    const install = async () => {
      if (!(at('kit-pick-ahk-architect') as HTMLInputElement).checked) press('kit-pick-ahk-architect')
      await choose('ahk-quality')
      refuse = true
      fireEvent.click(button())
      await waitFor(() => expect(said()).toEqual(['kit-error', 'kit-failed', 'kit-result']))
      refuse = false
    }
    await install()
    press('kit-overwrite-ahk-quality')
    expect(said()).toHaveLength(3)
    press('kit-pick-ahk-architect')
    expect(said()).toEqual([])
    await install()
    press('kit-select-missing')
    expect(said()).toEqual([])
  })

  it('takes the focus to what came of the install, from its first line on, and also when nothing was let through', async () => {
    let refuse = false
    await open({ [PREPARE]: () => (refuse ? failing('{"error":"person_only"}', 403)() : { files: [], skipped: [{ name: 'ahk-developer', path: '/x/ahk-developer.json', reason: 'exists' }] }) })
    await choose('ahk-developer')
    at('kit-messages').scrollTop = 50
    button().focus()
    fireEvent.click(button())
    await waitFor(() => at('kit-result'))
    await waitFor(() => expect(document.activeElement).toBe(at('kit-messages')))
    expect(at('kit-messages').scrollTop).toBe(0)
    // Again, now from nowhere, as a browser has it once the button that was pressed is off.
    refuse = true
    await choose('ahk-developer')
    ;(document.activeElement as HTMLElement).blur()
    expect(document.activeElement).toBe(document.body)
    fireEvent.click(button())
    await waitFor(() => at('kit-error'))
    await waitFor(() => expect(document.activeElement).toBe(at('kit-messages')))
    expect((at('kit-pick-ahk-developer') as HTMLInputElement).checked).toBe(true)
  })

  it('leaves the focus with someone who went on elsewhere while it was writing', async () => {
    const answers: (() => void)[] = []
    await open({ [PREPARE]: () => new Promise((answer) => answers.push(() => answer({ files: [], skipped: [{ name: 'ahk-developer', path: '/x/ahk-developer.json', reason: 'exists' }] }))) })
    await choose('ahk-developer')
    button().focus()
    fireEvent.click(button())
    await waitFor(() => expect([button().textContent, button().getAttribute('aria-busy')]).toEqual(['書いています…', 'true']))
    at('kit-overwrite-ahk-quality').focus()
    await act(async () => answers[0]())
    await waitFor(() => at('kit-result'))
    await waitFor(() => expect(button().textContent).toBe('導入'))
    expect(document.activeElement).toBe(at('kit-overwrite-ahk-quality'))
  })

  it('moves no page for that focus where the bar stays in sight, and to the first line of it where it does not', async () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    for (const low of [false, true]) {
      const { api } = fakeBackend()
      const { unmount } = render(
        <>
          <style>{low ? `${STYLES} .ahk-dock { position: static; }` : STYLES}</style>
          <KitPanel client={client(api)} onInstalled={() => undefined} />
        </>,
      )
      await waitFor(() => at('kit-row-ahk-architect'))
      await choose('ahk-architect')
      focus.mockClear()
      moved = []
      fireEvent.click(button())
      await waitFor(() => expect(document.activeElement).toBe(at('kit-messages')))
      // Never by the focus itself, which would put the middle of a long message in sight.
      expect(focus.mock.calls, String(low)).toEqual([[{ preventScroll: true }]])
      expect(moved, String(low)).toEqual(low ? [[at('kit-messages').textContent, { block: 'start' }]] : [])
      unmount()
    }
  })

  it('has its messages on a surface of their own, scrolls them, and keeps the page free above them', () => {
    // One rule each: how much of it a browser makes is seen in a browser only.
    expect(STYLES).toMatch(/\.ahk-dock-messages \{ max-height: 40vh; overflow-y: auto;/)
    expect(STYLES).toMatch(/\.ahk-dock \.ahk-notice \{ margin: 0; background: var\(--ahk-inset\);/)
    expect(STYLES).toMatch(/@media \(min-height: 480px\) \{ \.ahk-page:has\(\.ahk-dock-messages:not\(:empty\):not\(\[hidden\] \*\)\) \{ scroll-padding-bottom: calc\(40vh \+ 96px\); \} \}/)
    expect(STYLES).toMatch(/@media \(max-height: 479px\) \{ \.ahk-dock-messages \{ max-height: none; overflow-y: visible; \} \}/)
    // Of the same weight as the rule that keeps the page free, so it has to come after it.
    expect(STYLES.indexOf('.ahk-page:has(.ahk-dock:not([hidden] *) :focus) { scroll-padding-bottom: 0; }')).toBeGreaterThan(STYLES.indexOf('calc(40vh + 96px)'))
  })

  it('and no sentence of the kit points above or below: the button has left the end of the list', async () => {
    const PLACE = /下に|上に|下の|上の|右に|左に|右の|左の|\b(above|below|left|right)\b/i
    for (const [language, table] of Object.entries(TABLES)) {
      const sentences = Object.entries(table.kit).map(([key, value]) => [key, typeof value === 'function' ? String((value as (given: never) => string)(2 as never)) : value])
      expect(sentences.length).toBeGreaterThan(30)
      expect(sentences.filter(([, text]) => PLACE.test(text)), language).toEqual([])
    }
    await open()
    const shown = within(at('kit-panel'))
    expect(shown.getByText('導入先は ~/.kiro/agents/ です。書くファイルと中身を先に見せます。押すまでは何も書きません。')).toBeTruthy()
    expect(shown.getByText('エージェントを選ぶと、書く内容が出ます。')).toBeTruthy()
  })
})
