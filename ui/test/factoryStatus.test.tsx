// Factory status: alive or not, the start command, what the resident process saw, its warnings.
import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FactoryStatus } from '../src/factory/FactoryStatus'
import { FACTORY_TABLES, startCommand } from '../src/factory/words'
import type { FactoryStatus as Status } from '../src/factoryTypes'
import { TABLES } from '../src/words'
import { example, fakeFactory, later, refusal } from './factorySample'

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
    expect(text('factory-status-writes')).toBe('7 / 60')
    expect(text('factory-status-protected')).toBe('必須チェックと force push の禁止があります')
    expect(text('factory-status-inbox')).toBe('1 件')
    expect(text('factory-status-warnings')).toBe('警告はありません。')
  })

  it('makes "not running" and the start command plain when the process is down, and says the warnings in words', async () => {
    const status = example<Status>('status.json')
    Object.assign(status, { alive: false, pid: null, last_tick: null, gateway_reachable: null, unattended_possible: false, token_source: 'gh', default_branch_protected: false, warnings: ['token_is_owner_login', 'default_branch_unprotected', 'timed_out_run_still_alive', 'solar_flare'], inbox_pending: 0 } satisfies Partial<Status>)
    await show({ status: async () => status })
    expect(text('factory-status-alive')).toBe('動いていません')
    expect(screen.getByTestId('factory-status-alive').getAttribute('data-tone')).toBe('warn')
    expect(text('factory-status-dead')).toBe('常駐プロセスが動いていないので、依頼は進みません。下のコマンドで起動してください。')
    expect(screen.getByTestId('factory-status-dead').getAttribute('role')).toBe('alert')
    expect(text('factory-status-command')).toMatch(/^cd \S+\/backend && python3 -m factory\.resident --data \S+\/data --repo example-org\/example-app$/)
    expect(text('factory-status-tick')).toBe('まだ一度も')
    expect(text('factory-status-gateway')).toBe('不明')
    expect(text('factory-status-unattended')).toBe('できません（シェルを持つ役は承認待ちで止まります）')
    expect(text('factory-status-token')).toBe('この機械の gh のログイン（持ち主の全権限）')
    expect(text('factory-status-protected')).toBe('ありません')
    expect(text('factory-status-inbox')).toBe('0 件')
    const warnings = [...screen.getByTestId('factory-status-warnings').querySelectorAll('li')].map((one) => one.textContent)
    expect(warnings[0]).toContain('gh のログイン')
    expect(warnings[1]).toContain('必須チェック')
    expect(warnings[2]).toBe('時間切れにした実行がまだ動いています。ダッシュボードで止めてください。')
    expect(warnings[3]).toBe('solar_flare')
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
    expect(text('factory-status-writes')).toBe('7 of 60')
    expect(calls.filter((call) => call.name === 'status')).toHaveLength(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(calls.filter((call) => call.name === 'status')).toHaveLength(2)
  })

  it('has words for every warning of the design, and names no check that may not exist', async () => {
    const status = example<Status>('status.json')
    status.warnings = ['default_branch_unprotected', 'gateway_unreachable', 'runs_waiting_for_start_approval']
    await show({ status: async () => status })
    const said = [...screen.getByTestId('factory-status-warnings').querySelectorAll('li')].map((one) => one.textContent)
    expect(said[0]).toMatch(/^既定ブランチに、必須チェックか force push の禁止がありません。/)
    expect(said[0]).not.toContain('「check」')
    expect(said[1]).toBe('Kiro Crew に届きません。Kiro Crew を起動してください。')
    expect(said[2]).toBe('役の実行が、始める許可を待っています。Kiro Crew のダッシュボードの Approvals で答えてください。')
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
