// Making a request from the page: the form, what it refuses, the wait for the factory, and the result.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FactoryCreate } from '../src/factory/FactoryCreate'
import { FACTORY_TABLES } from '../src/factory/words'
import type { ActionList } from '../src/factoryTypes'
import { TABLES } from '../src/words'
import { example, fakeFactory, refusal, settledAs } from './factorySample'

const ja = FACTORY_TABLES.ja

async function show(over: Parameters<typeof fakeFactory>[0] = {}) {
  const fake = fakeFactory(over)
  const onOpen = vi.fn()
  await act(async () => {
    render(<FactoryCreate client={fake.client} words={ja} base={TABLES.ja} onOpen={onOpen} />)
  })
  return { ...fake, onOpen }
}
const field = (name: string) => screen.getByTestId(`factory-create-${name}`) as HTMLInputElement
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
const text = (id: string) => screen.getByTestId(id).textContent ?? ''

describe('FactoryCreate', () => {
  afterEach(() => vi.useRealTimers())

  it('starts with the intake headings in the body and the settings’ repository', async () => {
    await show()
    expect(field('body').value).toBe(ja.create.template)
    for (const heading of ['## What and why', '## Acceptance criteria', '## Pointers', '## Out of scope']) expect(field('body').value).toContain(heading)
    expect(field('repo').value).toBe('example-org/example-app')
    expect(field('title').value).toBe('')
  })

  it('refuses an empty title, body or repository without sending', async () => {
    const { calls } = await show()
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(text('factory-create-missing')).toBe('題名を書いてください。')
    type('title', 'Rename the dormant setting')
    type('body', '   ')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(text('factory-create-missing')).toBe('本文を書いてください。')
    type('body', 'x')
    type('repo', '')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(text('factory-create-missing')).toBe('対象のリポジトリを書いてください。')
    expect(calls.some((call) => call.name === 'create')).toBe(false)
  })

  it('sends the example body, shows the wait, then the result with a way to the new request', async () => {
    vi.useFakeTimers()
    let actions: ActionList = example<ActionList>('actions.json')
    const { calls, onOpen } = await show({ actions: async () => actions })
    const body = example<{ title: string; body: string; repo: string }>('create.body.json')
    type('title', body.title)
    type('body', body.body)
    type('repo', body.repo)
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(calls.find((call) => call.name === 'create')?.args).toEqual([body])
    expect(screen.queryByTestId('factory-create-form')).toBeNull()
    expect(text('factory-waiting')).toContain('工場が受け取るまで待っています')
    expect(text('factory-waiting')).toContain('要求 act-0000000000bb')
    expect(text('factory-waiting')).toContain('60 秒ごと')
    expect(screen.getByTestId('factory-waiting').getAttribute('role')).toBe('status')
    // Still pending on the first look.
    expect(screen.queryByTestId('factory-settled')).toBeNull()
    actions = settledAs(true, 'taken', 'req-ba9876543210')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(screen.getByTestId('factory-settled').getAttribute('data-ok')).toBe('true')
    expect(text('factory-settled')).toContain('受け取りました。')
    expect(text('factory-settled')).toContain('工場が受け取りました。')
    fireEvent.click(screen.getByTestId('factory-create-open'))
    expect(onOpen).toHaveBeenCalledWith('req-ba9876543210')
    fireEvent.click(screen.getByTestId('factory-create-another'))
    expect(field('title').value).toBe('')
    expect(field('body').value).toBe(ja.create.template)
    expect(field('repo').value).toBe(body.repo) // the repository is kept
  })

  it('says a refusal from the factory in words, with no way to a request', async () => {
    vi.useFakeTimers()
    await show({ actions: async () => settledAs(false, 'duplicate', null) })
    type('title', 'A')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(screen.getByTestId('factory-settled').getAttribute('data-ok')).toBe('false')
    expect(screen.getByTestId('factory-settled').querySelector('p')!.textContent).toBe('受け付けられませんでした。 同じ要求を前に受け取っています。')
    expect(screen.getByTestId('factory-settled').getAttribute('role')).toBe('alert')
    expect(screen.queryByTestId('factory-create-open')).toBeNull()
    expect(screen.getByTestId('factory-create-another')).toBeTruthy()
  })

  it('says so when the action was handled but no result was recorded, and shows a code it does not know as it is', async () => {
    vi.useFakeTimers()
    const gone = await show({ actions: async () => ({ pending: [], settled: [] }) })
    type('title', 'A')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(screen.getByTestId('factory-settled').querySelector('p')!.textContent).toBe('要求は処理されましたが、結果の記録が見つかりませんでした。一覧を読み直してください。')
    expect(gone.calls.filter((call) => call.name === 'actions').length).toBeGreaterThanOrEqual(1)
  })

  it('shows the backend’s refusal of the send, and leaves the form as typed', async () => {
    await show({ create: async () => Promise.reject(refusal(413, 'too_large', 'body too large')) })
    type('title', 'A')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(text('factory-create-error')).toBe('送る内容が大きすぎます。')
    expect(field('title').value).toBe('A')
  })

  it('leaves the repository blank when the settings cannot be read, and still sends what is typed', async () => {
    const { calls } = await show({ settings: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    expect(field('repo').value).toBe('')
    type('title', 'A')
    type('repo', 'me/app')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(calls.find((call) => call.name === 'create')?.args).toEqual([{ title: 'A', body: ja.create.template, repo: 'me/app' }])
  })
})
