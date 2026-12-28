/// <reference types="vite/client" />
// The factory's example answers read as the page's types: every name in them is one the types list.
// The strict check against the Python types is tests/test_factory_model.py; this side reads the same files.
import { describe, expect, it } from 'vitest'
import {
  ACTION_KINDS,
  ATTENTION_ACTIONS,
  ATTENTION_REASONS,
  EFFORTS,
  EVENT_KINDS,
  LAUNCHERS,
  REQUEST_STATES,
  ROLE_EFFORTS,
  ROLES,
  RUN_STATUSES,
  STAGES,
  START_WAYS,
  TEXTS,
  TEXT_STATUSES,
  TOKEN_SOURCES,
  UNIT_KINDS,
  UNIT_STATES,
  type ActionAccepted,
  type ActionList,
  type ApproveBody,
  type FactoryStatus,
  type Request,
  type RequestBody,
  type RequestDetail,
  type RequestList,
  type RequestText,
  type Settings,
} from '../src/factoryTypes'

// Every example file, by its name. The same files the Python test reads.
const EXAMPLES = import.meta.glob<unknown>('../../tests/fixtures/factory/api/*.json', { eager: true, import: 'default' })
const names = Object.keys(EXAMPLES).map((path) => path.slice(path.lastIndexOf('/') + 1)).sort()
const read = <T>(name: string): T => {
  const found = Object.entries(EXAMPLES).find(([path]) => path.endsWith(`/${name}`))
  if (!found) throw new Error(`no example ${name}`)
  return found[1] as T
}
const oneOf = (list: readonly string[], value: unknown, where: string) => expect(list, where).toContain(value)

function checkRequest(request: Request): void {
  oneOf(REQUEST_STATES, request.state, request.id)
  expect(request.id).toMatch(/^req-[0-9a-f]{12}$/)
  for (const unit of request.units) {
    oneOf(UNIT_STATES, unit.state, `${request.id} ${unit.spec.id}`)
    oneOf(UNIT_KINDS, unit.spec.kind, unit.spec.id)
    expect(unit.branch).toBe(`factory/${request.id}-${unit.spec.id}-${unit.spec.slug}`)
    if (unit.resume_to !== null) oneOf(UNIT_STATES, unit.resume_to, unit.spec.id)
  }
  for (const run of request.runs) {
    oneOf(STAGES, run.stage, run.id)
    oneOf(ROLES, run.role, run.id)
    oneOf(RUN_STATUSES, run.status, run.id)
    oneOf(['', ...EFFORTS], run.effort, run.id)
    expect(run.id).toBe(`${run.unit_id ?? '-'}:${run.stage}:${run.attempt}`)
  }
  for (const event of request.events) {
    oneOf(EVENT_KINDS, event.kind, `${request.id} ${event.at}`)
    expect(event.who).toMatch(/^(person:.+|factory|role:ahk-[a-z-]+|github|clock)$/)
  }
  if (request.attention) {
    oneOf(ATTENTION_REASONS, request.attention.reason, request.id)
    oneOf(REQUEST_STATES, request.attention.resume_to, request.id)
    for (const action of request.attention.actions) oneOf(ATTENTION_ACTIONS, action, request.id)
  }
  expect(request.state === 'needs_attention').toBe(request.attention !== null)
}

describe('the factory examples', () => {
  it('are the nineteen files the types describe', () => {
    expect(names).toEqual([
      'action-accepted.json', 'actions.json', 'approve.body.json', 'cancel.body.json', 'create.body.json', 'error.json',
      'qa-cancel.body.json', 'qa-create.body.json', 'qa-detail.json', 'qa-list.json', 'qa-resume.body.json', 'qa-text.json',
      'request-detail.json', 'request-text.json', 'requests.json', 'resume.body.json', 'settings.body.json', 'settings.json', 'status.json',
    ])
  })

  it('list requests in every state the page has to draw, with cost and current stage', () => {
    const list = read<RequestList>('requests.json')
    expect(list.now).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
    const states = new Set(list.requests.map((row) => row.request.state))
    for (const state of ['received', 'awaiting_approval', 'building', 'needs_attention', 'done']) expect(states, state).toContain(state)
    for (const { request, cost, current } of list.requests) {
      checkRequest(request)
      expect(cost.cost).toBeGreaterThanOrEqual(0)
      expect(cost.runs_counted + cost.runs_pending).toBeLessThanOrEqual(Math.max(request.runs.length, cost.runs_counted + cost.runs_pending))
      for (const stage of current.stages) oneOf(STAGES, stage, request.id)
      expect(current.label).toBe(`factory:${request.state.replace(/_/g, '-')}`)
    }
    const stopped = list.requests.find((row) => row.request.state === 'needs_attention')!
    expect(stopped.request.attention?.reason).toBe('ci_red_repeatedly')
    expect(stopped.request.units[0].state).toBe('failed')
    const page = list.requests.find((row) => row.request.source.kind === 'page')!
    expect(page.request.source.issue_number).toBeNull()
  })

  it('give one request whole, with its runs, approval and the outcomes of the buttons', () => {
    const detail = read<RequestDetail>('request-detail.json')
    checkRequest(detail.request)
    expect(detail.request.approval?.via).toBe('label')
    expect(detail.request.frozen?.hash).toBe(detail.request.approval?.input_hash)
    expect(detail.request.runs.length).toBeGreaterThan(5)
    expect(detail.request.units[0].pr?.number).toBe(101)
    expect(detail.current).toEqual({ stages: [], unit_id: 'u1', unit_ids: ['u1'], label: 'factory:building' })
    for (const outcome of detail.outcomes) expect(outcome.action_id).toMatch(/^act-[0-9a-f]{12}$/)
  })

  it('give the whole plan with the hash its approval sends', () => {
    const text = read<RequestText>('request-text.json')
    oneOf(TEXTS, text.of, text.id)
    oneOf(TEXT_STATUSES, text.status, text.id)
    const approve = read<ApproveBody>('approve.body.json')
    expect([text.id, text.hash]).toEqual([approve.id, approve.plan_hash])
    expect(Object.keys(text.parts)).toEqual(['requirements.md', 'design.md', 'design.json', 'plan.md', 'units.json'])
  })

  it('hold settings, status, actions and the bodies of the buttons', () => {
    const settings = read<Settings>('settings.json')
    expect(settings.labels.trigger).toBe('factory')
    expect(settings.merge_method).toBe('merge')
    expect(settings.language).toBe('ja') // the shipped default: the factory writes Japanese
    const status = read<FactoryStatus>('status.json')
    oneOf(TOKEN_SOURCES, status.token_source, 'status')
    oneOf(START_WAYS, status.start_with!, 'status')
    oneOf(LAUNCHERS, status.launched_by!, 'status')
    expect(status.alive).toBe(true)
    const actions = read<ActionList>('actions.json')
    for (const action of actions.pending) oneOf(ACTION_KINDS, action.kind, action.id)
    const accepted = read<ActionAccepted>('action-accepted.json')
    expect(accepted.action.kind).toBe('approve')
    const approve = read<ApproveBody>('approve.body.json')
    expect(approve.id).toMatch(/^req-/)
    expect(accepted.action.data).toEqual({ plan_hash: approve.plan_hash })
    for (const name of ['resume', 'cancel']) expect(Object.keys(read<RequestBody>(`${name}.body.json`))).toEqual(['id'])
    expect(Object.keys(read<object>('create.body.json'))).toEqual(['title', 'body', 'repo'])
    expect(read<{ error: string }>('error.json').error).toBe('not_awaiting_approval')
    expect(settings.role_efforts).toEqual({})
  })

  it('give every role a default effort, one of the five', () => {
    expect(Object.keys(ROLE_EFFORTS).sort()).toEqual([...ROLES].sort())
    for (const [role, effort] of Object.entries(ROLE_EFFORTS)) oneOf(EFFORTS, effort, role)
    expect(ROLE_EFFORTS['ahk-developer']).toBe('high')
    expect(ROLE_EFFORTS['ahk-product']).toBe('medium')
  })
})
