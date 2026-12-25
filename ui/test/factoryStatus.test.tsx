// Factory status: alive or not, the start command, what the resident process saw, its warnings.
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FactoryStatus } from '../src/factory/FactoryStatus'
import { FACTORY_TABLES, startCommand } from '../src/factory/words'
import type { FactoryStatus as Status, Settings } from '../src/factoryTypes'
import { TABLES } from '../src/words'
import { example, fakeFactory, later, refusal, running } from './factorySample'

async function show(over: Parameters<typeof fakeFactory>[0] = {}, lang: 'ja' | 'en' = 'ja') {
  const fake = fakeFactory(over)
  await act(async () => {
    render(<FactoryStatus client={fake.client} words={FACTORY_TABLES[lang]} base={TABLES[lang]} shown />)
  })
  return fake
}
const text = (id: string) => screen.getByTestId(id).textContent ?? ''

describe('FactoryStatus', () => {
  afterEach(() => vi.useRealTimers())

  it('says the process is running and what it saw, with the writes against the limit', async () => {
    await show()
    expect(text('factory-status-alive')).toBe('動いています')
    expect(screen.getByTestId('factory-status-alive').getAttribute('data-tone')).toBe('ok')
    expect(screen.queryByTestId('factory-status-dead')).toBeNull()
    expect(text('factory-status-command')).toBe(startCommand('example-org/example-app'))
    expect(screen.queryByTestId('factory-status-command-repo')).toBeNull()
    expect(text('factory-status-command-python')).toContain('Python 3.12 以上が要ります。')
    expect(text('factory-status-facts')).toContain('48213')
    expect(text('factory-status-facts')).toContain('0.3.0')
    expect(text('factory-status-tick')).not.toBe('まだ一度も')
    expect(text('factory-status-gateway')).toBe('届きます')
    expect(text('factory-status-facts')).toContain('auto')
    expect(text('factory-status-unattended')).toBe('できます')
    expect(text('factory-status-token')).toBe('専用トークン（AHK_FACTORY_GITHUB_TOKEN）')
    expect(text('factory-status-writes')).toBe('7 / 120')
    expect(text('factory-status-protected')).toBe('必須チェックと force push の禁止があります')
    expect(text('factory-status-inbox')).toBe('1 件')
    expect(text('factory-status-warnings')).toBe('警告はありません。')
  })

  it('makes "not running" and the start command plain when the process is down, and says the warnings in words', async () => {
    const status = example<Status>('status.json')
    Object.assign(status, { alive: false, pid: null, gateway_reachable: null, unattended_possible: false, token_source: 'gh', default_branch_protected: false, warnings: ['token_is_owner_login', 'default_branch_unprotected', 'timed_out_run_still_alive', 'solar_flare', 'timed_out_run_cannot_be_stopped'], inbox_pending: 0 } satisfies Partial<Status>)
    await show({ status: async () => status })
    expect(text('factory-status-alive')).toBe('動いていません')
    expect(screen.getByTestId('factory-status-alive').getAttribute('data-tone')).toBe('warn')
    expect(text('factory-status-dead')).toBe('常駐プロセスが動いていないので、依頼は進みません。下のコマンドで起動してください。')
    expect(screen.getByTestId('factory-status-dead').getAttribute('role')).toBe('alert')
    expect(text('factory-status-command')).toMatch(/^cd \S+\/backend && python3 -m factory\.resident --data \S+\/data --repo example-org\/example-app$/)
    expect((screen.getByTestId('factory-status-before') as HTMLDetailsElement).open).toBe(false) // it ran before: there to read, not in the way
    expect(text('factory-status-gateway')).toBe('不明')
    expect(text('factory-status-unattended')).toBe('できません（役の開始の許可が要ります。計画の承認とは別です）')
    expect(text('factory-status-token')).toBe('この機械の gh のログイン（持ち主の全権限）')
    expect(text('factory-status-protected')).toBe('ありません')
    expect(text('factory-status-inbox')).toBe('0 件')
    const warnings = [...screen.getByTestId('factory-status-warnings-past').querySelectorAll('li')].map((one) => one.textContent)
    // What asks for something now comes first, then a name the page does not know, then what is only to be known.
    expect(warnings[0]).toBe('時間切れにした実行を、工場は止められません。コマンド（cli）で役を始めている時は止める手段が無く、--start-with app でも Kiro Crew が断る事があります。ダッシュボードでその実行を止めてください。') // it asks the person to act
    expect(warnings[1]).toBe('時間切れにした実行がまだ動いています。工場は Kiro Crew に止めるよう頼んでいます。止まらない時は、ダッシュボードで止めてください。')
    expect(warnings[2]).toBe('solar_flare')
    expect(warnings[3]).toContain('gh のログイン')
    expect(warnings[4]).toContain('必須チェック')
    expect([...screen.getByTestId('factory-status-warnings-past').querySelectorAll('li')].map((one) => one.className)).toEqual(['ahk-warn', 'ahk-warn', 'ahk-warn', '', ''])
    // They are of its last round, and are said as that; of one that runs, they are how things are.
    expect(text('factory-status-warnings-then')).toBe('下は、最後の見回りの時の警告です。いまは違うかもしれません。')
    expect(screen.queryByTestId('factory-status-warnings')).toBeNull() // nothing here is of now
    cleanup()
    // The inbox is looked at by the backend itself, whether the factory runs or not.
    for (const over of [{ alive: true }, { warnings: ['inbox_unreadable'] satisfies Status['warnings'] }]) {
      await show({ status: async () => ({ ...status, ...over }) })
      expect(screen.queryByTestId('factory-status-warnings-then')).toBeNull()
      cleanup()
    }
  })

  it('calls only the old warnings of a stopped factory old: what the backend looked at just now stands before that, without it', async () => {
    const inbox = '読めない操作のファイルがあります。'
    const lists = () => ['factory-status-warnings', 'factory-status-warnings-then', 'factory-status-warnings-past'].map((id) => screen.queryByTestId(id))
    const stopped = (...warnings: Status['warnings']) => show({ status: async () => ({ ...running(false), warnings }) })
    // None, one of either kind, and both kinds together.
    await stopped()
    expect(lists().map((one) => !!one)).toEqual([true, false, false])
    cleanup()
    await stopped('inbox_unreadable')
    expect(lists().map((one) => !!one)).toEqual([true, false, false])
    expect(text('factory-status-warnings')).toContain(inbox)
    cleanup()
    await stopped('gateway_unreachable')
    expect(lists().map((one) => !!one)).toEqual([false, true, true])
    cleanup()
    await stopped('gateway_unreachable', 'inbox_unreadable')
    const [now, then, past] = lists()
    expect(now!.textContent).toContain(inbox)
    expect(past!.textContent).toBe('Kiro Crew に届きません。Kiro Crew を起動してください。')
    expect(now!.compareDocumentPosition(then!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(then!.nextElementSibling).toBe(past)
    cleanup()
    // Of a factory that runs, all of them are how things are.
    await show({ status: async () => ({ ...running(true), warnings: ['gateway_unreachable', 'inbox_unreadable'] }) })
    expect(lists().map((one) => !!one)).toEqual([true, false, false])
    expect(screen.getByTestId('factory-status-warnings').querySelectorAll('li')).toHaveLength(2)
  })

  /** What the backend answers for a data folder nothing ever ran in. */
  const never = { ...running(false), pid: null, version: '', last_tick: null, gateway_reachable: null, unattended_possible: null, approval_mode: '', token_source: 'none', github_writes_last_hour: 0, default_branch_protected: null, warnings: [], inbox_pending: 0 } satisfies Status

  it('tells a person who never started it what it is, what it needs and what to look out for, right under the command', async () => {
    await show({ status: async () => never })
    expect(text('factory-status-dead')).toBe('まだ一度も動かしていません。起動する前に「始める前に」を読んでください。')
    const before = screen.getByTestId('factory-status-before') as HTMLDetailsElement
    expect(before.open).toBe(true)
    expect(screen.getByTestId('factory-status-command').compareDocumentPosition(before) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    for (const said of ['別のプログラム', 'Kiro Crew 0.16.1 以上', 'git 2.32 以上', 'Claude Code', '「役ごとのモデル」', 'キット全部', 'gh 2.48 以上', 'PR で動くチェック', 'まだ使っていません', 'あなたの権限で', 'だれも見ないまま', '費用がかかります', '開始の許可を聞きます', '工場は止まりません']) expect(before.textContent, said).toContain(said)
    expect(before.querySelector('a')?.getAttribute('href')).toBe('https://github.com/Sibakeny/agent-harness-kit#run-the-factory')
    expect(text('factory-status-tick')).toBe('まだ一度も')
  })

  it('says right before the command, to a person who never started it, what to read first', async () => {
    for (const [lang, said] of [['ja', '初めて起動する時は、先に「始める前に」を読んでください。'], ['en', 'Before the first start, read "Before you start it".']] as const) {
      await show({ status: async () => never }, lang)
      expect(text('factory-status-read-first')).toBe(said)
      expect(screen.getByTestId('factory-status-command').previousElementSibling).toBe(screen.getByTestId('factory-status-read-first'))
      // The name it gives is the name of that part.
      expect(said).toContain(screen.getByTestId('factory-status-before').querySelector('summary')!.textContent!)
      cleanup()
    }
    for (const alive of [true, false]) {
      await show({ status: async () => running(alive) })
      expect(screen.queryByTestId('factory-status-read-first'), String(alive)).toBeNull()
      cleanup()
    }
  })

  it('has "not running" and the command at the top of one that does not run, and what it saw at the top of one that does', async () => {
    const PARTS = ['alive', 'dead', 'command', 'before', 'stop', 'facts', 'warnings'].map((part) => `factory-status-${part}`)
    const seen = () => [...screen.getByTestId('factory-status').querySelectorAll<HTMLElement>('[data-testid]')].map((one) => one.dataset.testid!).filter((id) => PARTS.includes(id)).map((id) => id.replace('factory-status-', ''))
    const heads = () => [...screen.getByTestId('factory-status').querySelectorAll('.ahk-f-group > h3')].map((one) => one.textContent)
    for (const status of [never, { ...running(false), warnings: [] }]) {
      await show({ status: async () => status })
      expect(seen()).toEqual(['alive', 'dead', 'command', 'before', 'stop', 'facts', 'warnings'])
      expect(heads()).toEqual(['起動コマンド', '止め方', '状態の一覧', '警告'])
      // What the person has to know of the command stands right under it, before anything else.
      const after = screen.getByTestId('factory-status-command').parentElement!
      expect(after.contains(screen.getByTestId('factory-status-command-python'))).toBe(true)
      expect(after.lastElementChild!.textContent).toContain('エージェントの子としては起動しないでください。')
      cleanup()
    }
    await show({ status: async () => ({ ...running(true), warnings: [] }) })
    expect(seen()).toEqual(['alive', 'facts', 'warnings', 'command', 'stop'])
    expect(heads()).toEqual(['状態の一覧', '警告', '起動コマンド', '止め方'])
  })

  it('never says of a factory that did not run that there is no warning or that GitHub is not touched', async () => {
    for (const lang of ['ja', 'en'] as const) {
      await show({ status: async () => never }, lang)
      expect(text('factory-status-warnings')).toBe(lang === 'ja' ? 'まだ分かりません。工場を動かすと、ここに出ます。' : 'Not known yet. They appear here once the factory runs.')
      expect(text('factory-status-token')).toContain(lang === 'ja' ? 'gh のログイン' : 'gh login')
      expect(text('factory-status')).not.toMatch(/警告はありません|触れません|No warnings|not touched/)
      cleanup()
    }
    // One that ran and stopped: what its last round saw, said as that. A trouble with the inbox is said of one that never ran too.
    await show({ status: async () => ({ ...running(false), warnings: [] }) })
    expect(text('factory-status-warnings')).toBe('最後の見回りでは、警告はありませんでした。いまの事は分かりません。')
    cleanup()
    await show({ status: async () => ({ ...never, warnings: ['inbox_unreadable'] }) })
    expect(text('factory-status-warnings')).toContain('読めない操作のファイルがあります。')
    expect(screen.queryByTestId('factory-status-warnings-then')).toBeNull() // no round of it was ever made
  })

  it('says that the app does not stop the factory and how to stop it, running or not, and the Kiro Crew it needs', async () => {
    for (const status of [running(true), running(false), never]) {
      await show({ status: async () => status })
      expect(text('factory-status-stop')).toContain('アプリを無効にしても、消しても、工場は止まりません。')
      expect(text('factory-status-stop')).toContain('Ctrl-C')
      expect(screen.getByTestId('factory-status-stop').querySelector('a')?.getAttribute('href')).toBe('https://github.com/Sibakeny/agent-harness-kit#stop-it')
      expect(text('factory-status-command-python')).toContain('Kiro Crew 0.16.1 以上も要ります。')
      cleanup()
    }
    await show()
    expect(screen.queryByTestId('factory-status-before')).toBeNull()
  })

  it('shows the writes alone when the settings cannot be read, and a token source it does not know as it is', async () => {
    const status = example<Status>('status.json')
    status.token_source = 'vault' as never
    await show({ status: async () => status, settings: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    expect(text('factory-status-writes')).toBe('7')
    expect(text('factory-status-command')).toMatch(/--repo owner\/name$/)
    expect(text('factory-status-command-repo')).toContain('owner/name')
    expect(text('factory-status-token')).toBe('vault')
  })

  it('shows the backend’s refusal in words', async () => {
    await show({ status: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    expect(text('factory-status-error')).toBe('バックエンドで問題が起きました。もう一度試してください。')
  })

  it('reads again every five seconds, and speaks English when given the English tables', async () => {
    vi.useFakeTimers()
    const { calls } = await show({}, 'en')
    expect(text('factory-status-alive')).toBe('Running')
    expect(text('factory-status-writes')).toBe('7 of 120')
    expect(calls.filter((call) => call.name === 'status')).toHaveLength(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(calls.filter((call) => call.name === 'status')).toHaveLength(2)
  })

  it('has words for every warning of the design, and names no check that may not exist', async () => {
    const status = example<Status>('status.json')
    status.warnings = ['default_branch_unprotected', 'kiro_crew_busy', 'default_branch_mismatch', 'gateway_unreachable', 'runs_waiting_for_start_approval']
    await show({ status: async () => status })
    const said = [...screen.getByTestId('factory-status-warnings').querySelectorAll('li')].map((one) => one.textContent)
    expect(said[0]).toBe('役の実行が、開始の許可を待っています。一覧からその依頼を開くと、詳細ページで許可できます。断る時とボタンが出ない時は、Kiro Crew のダッシュボードの Approvals で答えてください。')
    expect(said[1]).toBe('Kiro Crew に届きません。Kiro Crew を起動してください。')
    expect(said[2]).toContain('「設定」の「既定ブランチ」を直してください。')
    expect(said[3]).toContain('待つだけでかまいません。ただし、')
    expect(said[4]).toMatch(/^既定ブランチを守る決まりが足りません。GitHub のルールセットで/)
    expect(said[4]).not.toContain('「check」')
  })

  it('gives the command for the way the factory was started last, whether it runs or not, and one line on the other way', async () => {
    const plain = startCommand('example-org/example-app')
    const said = {
      ja: { cli: ['kirocrew のコマンドで始めます（初めの設定では、役が始まるたびに許可を聞かれます）', '--start-with app を付けます'], app: ['アプリを通して始めます（役が始まる時も、道具を使う時も、聞かれません）', '--start-with app を外します'], none: ['不明', '--start-with app を付けます'] },
      en: { cli: ['With the kirocrew command (unless you changed it, you are asked each time a role starts)', 'add --start-with app'], app: ['Through the app (you are not asked before a role starts or uses a tool)', 'leave out --start-with app'], none: ['Unknown', 'add --start-with app'] },
    }
    for (const lang of ['ja', 'en'] as const) {
      for (const alive of [true, false]) {
        for (const [way, command] of [['cli', plain], ['app', `${plain} --start-with app`], [null, plain], [undefined, plain]] as const) {
          const name = `${lang} ${alive} ${way}`
          // A backend from before it was on the record leaves the name out.
          await show({ status: async () => ({ ...running(alive), start_with: way }) as Status }, lang)
          expect(text('factory-status-command'), name).toBe(command)
          const [fact, other] = said[lang][way ?? 'none']
          expect(text('factory-status-start-way'), name).toBe(fact)
          expect(text('factory-status-other-way'), name).toContain(other)
          expect(screen.getByTestId('factory-status-other-way').querySelector('a')?.getAttribute('href'), name).toBe('https://github.com/Sibakeny/agent-harness-kit#start-roles-without-being-asked')
          cleanup()
        }
      }
    }
    // The line on `owner/name` goes by the repository, and not by how the command ends.
    for (const way of ['cli', 'app'] as const) {
      await show({ status: async () => ({ ...running(false), start_with: way }), settings: async () => ({ ...example<Settings>('settings.json'), repo: '' }) })
      expect(text('factory-status-command'), way).toBe(startCommand(undefined, way))
      expect(screen.queryByTestId('factory-status-command-repo'), way).not.toBeNull()
      cleanup()
    }
  })

  it('says who started the factory: a person, or launchd or systemd that start it again, and "unknown" for a record from before', async () => {
    const said = {
      ja: { hand: '人が起動しました（端末から）', launchd: '自動起動（launchd。ログイン時に始まり、落ちたら立て直します）', systemd: '自動起動（systemd。ログイン時に始まり、落ちたら立て直します）', none: '不明' },
      en: { hand: 'By a person, in a terminal', launchd: 'Automatically (launchd: it starts at login and is started again when it dies)', systemd: 'Automatically (systemd: it starts at login and is started again when it dies)', none: 'Unknown' },
    }
    for (const lang of ['ja', 'en'] as const) {
      for (const alive of [true, false]) {
        for (const who of ['hand', 'launchd', 'systemd', null, undefined] as const) {
          await show({ status: async () => ({ ...running(alive), launched_by: who }) as Status }, lang)
          expect(text('factory-status-launched-by'), `${lang} ${alive} ${who}`).toBe(said[lang][who ?? 'none'])
          // Right after how the roles start, in the same list.
          const terms = [...screen.getByTestId('factory-status-facts').querySelectorAll('dt')].map((one) => one.textContent)
          expect(terms.indexOf(lang === 'ja' ? '工場の起動の仕方' : 'How the factory was started')).toBe(terms.indexOf(lang === 'ja' ? '役の始め方' : 'How roles start') + 1)
          cleanup()
        }
      }
    }
    await show()
    expect(text('factory-status-command-python')).toBe('Python 3.12 以上が要ります。版は python3 --version で分かります。Kiro Crew 0.16.1 以上も要ります。')
    expect(text('factory-status-start-note')).toContain('python3 -m factory.autostart install')
  })

  it('says that the factory was started another way than last time, what that changes and how to go back, and not in the danger colour', async () => {
    const said = {
      ja: { cli: ['今は付けずに動いています', '開始の許可を聞かれます', '--start-with app を付けて始めて'], app: ['今は付けて動いています', '聞かれません', '--start-with app を外して始めて'] },
      en: { cli: ['now runs without --start-with app', 'asks for your permission each time a role starts', 'start it with --start-with app'], app: ['now runs with --start-with app', 'You are not asked', 'start it without --start-with app'] },
    }
    for (const lang of ['ja', 'en'] as const) {
      for (const way of ['cli', 'app'] as const) {
        await show({ status: async () => ({ ...running(true), start_with: way, warnings: ['kiro_crew_busy', `start_way_now_${way}`, 'gateway_unreachable'] }) }, lang)
        const rows = [...screen.getByTestId('factory-status-warnings').querySelectorAll('li')]
        for (const part of said[lang][way]) expect(rows[1].textContent, `${lang} ${way}`).toContain(part)
        expect(rows.map((one) => one.className)).toEqual(['ahk-warn', '', ''])
        cleanup()
      }
    }
  })

  it('says why it cannot go on without a person: the permission to start, with the way to the README, or the tool approval setting', async () => {
    const [ja, en] = [FACTORY_TABLES.ja.status, FACTORY_TABLES.en.status]
    const seen = (unattended_possible: boolean | null, approval_mode: string, alive = true) => async () => ({ ...running(alive), unattended_possible, approval_mode })
    // A setting that could not be read is not one that asks: what is left is the start. What a stopped factory saw last counts.
    for (const [mode, alive] of [['auto', true], ['', true], ['auto', false]] as const) {
      await show({ status: seen(false, mode, alive) })
      expect(text('factory-status-unattended'), mode).toBe(ja.unattendedNoStart)
      const how = screen.getByTestId('factory-status-unattended-how')
      expect(how.getAttribute('href')).toBe('https://github.com/Sibakeny/agent-harness-kit#let-the-roles-start-without-asking')
      expect(how.textContent).toBe('README の「Let the roles start without asking」（新しいウィンドウで開きます）')
      expect(how.closest('dd')).toBe(screen.getByTestId('factory-status-unattended').closest('dd'))
      cleanup()
    }
    for (const [possible, mode, said] of [[false, 'interactive', ja.unattendedNoTool], [true, 'auto', ja.unattendedYes], [true, 'interactive', ja.unattendedYes], [null, 'auto', ja.unknown], [null, 'interactive', ja.unknown]] as const) {
      await show({ status: seen(possible, mode) })
      expect(text('factory-status-unattended'), `${possible} ${mode}`).toBe(said)
      expect(screen.queryByTestId('factory-status-unattended-how'), `${possible} ${mode}`).toBeNull()
      cleanup()
    }
    await show({ status: seen(false, 'auto') }, 'en')
    expect(text('factory-status-unattended')).toBe('Not possible (each role needs your permission to start; this is not the plan approval)')
    // The line above it is about tools, and is not taken for the approval of the plan.
    expect(text('factory-status-facts')).toContain('Tool approval settingauto')
    cleanup()
    await show({ status: seen(false, 'interactive') }, 'en')
    expect(text('factory-status-unattended')).toBe(en.unattendedNoTool)
    // The part of the page that is said for the start alone never speaks of roles with a shell.
    for (const table of [ja, en]) expect(table.unattendedNoStart).not.toMatch(/シェル|shell/)
  })

  it('says in both languages that a start is allowed on the page of its request, and refused under Approvals', async () => {
    const said = {
      ja: ['役の実行が、開始の許可を待っています。一覧からその依頼を開くと、詳細ページで許可できます。断る時とボタンが出ない時は、Kiro Crew のダッシュボードの Approvals で答えてください。', '工場が聞く承認は、計画の 1 回だけです。これとは別に、初めの設定では、役が 1 回始まるたびに、Kiro Crew があなたに開始の許可を聞きます（PR 1 本・画面なしの依頼で少なくとも 10 回）。依頼の詳細ページか Approvals で答えます。計画の承認のあとは、だれも見ないまま既定ブランチに入ります。'],
      en: ['A run is waiting for permission to start. Open its request from the list to allow it on its page. To refuse, or if there is no button, use Approvals in the Kiro Crew dashboard.', "The factory asks for one approval, the plan. Separately, unless you changed it, Kiro Crew asks for your permission each time a role starts: at least 10 times for a request with one pull request and no screen. You answer on the request's page or under Approvals. After the plan is approved, pull requests are merged and nobody looks at them."],
    }
    for (const lang of ['ja', 'en'] as const) {
      const [warning, care] = said[lang]
      await show({ status: async () => ({ ...running(true), warnings: ['runs_waiting_for_start_approval'] }) }, lang)
      expect(text('factory-status-warnings')).toBe(warning)
      cleanup()
      // The same sentence of a factory that stopped, where what to look out for stands too.
      await show({ status: async () => ({ ...running(false), warnings: ['runs_waiting_for_start_approval'] }) }, lang)
      expect(text('factory-status-warnings-past')).toBe(warning)
      expect([...screen.getByTestId('factory-status-before').querySelectorAll('li')].map((one) => one.textContent)).toContain(care)
      cleanup()
    }
  })

  it('names both default branches when they do not agree, and neither while one is not known or a setting saved since agrees', async () => {
    const mismatch = (theirs: string | null) => async () => ({ ...example<Status>('status.json'), github_default_branch: theirs, warnings: ['default_branch_mismatch', 'kiro_crew_busy'] })
    await show({ status: mismatch('trunk') })
    expect(text('factory-status-branches')).toBe('設定の名前: main · GitHub の名前: trunk')
    expect(screen.getByTestId('factory-status-branches').closest('li')!.textContent).toContain('合うまで、工場は役を始めず、PR も作らず、マージもしません。')
    cleanup()
    await show({ status: mismatch('trunk\u200b') }, 'en')
    expect(text('factory-status-branches')).toBe('In Settings: main · On GitHub: trunk[U+200B]')
    for (const over of [{ status: mismatch(null) }, { status: mismatch('main') }, { status: mismatch('trunk'), settings: async () => Promise.reject(refusal(500, 'server_error', 'x')) }]) {
      cleanup()
      await show(over)
      expect(text('factory-status-warnings')).toContain('「設定」の「既定ブランチ」を直してください。')
      expect(screen.queryByTestId('factory-status-branches')).toBeNull()
    }
  })

  it('keeps the newer answer when an older one arrives after it', async () => {
    vi.useFakeTimers()
    const first = later<Status>()
    const answers = [first.promise, Promise.resolve({ ...example<Status>('status.json'), alive: false })]
    await show({ status: () => answers.shift()! })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(text('factory-status-alive')).toBe('動いていません')
    await act(async () => first.resolve(example<Status>('status.json')))
    expect(text('factory-status-alive')).toBe('動いていません')
  })

  it('shows the rest when a broken answer has no warnings', async () => {
    const { warnings: _, ...rest } = example<Status>('status.json')
    await show({ status: async () => rest as Status })
    expect(text('factory-status-warnings')).toBe('警告はありません。')
  })
})
