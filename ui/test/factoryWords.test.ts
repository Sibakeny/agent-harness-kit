/// <reference types="vite/client" />
// The factory's pages speak Japanese and English from one file, as the page does.
import { describe, expect, it } from 'vitest'
import { FOUND, WAITS, asksToStart, meaning, nowOf, unattendedCause } from '../src/factory/parts'
import { FACTORY_TABLES, factoryWordsFor, nameOf, README, README_BEFORE, README_BY_APP, README_STOP, README_UNASKED, startCommand } from '../src/factory/words'
import { ATTENTION_REASONS, EVENT_KINDS, LAUNCHERS, MERGE_METHODS, OUTCOME_CODES, QA_STAGE_STATES, QA_WAIT_REASONS, REQUEST_STATES, RUN_STATUSES, STAGES, START_WAYS, TOKEN_SOURCES, UNIT_KINDS, UNIT_STATES, WARNINGS, WRITING_LANGUAGES } from '../src/factoryTypes'
import type { FactoryStatus, RequestDetail } from '../src/factoryTypes'
import { TABLES } from '../src/words'
import { example } from './factorySample'

const JAPANESE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef\u3000-\u303f]/

/** Every leaf of a table as `path -> text`; a sentence with a blank in it is asked with sample values. */
function leaves(value: unknown, path = ''): Map<string, string> {
  const out = new Map<string, string>()
  if (typeof value === 'function') out.set(`${path}()`, String((value as (...given: unknown[]) => unknown)(3, 4, 'x')))
  else if (value && typeof value === 'object') for (const [key, inner] of Object.entries(value)) for (const [where, text] of leaves(inner, path ? `${path}.${key}` : key)) out.set(where, text)
  else out.set(path, String(value))
  return out
}

const readme = Object.values(import.meta.glob<string>('../../README.md', { query: '?raw', import: 'default', eager: true }))[0]
/** What the README says under a heading, up to the next one of any level. */
const under = (heading: string) => readme.split(`\n### ${heading}\n`)[1].split(/\n#{2,3} /)[0]

describe('the two factory word tables', () => {
  const ja = leaves(FACTORY_TABLES.ja)
  const en = leaves(FACTORY_TABLES.en)

  it('have exactly the same keys, sentence for sentence', () => {
    expect([...en.keys()].sort()).toEqual([...ja.keys()].sort())
    expect(ja.size).toBeGreaterThan(250)
  })

  it('have no empty sentence', () => {
    for (const table of [ja, en]) for (const [where, text] of table) expect(text.trim(), where).not.toBe('')
  })

  it('keep Japanese out of the English table, and the Japanese table is in Japanese', () => {
    for (const [where, text] of en) expect(JAPANESE.test(text), `${where}: ${text}`).toBe(false)
    const japanese = [...ja.values()].filter((text) => JAPANESE.test(text)).length
    // All but the names that are the same in both: the start command, the body template, the role names, a bare number.
    expect(japanese).toBeGreaterThan(ja.size * 0.9)
    expect(en.get('pages.list')).toBe('Requests')
    expect(ja.get('pages.list')).toBe('依頼の一覧')
  })

  it('have a word for every name the types list', () => {
    for (const table of [FACTORY_TABLES.ja, FACTORY_TABLES.en]) {
      expect(Object.keys(table.requestState).sort()).toEqual([...REQUEST_STATES].sort())
      expect(Object.keys(table.unitState).sort()).toEqual([...UNIT_STATES].sort())
      expect(Object.keys(table.stage).sort()).toEqual([...STAGES].sort())
      expect(Object.keys(table.runStatus).sort()).toEqual([...RUN_STATUSES].sort())
      expect(Object.keys(table.eventKind).sort()).toEqual([...EVENT_KINDS].sort())
      expect(Object.keys(table.unitKind).sort()).toEqual([...UNIT_KINDS].sort())
      expect(Object.keys(table.tokenSource).sort()).toEqual([...TOKEN_SOURCES].sort())
      expect(Object.keys(table.status.startWays).sort()).toEqual([...START_WAYS].sort())
      expect(Object.keys(table.status.launchers).sort()).toEqual([...LAUNCHERS].sort())
      expect(Object.keys(table.mergeMethod).sort()).toEqual([...MERGE_METHODS].sort())
      expect(Object.keys(table.writingLanguage).sort()).toEqual([...WRITING_LANGUAGES].sort())
      // The marks of a QA run: a word for each of its five stages, each state, and each reason a due stage waits, with a sentence.
      expect(Object.keys(table.qaStageShort).sort()).toEqual(STAGES.filter((stage) => stage.startsWith('qa_')).sort())
      expect(Object.keys(table.qaStageState).sort()).toEqual([...QA_STAGE_STATES].sort())
      expect(Object.keys(table.qaWait).sort()).toEqual([...QA_WAIT_REASONS].sort())
      for (const reason of QA_WAIT_REASONS) {
        expect(table.qaWait[reason].short.length, reason).toBeLessThan(16)
        expect(table.qaWait[reason].what.length, reason).toBeGreaterThan(table.qaWait[reason].short.length)
      }
      for (const name of WARNINGS) expect(table.warnings[name], name).toBeTruthy()
      for (const code of OUTCOME_CODES) expect(table.outcomes[code], code).toBeTruthy()
      // Every reason has what happened and what to do before resuming, and the two differ.
      expect(Object.keys(table.attention).sort()).toEqual([...ATTENTION_REASONS].sort())
      for (const reason of ATTENTION_REASONS) {
        expect(table.attention[reason].what.length).toBeGreaterThan(5)
        expect(table.attention[reason].before.length).toBeGreaterThan(5)
        expect(table.attention[reason].before).not.toBe(table.attention[reason].what)
      }
    }
  })

  it('say ten roles, and that what the person approves is the plan', () => {
    expect(FACTORY_TABLES.ja.intro).toContain('10 の役')
    expect(FACTORY_TABLES.ja.intro).toContain('計画は、PR 1 本ぶんの仕事（unit）に分かれます。')
    expect(FACTORY_TABLES.en.intro).toContain('The plan is split into units, each the work of one pull request.')
    expect([1, 2].map(FACTORY_TABLES.en.hidden.count)).toEqual(['hidden characters in 1 place', 'hidden characters in 2 places'])
    expect(FACTORY_TABLES.ja.intro).toContain('工場が聞く承認は、計画の 1 回だけです。')
    expect(FACTORY_TABLES.ja.intro).toContain('PR のマージに人の承認はありません。')
    expect(FACTORY_TABLES.en.intro).toMatch(/^Ten roles /)
    expect(FACTORY_TABLES.en.intro).toContain('The factory asks for one approval, the plan.')
  })

  it('never say "one approval" without the permission to start that Kiro Crew asks for besides, in the README too', () => {
    // Read alone, each place has both: that the one approval is the factory's, and that a role start is asked for apart from it.
    for (const where of ['intro', 'status.before.care.1']) {
      expect(ja.get(where), where).toMatch(/工場が聞く承認は、計画の 1 回だけです。これとは別に、.*役が 1 回始まるたびに.*開始の許可を聞/)
      expect(en.get(where), where).toMatch(/The factory asks for one approval, the plan\. Separately, .*Kiro Crew asks for your permission each time a role starts/)
    }
    expect(ja.get('status.before.care.1')).toContain('PR 1 本・画面なしの依頼で少なくとも 10 回')
    expect(en.get('status.before.care.1')).toContain('at least 10 times for a request with one pull request and no screen')
    // Said in that one item, and not once more by itself.
    expect([ja, en].map((table) => [...table].filter(([where, text]) => where.startsWith('status.before.care.') && /許可を聞|asks for your permission/.test(text)).length)).toEqual([1, 1])
    for (const [where, text] of ja) if (/計画の 1 回だけ/.test(text)) expect(text, where).toContain('開始の許可')
    for (const [where, text] of en) if (/one approval|approve the plan once|one thing, the plan/i.test(text)) expect(text, where).toContain('each time a role starts')
    const points = under('Before you start it').split(/\n- /).map((one) => one.replace(/\s+/g, ' '))
    const once = points.filter((one) => /approve once|one thing/.test(one))
    expect(once).toHaveLength(1)
    expect(once[0]).toContain('The factory asks you to approve once, the plan. Kiro Crew asks on top of that, at every role start.')
    expect(once[0]).toContain('A request with one pull request and no screen takes at least ten starts')
    for (const way of [README_UNASKED, README_BY_APP]) expect(once[0]).toContain(`](#${way.split('#')[1]})`)
  })

  it('call a role that was not allowed to start by that, and not by the approval of a tool or of the plan', () => {
    for (const where of ['attention.awaiting_tool_approval.what', 'runStatus.blocked_on_approval', 'eventKind.run_blocked_on_approval']) {
      expect(ja.get(where), where).toContain('開始の許可')
      expect(ja.get(where), where).not.toMatch(/ツール|道具/)
      expect(en.get(where), where).toMatch(/permission to start|allowed to start/)
      expect(en.get(where), where).not.toMatch(/tool/)
    }
    expect(ja.get('attention.awaiting_tool_approval.before')).toContain('計画の承認とは別の、Kiro Crew の開始の許可です。')
    expect(en.get('attention.awaiting_tool_approval.before')).toContain("Kiro Crew's permission to start, not the approval of the plan.")
    // One word for it on every page.
    for (const [where, text] of ja) expect(text, where).not.toMatch(/始める許可|承認モード/)
  })

  it('know why the factory cannot go on alone from the two values it writes', () => {
    const of = (unattended_possible: boolean | null, approval_mode: string, alive = true) => unattendedCause({ ...example<FactoryStatus>('status.json'), unattended_possible, approval_mode, alive })
    expect([of(false, 'auto'), of(false, ''), of(false, 'auto', false)]).toEqual(['start', 'start', 'start'])
    expect([of(false, 'interactive'), of(false, 'a_later_mode')]).toEqual(['tool', 'tool'])
    expect([of(true, 'auto'), of(true, 'interactive'), of(null, 'auto'), of(null, 'interactive'), of(null, ''), unattendedCause(null)]).toEqual([null, null, null, null, null, null])
    // The factory draws the line at the same two.
    const runner = Object.values(import.meta.glob<string>('../../backend/factory/runner.py', { query: '?raw', import: 'default', eager: true }))[0]
    expect(runner).toContain('return approval_mode not in ("", "auto")')
  })

  it('leave the name of the setting that stops the asking to the README, with how to go back, how far it goes and the risk', () => {
    const setting = 'hooks.auto_approve_subagent_spawn'
    for (const table of [ja, en]) for (const [where, text] of table) expect(text, where).not.toMatch(/auto_approve|\bhooks\b/)
    const part = under('Let the roles start without asking')
    const place = (said: string) => {
      const at = part.replace(/\s+/g, ' ').indexOf(said)
      expect(at, said).toBeGreaterThanOrEqual(0)
      return at
    }
    // How far it goes and the risk are read before the name of it.
    const told = ['It covers everything Kiro Crew runs on this machine', 'some have a shell', `The setting is \`${setting}\``, `kirocrew config set ${setting} true`, 'kirocrew config get agent.approval_mode', 'To go back', `kirocrew config set ${setting} false`, 'Checked with Kiro Crew 0.16.1.'].map(place)
    expect(told).toEqual([...told].sort((a, b) => a - b))
    expect(readme.indexOf('\n### Let the roles start without asking\n')).toBeLessThan(readme.indexOf('\n### Start roles without being asked\n'))
    expect(under('Start roles without being asked')).toContain('](#let-the-roles-start-without-asking)')
  })

  it('lead to parts of the README that are there', () => {
    const anchors = [...readme.matchAll(/^#{2,3} (.+)$/gm)].map(([, heading]) => heading.toLowerCase().replace(/[^a-z0-9 -]/g, '').replaceAll(' ', '-'))
    for (const address of [README, README_BEFORE, README_BY_APP, README_STOP, README_UNASKED]) expect(anchors, address).toContain(address.split('#')[1])
  })

  it('never advise changing the approval setting: that is the owner’s choice', () => {
    for (const table of [ja, en]) for (const [where, text] of table) if (/^(attention|warnings|detail|now)\b/.test(where)) expect(text, where).not.toMatch(/\bauto\b/)
  })

  it('names no setting to change where a role cannot run alone, and never sends a person to look for "no warnings"', () => {
    for (const table of [ja, en]) {
      expect(table.get('attention.unattended_not_possible.before')).not.toMatch(/approval_mode|承認モード|approval mode/i)
      for (const [where, text] of table) if (where.startsWith('attention.')) expect(text, where).not.toMatch(/警告が無い|for warnings/)
    }
  })

  it('say that the app does not stop the factory, how to stop it, and the Kiro Crew it needs', () => {
    for (const name of ['status.stopNote', 'status.before.care.4']) {
      expect(ja.get(name)).toContain('アプリを無効にしても、消しても、工場は止まりません。')
      expect(en.get(name)).toContain('Disabling or uninstalling the app does not stop the factory.')
    }
    for (const table of [ja, en]) {
      expect(table.get('status.stopNote')).toContain('Ctrl-C')
      expect(table.get('status.startPython')).toContain('Kiro Crew 0.16.1')
    }
  })

  it('say of every role that it reads other files, and of which ones that they change them or push', () => {
    expect(ja.get('status.before.care.2')).toContain('どの役も、ほかのファイルを読めます。レビュー役 2 つのほかは、書き換えもできます。シェルを持つ役は、あなたの git のログインで push もできます。')
    expect(en.get('status.before.care.2')).toContain('All of them can read other files on it, and all but the two reviewers can change them. Those with a shell can also push with your git login.')
    // The tools the kit gives them say the same.
    const kit = Object.values(import.meta.glob<{ name: string; tools: string[] }>('../../kit/agents/*.json', { eager: true, import: 'default' })).filter(({ name }) => name !== 'ahk-crew')
    expect(kit).toHaveLength(10)
    expect(kit.filter(({ tools }) => !tools.includes('fs_read'))).toEqual([])
    expect(kit.filter(({ tools }) => !tools.includes('fs_write') && !tools.includes('execute_bash')).map(({ name }) => name).sort()).toEqual(['ahk-architecture-reviewer', 'ahk-product-lead'])
  })

  it('knows a run that waits for permission by the very note the factory writes, and explains only phrases it writes', () => {
    const factory = Object.values(import.meta.glob<string>('../../backend/factory/*.py', { query: '?raw', import: 'default', eager: true })).join('\n')
    expect(factory).toContain(`\nWAITS = "${WAITS}"`)
    expect(factory).toContain(`\nFOUND = "${FOUND}"`)
    expect(Object.keys(FACTORY_TABLES.ja.phrases).filter((phrase) => !factory.includes(phrase))).toEqual([])
  })

  it('says of a run that was found by the first line of its task what that means, after that it waits', () => {
    for (const table of [FACTORY_TABLES.ja, FACTORY_TABLES.en]) {
      expect(table.phrases[FOUND]).toBeTruthy()
      expect(meaning(FOUND, table)).toBe(table.phrases[FOUND])
      expect(meaning(`${WAITS}; ${FOUND}`, table)).toBe(`${table.phrases[WAITS]}${table.hidden.and}${table.phrases[FOUND]}`)
    }
    expect(FACTORY_TABLES.ja.phrases[FOUND]).toContain('1 行目だけで見分けた実行')
    expect(FACTORY_TABLES.en.phrases[FOUND]).toContain('only by the first line of its task')
  })

  it('says that a run waits for the person also when it was found by the first line of its task', () => {
    const { request, current, now } = example<RequestDetail>('request-detail.json')
    const status: FactoryStatus = { ...example<FactoryStatus>('status.json'), alive: true, warnings: ['runs_waiting_for_start_approval'] }
    const role = request.runs[0].role
    for (const [note, asks] of [[WAITS, true], [`${WAITS}; ${FOUND}`, true], [FOUND, false], ['', false]] as const) {
      const starting = { ...request, runs: [{ ...request.runs[0], status: 'starting' as const, ended_at: null, note }] }
      expect(asksToStart(starting, status), note).toBe(asks)
      for (const table of [FACTORY_TABLES.ja, FACTORY_TABLES.en]) {
        const stage = nameOf(table.stage, request.runs[0].stage)
        expect(nowOf(starting, current, table, now, status), note).toBe(asks ? table.now.asking(stage, role) : table.now.starting(stage, role))
      }
    }
  })

  it('ask for what the README asks for: the same versions, and the full name of a model', () => {
    const [, git, gh] = /`git` (\d+\.\d+) or newer, `gh` (\d+\.\d+) or newer/.exec(readme)!
    expect(readme).toContain('write a full name for each role')
    const needs = (table: Map<string, string>) => [...table].filter(([where]) => where.startsWith('status.before.needs.')).map(([, text]) => text).join('\n')
    for (const said of [`git ${git} 以上`, `gh ${gh} 以上`, 'モデルの正式な名前']) expect(needs(ja)).toContain(said)
    for (const said of [`git ${git} or later`, `gh ${gh} or later`, 'the full name of a model']) expect(needs(en)).toContain(said)
    expect(ja.get('attention.model_unavailable.before')).toContain('モデルの正式な名前')
  })

  it('call the branch the work goes into the default branch: its name need not be main', () => {
    for (const table of [ja, en]) for (const [where, text] of table) expect(text, where).not.toMatch(/\bmain\b/)
    expect(ja.get('attention.branch_behind_repeatedly.what')).toContain('既定ブランチが何度も先に進み')
    expect(en.get('attention.branch_behind_repeatedly.what')).toContain('The default branch kept moving ahead')
  })

  it('put the values a sentence is asked with into the sentence', () => {
    expect(FACTORY_TABLES.ja.list.issue(42)).toBe('#42')
    expect(FACTORY_TABLES.en.list.pr(101)).toBe('PR #101')
    expect(FACTORY_TABLES.en.now.running('Implement', 'ahk-developer', '6 min')).toBe('Implement (ahk-developer, started 6 min ago)')
    expect(FACTORY_TABLES.ja.now.running('実装', 'ahk-developer', '6 分')).toBe('実装（ahk-developer、始めてから 6 分）')
    expect(FACTORY_TABLES.en.now.running('Implement', 'ahk-developer', '')).toBe('Implement (ahk-developer running)')
    expect(FACTORY_TABLES.ja.now.running('実装', 'ahk-developer', '')).toBe('実装（ahk-developer が動作中）')
    expect(FACTORY_TABLES.en.detail.donePulls(1)).toBe('1 pull request was merged.')
    expect(FACTORY_TABLES.en.detail.donePulls(3)).toBe('3 pull requests were merged.')
    expect(FACTORY_TABLES.en.steps.stepOf(2, 7, 'Intake')).toBe('Step 2 of 7: Intake')
    expect(FACTORY_TABLES.en.time.duration(45)).toBe('45 s')
    expect(FACTORY_TABLES.en.time.duration(1800)).toBe('30 min')
    expect(FACTORY_TABLES.ja.time.duration(5400)).toBe('1 時間 30 分')
    expect(FACTORY_TABLES.en.time.duration(7190)).toBe('2 h 0 min') // 59.8 minutes round up into the hour, never to "1 h 60 min"
    expect(FACTORY_TABLES.ja.time.duration(0)).toBe('0 秒')
    expect(FACTORY_TABLES.en.list.planned(1)).toBe('1 unit planned')
    expect(FACTORY_TABLES.en.list.planned(2)).toBe('2 units planned')
    expect(FACTORY_TABLES.en.cost.pending(1)).toBe('1 run still going')
    expect(FACTORY_TABLES.en.cost.pending(2)).toContain('2 runs')
    expect(FACTORY_TABLES.en.detail.approveNote(1)).toContain('as 1 pull request, and merges')
    expect(FACTORY_TABLES.en.detail.approveNote(2)).toContain('as 2 pull requests, in order, and merges')
  })

  it('keep the body template and the start command the same in both languages', () => {
    expect(FACTORY_TABLES.ja.create.template).toBe(FACTORY_TABLES.en.create.template)
    for (const heading of ['## What and why', '## Acceptance criteria', '## Pointers', '## Out of scope']) expect(FACTORY_TABLES.en.create.template).toContain(heading)
  })

  it('give the start command in the form the resident process takes, and only a repository in it', () => {
    const app = '~/.kiro/crew/apps/agent-harness-kit'
    expect(startCommand('Some-Org/some.app_1')).toBe(`cd ${app}/backend && python3 -m factory.resident --data ${app}/data --repo Some-Org/some.app_1`)
    // How the roles are started goes by the record; without a word on it, and by the command, there is nothing to add.
    expect(startCommand('a/b', 'app')).toBe(`${startCommand('a/b')} --start-with app`)
    for (const way of ['cli', null, undefined] as const) expect(startCommand('a/b', way), String(way)).toBe(startCommand('a/b'))
    // The form the backend takes: an owner of a company's own GitHub can have these.
    for (const repo of ['a_company/b', 'a.b/c_d', 'a/b.c-d']) expect(startCommand(repo)).toMatch(new RegExp(` --repo ${repo.replaceAll('.', '\\.')}$`))
    // It is pasted into a shell: nothing that is not a repository's name gets into it.
    for (const odd of [undefined, '', 'owner', 'a/b/c', 'a/b; echo x', 'a/$(x)', '-x/y', 'a/-b', 'a/b\nc', 'a/b\n', `a/${'b'.repeat(101)}`]) expect(startCommand(odd), odd).toMatch(/--repo owner\/name$/)
  })

  it('say after how many starts that never began a request stops, as the factory counts them', () => {
    const machine = Object.values(import.meta.glob<string>('../../backend/factory/machine.py', { query: '?raw', import: 'default', eager: true }))[0]
    const times = 1 + Number(machine.match(/^MAX_UNCOUNTED = (\d+)$/m)?.[1])
    expect(ja.get('warnings.kiro_crew_busy')).toContain(`同じ工程で ${times} 回あると、依頼は「${ja.get('requestState.needs_attention')}」で止まります。`)
    expect(en.get('warnings.kiro_crew_busy')).toContain(`${times} times for one stage, the request stops as "${en.get('requestState.needs_attention')}".`)
  })

  it('follow the language of the page’s own table', () => {
    expect(factoryWordsFor(TABLES.ja)).toBe(FACTORY_TABLES.ja)
    expect(factoryWordsFor(TABLES.en)).toBe(FACTORY_TABLES.en)
  })

  it('show a name the table lacks as it is, and never a prototype property', () => {
    expect(nameOf(FACTORY_TABLES.en.requestState, 'building')).toBe('Building')
    expect(nameOf(FACTORY_TABLES.en.requestState, 'paused_by_newer_backend')).toBe('paused_by_newer_backend')
    expect(nameOf(FACTORY_TABLES.en.requestState, 'constructor')).toBe('constructor')
  })
})

describe('no sentence outside factory/words.ts', () => {
  it('finds no Japanese character in any other factory source file, comments aside', () => {
    const sources = import.meta.glob<string>('../src/factory/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })
    const files = Object.keys(sources).filter((path) => !path.endsWith('/words.ts'))
    for (const name of ['FactoryTab.tsx', 'FactoryList.tsx', 'FactoryCreate.tsx', 'FactoryDetail.tsx', 'FactorySettings.tsx', 'FactoryStatus.tsx', 'FactoryText.tsx', 'api.ts']) expect(files).toContain(`../src/factory/${name}`)
    for (const path of files) {
      const code = sources[path].replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      expect(code.length, path).toBeGreaterThan(50)
      expect(code.split('\n').filter((line) => JAPANESE.test(line)), path).toEqual([])
    }
    expect(JAPANESE.test(sources['../src/factory/words.ts'])).toBe(true)
  })

  it('finds no machine path, e-mail address or token in the factory sources', () => {
    const sources = import.meta.glob<string>('../src/factory/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })
    for (const [path, code] of Object.entries(sources)) {
      expect(code, path).not.toMatch(/\/Users\/|\/home\/[a-z]/)
      expect(code, path).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/)
      expect(code, path).not.toMatch(/ghp_|github_pat_|sk-[A-Za-z0-9]{10}|AKIA/)
    }
  })
})
