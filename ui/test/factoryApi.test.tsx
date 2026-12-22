// The factory client calls the routes of docs/factory.md, with the bodies the types describe.
import { describe, expect, it } from 'vitest'
import { factoryClient } from '../src/factory/api'
import type { ApproveBody } from '../src/factoryTypes'
import { example } from './factorySample'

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
  it('reads the list, a detail by id, the settings, the status and the actions', async () => {
    const { api, gets } = recorder()
    const client = factoryClient(api)
    await client.requests()
    await client.detail('req-0123456789ab')
    await client.detail('a b&c') // an id is put in the query as a query value
    await client.settings()
    await client.status()
    await client.actions()
    expect(gets).toEqual([`${BASE}/requests`, `${BASE}/requests/detail?id=req-0123456789ab`, `${BASE}/requests/detail?id=a+b%26c`, `${BASE}/settings`, `${BASE}/status`, `${BASE}/actions`])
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
})
