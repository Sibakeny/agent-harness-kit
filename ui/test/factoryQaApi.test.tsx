// The six QA calls of the factory client: the routes of docs/factory.md, section 17.10, with the bodies of the examples.
import { describe, expect, it } from 'vitest'
import { factoryClient } from '../src/factory/api'
import type { QaBody, RequestBody } from '../src/factoryTypes'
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

describe('factoryClient, the QA routes', () => {
  it('reads the list, a run by id, and both of its texts', async () => {
    const { api, gets } = recorder()
    const client = factoryClient(api)
    await client.qa()
    await client.qaDetail('qa-e81f4494ea4f')
    await client.qaDetail('a b&c') // an id is put in the query as a query value
    await client.qaText('qa-e81f4494ea4f', 'report')
    await client.qaText('qa-e81f4494ea4f', 'pr')
    expect(gets).toEqual([`${BASE}/qa`, `${BASE}/qa/detail?id=qa-e81f4494ea4f`, `${BASE}/qa/detail?id=a+b%26c`, `${BASE}/qa/text?id=qa-e81f4494ea4f&of=report`, `${BASE}/qa/text?id=qa-e81f4494ea4f&of=pr`])
  })

  it('posts the bodies of the examples to the routes of the form and the two buttons', async () => {
    const { api, posts } = recorder()
    const client = factoryClient(api)
    const create = example<QaBody>('qa-create.body.json')
    await client.qaCreate(create)
    const cancel = example<RequestBody>('qa-cancel.body.json')
    await client.qaCancel(cancel.id)
    const resume = example<RequestBody>('qa-resume.body.json')
    await client.qaResume(resume.id)
    expect(posts).toEqual([
      { path: `${BASE}/qa`, body: create },
      { path: `${BASE}/qa/cancel`, body: cancel },
      { path: `${BASE}/qa/resume`, body: resume },
    ])
  })

  it('names a missing route of an older backend for the list, the texts and the form, and leaves "not found" to the routes that name a run', async () => {
    const code = async (answer: Promise<unknown>) => JSON.parse((await answer.then(() => ({ body: '{}' }), (error: { body: string }) => error)).body).error
    const no = () => Promise.reject(refusal(404, 'not_found', 'x'))
    const old = factoryClient({ get: no, post: no } as never)
    for (const answer of [old.qa(), old.qaText('a', 'report'), old.qaCreate({ target: '#1' })]) expect(await code(answer)).toBe('backend_too_old')
    for (const answer of [old.qaDetail('a'), old.qaCancel('a'), old.qaResume('a')]) expect(await code(answer)).toBe('not_found')
  })
})
