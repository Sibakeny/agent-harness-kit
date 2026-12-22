// The factory client calls the routes of docs/factory.md, with the bodies the types describe.
import { describe, expect, it } from 'vitest'
import { factoryClient } from '../src/factory/api'
import type { ApproveBody } from '../src/factoryTypes'
import { example, refusal } from './factorySample'

const BASE = '/apps/agent-harness-kit/api/factory'

function recorder() {
  const gets: string[] = []
  const posts: { path: string; body: unknown }[] = []
  const api = {
    async get<T>(path: string): Promise<T> {
      gets.push(path)
      return {} as T
    },
    async post<T>(path: string, body?: unknown): Promise<T> {
      posts.push({ path, body })
      return {} as T
    },
  }
  return { api, gets, posts }
}

describe('factoryClient', () => {
  it('reads the list, a detail by id, both texts, the settings, the status and the actions', async () => {
    const { api, gets } = recorder()
    const client = factoryClient(api)
    await client.requests()
    await client.detail('req-0123456789ab')
    await client.detail('a b&c') // an id is put in the query as a query value
    await client.text('req-0123456789ab', 'plan')
    await client.text('a b&c', 'input')
    await client.settings()
    await client.status()
    await client.actions()
    expect(gets).toEqual([`${BASE}/requests`, `${BASE}/requests/detail?id=req-0123456789ab`, `${BASE}/requests/detail?id=a+b%26c`, `${BASE}/requests/text?id=req-0123456789ab&of=plan`, `${BASE}/requests/text?id=a+b%26c&of=input`, `${BASE}/settings`, `${BASE}/status`, `${BASE}/actions`])
  })

  it('posts the bodies of the examples to the routes of the buttons', async () => {
    const { api, posts } = recorder()
    const client = factoryClient(api)
    const create = example<{ title: string; body: string; repo: string }>('create.body.json')
    await client.create(create)
    const approve = example<ApproveBody>('approve.body.json')
    expect(approve.plan_hash).toMatch(/^[0-9a-f]{64}$/)
    await client.approve(approve.id, approve.plan_hash)
    await client.resume('req-0123456789ab')
    await client.cancel('req-0123456789ab')
    const settings = example<object>('settings.body.json')
    await client.saveSettings(settings)
    expect(posts).toEqual([
      { path: `${BASE}/requests`, body: create },
      { path: `${BASE}/requests/approve`, body: approve },
      { path: `${BASE}/requests/resume`, body: example('resume.body.json') },
      { path: `${BASE}/requests/cancel`, body: example('cancel.body.json') },
      { path: `${BASE}/settings`, body: settings },
    ])
  })

  it('names a missing route of an older backend, and leaves "not found" to the routes that name a request, and every other refusal as it is', async () => {
    const code = async (answer: Promise<unknown>) => JSON.parse((await answer.then(() => ({ body: '{}' }), (error: { body: string }) => error)).body).error
    const failing = (status: number, error: string) => {
      const no = () => Promise.reject(refusal(status, error, 'x'))
      return factoryClient({ get: no, post: no } as never)
    }
    const old = failing(404, 'not_found')
    for (const answer of [old.requests(), old.text('a', 'plan'), old.create({ title: 'a', body: 'b', repo: 'a/b' }), old.settings(), old.saveSettings({}), old.status(), old.actions()]) expect(await code(answer)).toBe('backend_too_old')
    for (const answer of [old.detail('a'), old.approve('a', 'b'), old.resume('a'), old.cancel('a')]) expect(await code(answer)).toBe('not_found')
    expect(await code(failing(500, 'state_unreadable').requests())).toBe('state_unreadable')
  })
})
