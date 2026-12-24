// Making a request from the page: the form, what it refuses, the wait for the factory, and the result.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_SENT_BYTES, sentBytes } from '../src/factory/api'
import { FactoryCreate } from '../src/factory/FactoryCreate'
import { FACTORY_TABLES } from '../src/factory/words'
import type { ActionList, FactoryStatus, Settings } from '../src/factoryTypes'
import { TABLES } from '../src/words'
import { example, fakeFactory, refusal, running, settledAs } from './factorySample'

const ja = FACTORY_TABLES.ja

async function show(over: Parameters<typeof fakeFactory>[0] = {}, lang: 'ja' | 'en' = 'ja') {
  const fake = fakeFactory(over)
  const onOpen = vi.fn()
  const onStatus = vi.fn()
  await act(async () => {
    render(<FactoryCreate client={fake.client} words={FACTORY_TABLES[lang]} base={TABLES[lang]} shown onOpen={onOpen} onStatus={onStatus} />)
  })
  return { ...fake, onOpen, onStatus }
}
const field = (name: string) => screen.getByTestId(`factory-create-${name}`) as HTMLInputElement
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
const text = (id: string) => screen.getByTestId(id).textContent ?? ''
/** A factory that has no repository yet: the only one the page asks for its name. */
const noRepo = async () => ({ ...example<Settings>('settings.json'), repo: '' })

describe('FactoryCreate', () => {
  afterEach(() => vi.useRealTimers())

  it('starts with the intake headings in the body and the settings’ repository', async () => {
    await show()
    expect(field('body').value).toBe(ja.create.template)
    for (const heading of ['## What and why', '## Acceptance criteria', '## Pointers', '## Out of scope']) expect(field('body').value).toContain(heading)
    // Said, not asked: the factory refuses a request for any other.
    expect(text('factory-create-repo')).toBe('example-org/example-app')
    expect(field('repo').tagName).toBe('SPAN')
    expect(text('factory-create-form')).toContain('工場が受け持つリポジトリです。ここでは変えられません。')
    expect(field('title').value).toBe('')
    // The headings are in English in both languages, so what each is for is said.
    for (const said of ['What and why = 何を、なぜ。', 'Acceptance criteria = できたと言える条件。', 'Pointers = 手がかりのファイルや URL。', 'Out of scope = やらない事。']) expect(text('factory-create-form')).toContain(said)
  })

  it('refuses an empty title, body or repository without sending', async () => {
    const { calls } = await show({ settings: noRepo })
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
    // Said here, where it can name the field: the backend's refusal does not.
    for (const odd of ['my-app', 'https://github.com/me/app', 'github.com/me/app', 'me/app/', 'me/ app']) {
      type('repo', odd)
      await act(async () => {
        fireEvent.click(screen.getByTestId('factory-create-send'))
      })
      expect(text('factory-create-missing'), odd).toBe('リポジトリは owner/name の形で書いてください。URL や、名前だけでは送れません。')
    }
    expect(calls.some((call) => call.name === 'create')).toBe(false)
    type('repo', ' me/app ')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(calls.find((call) => call.name === 'create')?.args).toEqual([{ title: 'Rename the dormant setting', body: 'x', repo: 'me/app' }])
  })

  it('says before anything is sent that the factory is not running, and says it once after', async () => {
    const { onStatus } = await show({ status: async () => running(false) })
    expect(text('factory-not-running')).toContain('工場が動いていません。')
    fireEvent.click(screen.getByTestId('factory-not-running-status'))
    expect(onStatus).toHaveBeenCalledTimes(1)
    type('title', 'A')
    type('body', 'A dark theme')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(screen.queryByTestId('factory-not-running')).toBeNull()
    expect(text('factory-waiting')).toContain('工場が動いていません')
    cleanup()
    await show()
    expect(screen.queryByTestId('factory-not-running')).toBeNull()
  })

  it('counts the size as the backend does, in bytes of what is sent, and says so before sending', async () => {
    const { calls } = await show()
    type('title', '費用')
    const rest = sentBytes({ title: '費用', body: '', repo: 'example-org/example-app' })
    const send = () =>
      act(async () => {
        fireEvent.click(screen.getByTestId('factory-create-send'))
      })
    // 21,000 Japanese letters fit; the same number of letters more does not, far below 65,536 letters.
    type('body', '費'.repeat(21000))
    expect(text('factory-create-size')).toBe('大きさ: 62 / 64 KB')
    expect(screen.queryByTestId('factory-create-too-big')).toBeNull()
    type('body', '費'.repeat(22000))
    expect(text('factory-create-size')).toBe('大きさ: 65 / 64 KB')
    expect(text('factory-create-too-big')).toContain('約 1 KB 越えている')
    await send()
    expect(calls.some((call) => call.name === 'create')).toBe(false)
    // A line break is two bytes in what is sent. One byte over is refused, and exactly the limit is sent.
    const fits = '\n'.repeat(100) + 'a'.repeat(MAX_SENT_BYTES - rest - 200)
    type('body', `${fits}a`)
    await send()
    expect(screen.getByTestId('factory-create-too-big')).toBeTruthy()
    expect(calls.some((call) => call.name === 'create')).toBe(false)
    type('body', fits)
    expect(text('factory-create-size')).toBe('大きさ: 64 / 64 KB')
    expect(screen.queryByTestId('factory-create-too-big')).toBeNull()
    await send()
    expect(calls.find((call) => call.name === 'create')?.args).toEqual([{ title: '費用', body: fits, repo: 'example-org/example-app' }])
  })

  it('sends the example body, shows the wait, then the result with a way to the new request', async () => {
    vi.useFakeTimers()
    let actions: ActionList = example<ActionList>('actions.json')
    const { calls, onOpen } = await show({ actions: async () => actions })
    const body = example<{ title: string; body: string; repo: string }>('create.body.json')
    type('title', body.title)
    type('body', body.body)
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(calls.find((call) => call.name === 'create')?.args).toEqual([{ ...body, repo: 'example-org/example-app' }])
    expect(screen.queryByTestId('factory-create-form')).toBeNull()
    expect(text('factory-waiting')).toContain('工場が受け取るまで待っています')
    expect(text('factory-waiting')).toContain('操作 act-0000000000bb')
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
    expect(text('factory-create-repo')).toBe('example-org/example-app')
  })

  it('says a refusal from the factory in words, with no way to a request', async () => {
    vi.useFakeTimers()
    await show({ actions: async () => settledAs(false, 'duplicate', null) })
    type('title', 'A')
    type('body', 'A dark theme')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(screen.getByTestId('factory-settled').getAttribute('data-ok')).toBe('false')
    expect(screen.getByTestId('factory-settled').querySelector('p')!.textContent).toBe('受け付けられませんでした。 同じ操作を前に受け取っています。')
    expect(screen.getByTestId('factory-settled').getAttribute('role')).toBe('alert')
    expect(screen.queryByTestId('factory-create-open')).toBeNull()
    expect(screen.getByTestId('factory-create-another')).toBeTruthy()
  })

  it('says so when the action was handled but no result was recorded, and shows a code it does not know as it is', async () => {
    vi.useFakeTimers()
    const gone = await show({ actions: async () => ({ pending: [], settled: [] }) })
    type('title', 'A')
    type('body', 'A dark theme')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(screen.getByTestId('factory-settled').querySelector('p')!.textContent).toBe('操作は処理されましたが、結果の記録が見つかりませんでした。一覧を読み直してください。')
    expect(gone.calls.filter((call) => call.name === 'actions').length).toBeGreaterThanOrEqual(1)
  })

  it('shows the backend’s refusal of the send, and leaves the form as typed', async () => {
    await show({ create: async () => Promise.reject(refusal(413, 'too_large', 'body too large')) })
    type('title', 'A')
    type('body', 'A dark theme')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(text('factory-create-error')).toBe('送る内容が大きすぎます。')
    expect(field('title').value).toBe('A')
  })

  it('asks for the repository while the factory has none, and says it once there is one', async () => {
    const settings = { ...example<Settings>('settings.json'), repo: '' }
    const { client } = fakeFactory({ settings: async () => ({ ...settings }) })
    const page = (shown: boolean) => <FactoryCreate client={client} words={ja} base={TABLES.ja} shown={shown} onOpen={() => undefined} onStatus={() => undefined} />
    const { rerender } = render(page(true))
    await act(async () => undefined)
    expect(text('factory-create-form')).toContain('owner/name の形で書きます。工場を起動する時も、同じ名前にします。')
    type('repo', 'me/typed')
    // The factory is started while another page is shown.
    settings.repo = 'example-org/example-app'
    await act(async () => rerender(page(false)))
    expect(field('repo').value).toBe('me/typed')
    await act(async () => rerender(page(true)))
    expect(text('factory-create-repo')).toBe('example-org/example-app')
  })

  it('leaves the repository blank when the settings cannot be read, and still sends what is typed', async () => {
    const { calls } = await show({ settings: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    expect(field('repo').value).toBe('')
    expect(text('factory-create-unread')).toBeTruthy()
    type('title', 'A')
    type('body', 'A dark theme')
    type('repo', 'me/app')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(calls.find((call) => call.name === 'create')?.args).toEqual([{ title: 'A', body: 'A dark theme', repo: 'me/app' }])
  })

  it('says on opening that the running app is older than the page, before anything is typed', async () => {
    await show({ settings: async () => Promise.reject(refusal(404, 'backend_too_old', 'x')) })
    expect(text('factory-create-unread')).toContain('動いているアプリが、この画面より古い版です。Kiro Crew を再起動してください。')
    cleanup()
    await show()
    expect(screen.queryByTestId('factory-create-unread')).toBeNull()
  })

  it('refuses the headings alone, however they are spaced, and says what to write', async () => {
    const { calls } = await show()
    type('title', 'A')
    for (const body of [ja.create.template, `\n${ja.create.template.replace(/\n/g, '\n\n')}  `]) {
      type('body', body)
      await act(async () => {
        fireEvent.click(screen.getByTestId('factory-create-send'))
      })
      expect(text('factory-create-missing')).toBe('見出しの下に、作りたい物を書いてください。')
    }
    expect(calls.some((call) => call.name === 'create')).toBe(false)
    type('body', ja.create.template.replace('## What and why\n', '## What and why\nA dark theme\n'))
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(calls.filter((call) => call.name === 'create')).toHaveLength(1)
  })

  it('says what sending starts: a plan, its cost, and where to approve it', async () => {
    await show()
    expect(text('factory-create')).toContain('送ると工場が計画を作ります（ここから費用がかかります）。')
    expect(text('factory-create')).toContain('読んで承認してください。')
  })

  it('says the factory is not running instead of waiting on, with the way to its status, and goes back to waiting once it runs', async () => {
    vi.useFakeTimers()
    const status = example<FactoryStatus>('status.json')
    status.alive = false
    const { onStatus } = await show({ actions: async () => example<ActionList>('actions.json'), status: async () => ({ ...status }) })
    type('title', 'A')
    type('body', 'A dark theme')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(text('factory-waiting')).toContain('工場が動いていません')
    expect(text('factory-waiting')).toContain('送った内容は預かっています。工場を起動すると続きが進みます。')
    expect(text('factory-waiting')).not.toContain('60 秒ごと')
    fireEvent.click(screen.getByTestId('factory-waiting-status'))
    expect(onStatus).toHaveBeenCalled()
    status.alive = true
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(text('factory-waiting')).toContain('工場が受け取るまで待っています')
    expect(screen.queryByTestId('factory-waiting-status')).toBeNull()
  })

  /** A factory that saw a role wait for a person before it started. */
  const asked = (over: Partial<FactoryStatus> = {}) => async () => ({ ...running(true), unattended_possible: false, approval_mode: 'auto', ...over })

  it('says before the button that Kiro Crew asks at every role start, apart from the approval, and where to read how to change it', async () => {
    const said = {
      ja: ['開始の許可が要ります（計画の承認とは別です）', 'ダッシュボードの Approvals に許可の問いを出します。', 'PR 1 本・画面なしの依頼で、少なくとも 10 回です。', 'ダッシュボードは開いたままにしてください。', 'その危険: README の「Let the roles start without asking」', '設定を変えたあとも、次の役が始まるまで、この注意は残ります。'],
      en: ['Permission to start is needed (this is not the plan approval)', 'Kiro Crew asks under Approvals in the dashboard.', 'A request with one pull request and no screen asks at least 10 times.', 'Keep the dashboard open.', 'and the risks: "Let the roles start without asking" in the README', 'If you change the setting, this note stays until the next role starts.'],
    }
    for (const lang of ['ja', 'en'] as const) {
      const { calls } = await show({ status: asked() }, lang)
      const note = screen.getByTestId('factory-create-start-note')
      for (const one of said[lang]) expect(note.textContent, one).toContain(one)
      expect(note.querySelector('a')?.getAttribute('href')).toBe('https://github.com/Sibakeny/agent-harness-kit#let-the-roles-start-without-asking')
      // Its name is in the README, beside what it opens on the whole machine.
      expect(note.textContent).not.toMatch(/auto_approve|approval_mode|hooks/)
      // A note, not an alarm: the page reads again every five seconds, and nothing is said aloud each time.
      expect([note.getAttribute('role'), note.getAttribute('aria-live'), note.getAttribute('data-tone')]).toEqual(['note', null, null])
      const button = screen.getByTestId('factory-create-send') as HTMLButtonElement
      expect(note.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(button.getAttribute('aria-describedby')).toBe(note.id)
      expect(button.disabled).toBe(false)
      // What is wrong with the form is said between the two, as near the button as before.
      await act(async () => void fireEvent.click(button))
      expect(note.compareDocumentPosition(screen.getByTestId('factory-create-missing')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      type('title', 'A')
      type('body', 'A dark theme')
      await act(async () => void fireEvent.click(button))
      expect(calls.filter((call) => call.name === 'create')).toHaveLength(1)
      cleanup()
    }
  })

  it('keeps that note under the box that waits, and not in it, since the first role asks right after', async () => {
    vi.useFakeTimers()
    let actions: ActionList = example<ActionList>('actions.json')
    await show({ status: asked(), actions: async () => actions })
    type('title', 'A')
    type('body', 'A dark theme')
    await act(async () => void fireEvent.click(screen.getByTestId('factory-create-send')))
    const under = (box: string) => {
      const note = screen.getByTestId('factory-create-start-note')
      expect(note.closest('[role="status"]')).toBeNull()
      expect(screen.getByTestId(box).compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    under('factory-waiting')
    actions = settledAs(true, 'taken')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    under('factory-settled')
  })

  it('leaves the note out unless a permission to start is known to be needed, and shows it beside "not running"', async () => {
    const unread = async () => Promise.reject(refusal(500, 'server_error', 'x'))
    for (const status of [asked({ unattended_possible: true }), asked({ unattended_possible: null }), asked({ approval_mode: 'interactive' }), unread]) {
      await show({ status })
      expect(screen.queryByTestId('factory-create-start-note')).toBeNull()
      expect(screen.getByTestId('factory-create-send').hasAttribute('aria-describedby')).toBe(false)
      cleanup()
    }
    await show({ status: asked({ alive: false, approval_mode: '' }) })
    expect(screen.getByTestId('factory-not-running')).toBeTruthy()
    expect(screen.getByTestId('factory-create-start-note')).toBeTruthy()
  })

  /** The heading of each group of the form, and how a screen reader names that group. */
  const groups = () => [...screen.getByTestId('factory-create-form').querySelectorAll('[role="group"][aria-labelledby]')].map((one) => [one.querySelector('h3')!.textContent, document.getElementById(one.getAttribute('aria-labelledby')!) === one.querySelector('h3')])
  /** The box in the bar that says what is wrong. */
  const messages = () => screen.getByTestId('factory-create-dock').querySelector<HTMLElement>('.ahk-dock-messages')!
  /** What a field is marked with, and the sentence that mark leads to. */
  const marksOf = (name: string) => [field(name).getAttribute('aria-invalid'), (field(name).getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent).join(' ')]
  const send = () => act(async () => void fireEvent.click(screen.getByTestId('factory-create-send')))

  it('is one card in two groups, with the button in the bar at its end, and names the repository once', async () => {
    for (const settings of [noRepo, async () => example<Settings>('settings.json')]) {
      await show({ settings, status: async () => running(false) })
      const form = screen.getByTestId('factory-create-form')
      const dock = screen.getByTestId('factory-create-dock')
      expect(form.matches('.ahk-screen-body > form.ahk-card')).toBe(true)
      expect(groups()).toEqual([['依頼の内容', true], ['対象のリポジトリ', true]])
      expect(form.lastElementChild).toBe(dock)
      expect(dock.contains(screen.getByTestId('factory-create-send'))).toBe(true)
      expect(screen.getByTestId('factory-create-send').getAttribute('type')).toBe('submit')
      expect(form.textContent!.split('対象のリポジトリ')).toHaveLength(2)
      // Its button leads to another page: inside the form it could send it.
      expect(form.contains(screen.getByTestId('factory-not-running'))).toBe(false)
      if (field('repo').tagName === 'INPUT') expect(screen.getByLabelText('対象のリポジトリ', { selector: 'input' })).toBe(field('repo'))
      cleanup()
    }
  })

  it('says in the bar what is wrong, moves the focus to that field and marks it, until it is typed in', async () => {
    await show({ settings: noRepo })
    // Nothing wrong yet: the box is there, empty, and no stop for Tab.
    expect([messages().childNodes.length, messages().hasAttribute('tabindex'), messages().hasAttribute('role')]).toEqual([0, false, false])
    const steps: [string, string, string, string][] = [
      ['title', '題名を書いてください。', 'title', 'A'],
      ['body', '見出しの下に、作りたい物を書いてください。', 'body', ' '],
      ['body', '本文を書いてください。', 'body', 'A dark theme'],
      ['repo', '対象のリポジトリを書いてください。', 'repo', 'me'],
      ['repo', 'リポジトリは owner/name の形で書いてください。URL や、名前だけでは送れません。', 'repo', 'me/app'],
    ]
    for (const [name, said, typed, value] of steps) {
      screen.getByTestId('factory-create-send').focus()
      await send()
      expect(messages().contains(screen.getByTestId('factory-create-missing')), said).toBe(true)
      expect([messages().tabIndex, messages().getAttribute('role'), messages().getAttribute('aria-label')]).toEqual([0, 'group', 'フォームの知らせ'])
      expect(document.activeElement, said).toBe(field(name))
      expect(marksOf(name)).toEqual(['true', said])
      expect(screen.getByTestId('factory-create-form').querySelectorAll('[aria-invalid]')).toHaveLength(1)
      type(typed, value)
      expect(marksOf(name)).toEqual([null, ''])
      expect(text('factory-create-missing')).toBe(said) // still there to read while it is being put right
    }
    await send()
    expect(screen.getByTestId('factory-waiting')).toBeTruthy()
  })

  it('goes to the body when it is too big, and marks it for as long as it is', async () => {
    await show()
    type('title', 'A')
    type('body', '費'.repeat(22000))
    expect(messages().contains(screen.getByTestId('factory-create-too-big'))).toBe(true)
    screen.getByTestId('factory-create-send').focus()
    await send()
    expect(document.activeElement).toBe(field('body'))
    expect(marksOf('body')).toEqual(['true', text('factory-create-too-big')])
    type('body', '費')
    expect(marksOf('body')).toEqual([null, ''])
    expect(messages().childNodes).toHaveLength(0)
  })

  it('says in the bar that the backend refused, and leaves the focus and the fields as they are', async () => {
    await show({ create: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    type('title', 'A')
    type('body', 'A dark theme')
    const button = screen.getByTestId('factory-create-send')
    button.focus()
    await send()
    expect(messages().contains(screen.getByTestId('factory-create-error'))).toBe(true)
    expect(document.activeElement).toBe(button)
    expect(screen.getByTestId('factory-create-form').querySelector('[aria-invalid]')).toBeNull()
  })

  it('moves the focus to the card that waits once it is sent, but not from where someone has moved on to', async () => {
    for (const away of [false, true]) {
      let accept!: () => void
      const { client } = fakeFactory()
      await show({ create: (body) => new Promise((done) => (accept = () => void client.create(body).then(done))) })
      const elsewhere = document.body.appendChild(document.createElement('button'))
      type('title', 'A')
      type('body', 'A dark theme')
      screen.getByTestId('factory-create-send').focus()
      await send()
      if (away) elsewhere.focus()
      await act(async () => accept())
      const card = screen.getByTestId('factory-waiting').closest('.ahk-card')
      expect(card!.getAttribute('tabindex')).toBe('-1')
      expect(document.activeElement).toBe(away ? elsewhere : card)
      elsewhere.remove()
      cleanup()
    }
  })

  it('sends once, also when Enter is pressed in a field while it is being sent', async () => {
    const { calls } = await show({ create: () => new Promise(() => undefined) })
    type('title', 'A')
    type('body', 'A dark theme')
    for (let press = 0; press < 3; press += 1) await act(async () => void fireEvent.submit(screen.getByTestId('factory-create-form')))
    expect(text('factory-create-send')).toBe('送っています')
    expect(calls.filter((call) => call.name === 'create')).toHaveLength(1)
  })

  it('waits as before when whether the factory runs cannot be read', async () => {
    await show({ actions: async () => example<ActionList>('actions.json'), status: async () => Promise.reject(refusal(500, 'server_error', 'x')) })
    type('title', 'A')
    type('body', 'A dark theme')
    await act(async () => {
      fireEvent.click(screen.getByTestId('factory-create-send'))
    })
    expect(text('factory-waiting')).toContain('工場が受け取るまで待っています')
  })
})
