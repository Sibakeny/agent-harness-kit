#!/usr/bin/env node
// Drive a headless Chromium over the Chrome DevTools Protocol. Node 22 or newer, no npm dependency.
//
//   node qa/preview/browser.mjs shots <base url> <out dir> [--lang en|ja] [--width 1280] [--height 900] [--scale 1] [--views a,b,c] [--profile <dir>]
//       Opens every view of the app, light and dark, and writes <view>-<theme>.png into the folder, plus errors.txt
//       with every page error, console error and failed load. Exits 1 when there was one, or a view could not be reached.
//   node qa/preview/browser.mjs eval <url> <javascript> [--shot <file.png>] [--profile <dir>] [--width 1280] [--height 900] [--lang en|ja]
//       Opens the page, waits until it is drawn, evaluates the expression (a promise is awaited) and prints the value.
//       `--shot` writes a picture of the page as it is after the expression ran.
//   node qa/preview/browser.mjs which
//       Prints the browser it would use.
//
// The browser is `AHK_QA_BROWSER` when set (it has to name a file); else Playwright's cached chromium headless shell
// under ~/Library/Caches/ms-playwright or ~/.cache/ms-playwright; else Google Chrome, Chromium or Microsoft Edge in
// the usual places. With none of them it says so on one line and exits 2. A run uses a profile folder made in the
// system's temporary folder and removed at the end, unless `--profile <dir>` names one to use and keep: then the
// page's storage (the remembered project, for one) carries over from one call to the next. The time zone is UTC,
// and nothing but the addresses given is opened.
//
// As a module: `import { open, findBrowser } from './browser.mjs'`; the commands run only when this file is the program.

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const testid = (id) => `[data-testid="${id}"]`
const has = (id) => `!!document.querySelector('${testid(id)}')`
const click = (id) => `document.querySelector('${testid(id)}').click()`
const hasAny = (prefix) => `!!document.querySelector('[data-testid^="${prefix}"]')`
/** A click that bubbles, for an SVG shape without `click()`. */
const clickEvent = (selector) => `document.querySelector('${selector}').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))`
const pressable = (id) => `(() => { const b = document.querySelector('${testid(id)}'); return !!b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' })()`

// The two requests the preview's record holds in these states (qa/preview/serve.py, from tests/fixtures/factory/api/requests.json),
// and the QA run of pull request #7, which was reported READY (from tests/factory_sample.py).
const WAITING = 'req-0123456789ac'
const STOPPED = 'req-00000000cafe'
const READY = 'qa-e81f4494ea4f'

/** Every view: what to press from a fresh page, in order, and what must be there before the picture. The factory's views follow its nav: the list and what opens from it, then each page in turn. */
const VIEWS = {
  now: [
    ['wait', `document.querySelectorAll('${testid('live-node')}').length > 0`],
    ['do', clickEvent(testid('live-node'))],
    ['wait', `(document.querySelector('${testid('live-detail')}')?.textContent ?? '').trim().length > 0`],
  ],
  factory: [['do', click('tab-factory')], ['wait', has('factory-table')], ['wait', hasAny('factory-row-')]],
  'factory-detail': [['do', click('tab-factory')], ['wait', has(`factory-open-${WAITING}`)], ['do', click(`factory-open-${WAITING}`)], ['wait', has('factory-detail-approve')]],
  'factory-attention': [['do', click('tab-factory')], ['wait', has(`factory-open-${STOPPED}`)], ['do', click(`factory-open-${STOPPED}`)], ['wait', has('factory-detail-attention')]],
  'factory-create': [['do', click('tab-factory')], ['wait', has('factory-page-create')], ['do', click('factory-page-create')], ['wait', has('factory-create-form')]],
  'factory-qa': [['do', click('tab-factory')], ['wait', has('factory-page-qa')], ['do', click('factory-page-qa')], ['wait', has('factory-qa-table')], ['wait', hasAny('factory-qa-row-')]],
  'factory-qa-detail': [['do', click('tab-factory')], ['wait', has('factory-page-qa')], ['do', click('factory-page-qa')], ['wait', has(`factory-qa-open-${READY}`)], ['do', click(`factory-qa-open-${READY}`)], ['wait', has('factory-qa-detail-stages')], ['wait', `document.querySelector('${testid('factory-qa-text-report')}')?.dataset.state === 'recorded'`]],
  'factory-settings': [['do', click('tab-factory')], ['wait', has('factory-page-settings')], ['do', click('factory-page-settings')], ['wait', has('factory-settings-form')], ['wait', has('factory-settings-save')]],
  'factory-status': [['do', click('tab-factory')], ['wait', has('factory-page-status')], ['do', click('factory-page-status')], ['wait', has('factory-status-alive')]],
  agents: [['do', click('tab-agents')], ['wait', has('agent-table')], ['wait', has('agent-open-ahk-developer')], ['do', click('agent-open-ahk-developer')], ['wait', has('agent-detail')]],
  'agent-edit': [['do', click('tab-agents')], ['wait', has('agent-open-ahk-developer')], ['do', click('agent-open-ahk-developer')], ['wait', has('agent-edit')], ['do', click('agent-edit')], ['wait', has('agent-form')]],
  spend: [['do', click('tab-spend')], ['wait', has('spend-table')], ['do', `document.querySelector('[data-testid^="spend-row-"] summary')?.click()`], ['wait', `!!document.querySelector('[data-testid^="spend-row-"] details[open]')`]],
  kit: [['do', click('tab-kit')], ['wait', has('kit-row-ahk-developer')], ['wait', has('kit-select-missing')], ['do', click('kit-select-missing')], ['wait', pressable('kit-install')]],
  install: [['do', click('tab-kit')], ['wait', has('kit-select-missing')], ['do', click('kit-select-missing')], ['wait', pressable('kit-install')], ['do', click('kit-see-files')], ['wait', hasAny('kit-plan-')]],
}

// Pictures stand still: no ring, no flow, no blinking caret. Added to the page, never to the served files.
const STILL = `(() => { if (!document.getElementById('ahk-qa-still')) { const s = document.createElement('style'); s.id = 'ahk-qa-still'; s.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }'; document.head.appendChild(s) } })()`
const SETTLE = `new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 50))))`

/** The browser binary to use, or null. `AHK_QA_BROWSER` has to name a file; set to a path that is not there, it counts as none. */
export function findBrowser() {
  if (process.env.AHK_QA_BROWSER) return existsSync(process.env.AHK_QA_BROWSER) ? process.env.AHK_QA_BROWSER : null
  const home = homedir()
  const newest = (names, pattern) => names.filter((name) => pattern.test(name)).sort((a, b) => Number(b.match(/\d+/)[0]) - Number(a.match(/\d+/)[0]))
  for (const cache of [join(home, 'Library', 'Caches', 'ms-playwright'), join(home, '.cache', 'ms-playwright')]) {
    if (!existsSync(cache)) continue
    const names = readdirSync(cache)
    for (const folder of newest(names, /^chromium_headless_shell-\d+$/)) {
      for (const inner of readdirSync(join(cache, folder))) {
        const candidate = join(cache, folder, inner, 'chrome-headless-shell')
        if (existsSync(candidate)) return candidate
      }
    }
    for (const folder of newest(names, /^chromium-\d+$/)) {
      for (const inner of ['chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-linux/chrome']) {
        const candidate = join(cache, folder, inner)
        if (existsSync(candidate)) return candidate
      }
    }
  }
  const usual =
    process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/snap/bin/chromium']
  for (const candidate of usual) if (existsSync(candidate)) return candidate
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
    for (const folder of (process.env.PATH ?? '').split(delimiter)) if (folder && existsSync(join(folder, name))) return join(folder, name)
  }
  return null
}

/** The one line said when there is no browser. */
function noBrowser() {
  return process.env.AHK_QA_BROWSER
    ? `AHK_QA_BROWSER names no file: ${process.env.AHK_QA_BROWSER}`
    : "no browser found: set AHK_QA_BROWSER to a Chrome, Chromium or Edge binary, or install Playwright's chromium"
}

/** Start the browser and open its first page over the protocol. */
export async function open({ width = 1280, height = 900, scale = 1, lang = 'en', profile = '' } = {}) {
  const binary = findBrowser()
  if (!binary) {
    console.error(noBrowser())
    process.exit(2)
  }
  const keepProfile = Boolean(profile)
  if (keepProfile) mkdirSync(profile, { recursive: true })
  else profile = mkdtempSync(join(tmpdir(), 'ahk-qa-profile-'))
  const dropProfile = () => {
    if (!keepProfile) rmSync(profile, { recursive: true, force: true })
  }
  const flags = [
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    '--hide-scrollbars',
    '--no-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--force-color-profile=srgb',
    `--lang=${lang === 'ja' ? 'ja' : 'en-US'}`,
  ]
  if (!/headless/i.test(binary)) flags.push('--headless=new')
  flags.push('about:blank')
  const child = spawn(binary, flags, { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, TZ: 'UTC' } })
  let socket
  try {
    const endpoint = await new Promise((resolve, reject) => {
      let said = ''
      const timer = setTimeout(() => reject(new Error('the browser did not listen within 20 seconds')), 20000)
      const done = (settle) => (value) => {
        clearTimeout(timer)
        settle(value)
      }
      child.stderr.on('data', (chunk) => {
        said += chunk
        const found = said.match(/ws:\/\/([^/\s]+)\//)
        if (found) done(resolve)(`http://${found[1]}`)
      })
      child.on('error', (error) => done(reject)(new Error(`the browser could not be started: ${error.message}`)))
      child.on('exit', () => done(reject)(new Error(`the browser ended before it listened: ${said.trim()}`)))
    })
    let targets = await (await fetch(`${endpoint}/json`)).json()
    if (!targets.some((target) => target.type === 'page')) {
      await fetch(`${endpoint}/json/new?about:blank`, { method: 'PUT' })
      targets = await (await fetch(`${endpoint}/json`)).json()
    }
    const page = targets.find((target) => target.type === 'page')
    socket = new WebSocket(page.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      socket.onopen = resolve
      socket.onerror = () => reject(new Error('could not connect to the browser'))
    })
  } catch (error) {
    if (child.exitCode === null) child.kill()
    dropProfile()
    throw error
  }
  let next = 0
  const waiting = new Map()
  const errors = []
  let where = ''
  const note = (text) => errors.push(`${where ? `${where}: ` : ''}${text}`)
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data)
    if (message.id) {
      const [resolve, reject] = waiting.get(message.id)
      waiting.delete(message.id)
      message.error ? reject(new Error(message.error.message)) : resolve(message.result)
    } else if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails
      note(`page error: ${details.exception?.description ?? details.text}`)
    } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      note(`console.error: ${message.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ')}`)
    } else if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      const entry = message.params.entry
      note(`${entry.source}: ${entry.text}${entry.url ? ` (${entry.url})` : ''}`)
    }
  }
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      waiting.set(++next, [resolve, reject])
      socket.send(JSON.stringify({ id: next, method, params }))
    })
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Log.enable')
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false })
  await send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' })
  const js = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? 'the expression threw')
    return result.result.value
  }
  const until = async (expression, ms = 20000) => {
    const started = Date.now()
    for (;;) {
      try {
        if (await js(expression)) return
      } catch {
        // not there yet
      }
      if (Date.now() - started > ms) throw new Error(`timed out waiting for: ${expression}`)
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
  return {
    errors,
    js,
    until,
    send,
    at(name) {
      where = name
    },
    async go(url) {
      await send('Page.navigate', { url })
      await until(`document.readyState === 'complete'`)
    },
    /** A picture of the page, still: animations off, then two frames to settle. */
    async shot(file) {
      await js(STILL)
      await js(SETTLE)
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, Buffer.from(data, 'base64'))
    },
    async close() {
      socket.close()
      child.kill()
      await new Promise((resolve) => {
        child.once('exit', resolve)
        setTimeout(resolve, 5000)
      })
      dropProfile()
    },
  }
}

function options(argv) {
  const named = { lang: 'en', width: 1280, height: 900, scale: 1, views: '', profile: '', shot: '' }
  const plain = []
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg.startsWith('--') && arg.slice(2) in named) named[arg.slice(2)] = argv[++index] ?? ''
    else plain.push(arg)
  }
  for (const key of ['width', 'height', 'scale']) named[key] = Number(named[key])
  return { ...named, plain }
}

/** The whole app is drawn: the nav, and the count beside the factory, which comes with the first poll. */
async function drawn(browser) {
  await browser.until(has('tab-live'))
  await browser.until(has('tab-factory-waiting'), 20000)
  await browser.js('document.fonts.ready')
}

async function shots(argv) {
  const { lang, width, height, scale, views, profile, plain } = options(argv)
  const [base, out] = plain
  if (!base || !out) {
    console.error('usage: browser.mjs shots <base url> <out dir> [--lang en|ja] [--width 1280] [--height 900] [--scale 1] [--views a,b,c] [--profile <dir>]')
    return 2
  }
  const chosen = views ? views.split(',') : Object.keys(VIEWS)
  for (const name of chosen) if (!VIEWS[name]) {
    console.error(`no view named ${name}; there are: ${Object.keys(VIEWS).join(', ')}`)
    return 2
  }
  mkdirSync(out, { recursive: true })
  const browser = await open({ width, height, scale, lang, profile })
  const address = `${base.replace(/\/+$/, '')}/?theme=light&lang=${lang}`
  let failed = 0
  try {
    for (const name of chosen) {
      browser.at(name)
      try {
        await browser.go(address)
        await drawn(browser)
        for (const [kind, expression] of VIEWS[name]) {
          if (kind === 'do') await browser.js(expression)
          else await browser.until(expression)
        }
        await browser.js(STILL)
        await browser.js(SETTLE)
        // The same picture every time: the page at its top, nothing focused, every field at its start, the mouse out of the way.
        if (name !== 'install') await browser.js(`document.querySelector('.ahk-page')?.scrollTo(0, 0)`)
        else await browser.js(`document.querySelector('[data-testid^="kit-plan-"]')?.scrollIntoView({ block: 'start' })`)
        await browser.js(`document.activeElement?.blur(); for (const field of document.querySelectorAll('input')) field.scrollLeft = 0`)
        await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: height - 1 })
        const words = await browser.js('document.body.innerText')
        await browser.shot(join(out, `${name}-light.png`))
        await browser.js(`document.documentElement.dataset.theme = 'dark'`)
        await browser.shot(join(out, `${name}-dark.png`))
        if ((await browser.js('document.body.innerText')) !== words) browser.errors.push(`${name}: the words differ between light and dark`)
        console.log(`${name}: ok`)
      } catch (error) {
        failed += 1
        browser.errors.push(`${name}: not reached: ${error.message}`)
        console.log(`${name}: FAILED (${error.message})`)
        try {
          await browser.shot(join(out, `${name}-failed.png`))
        } catch {
          // the page may be gone
        }
      }
    }
  } finally {
    browser.at('')
    writeFileSync(join(out, 'errors.txt'), browser.errors.length ? `${browser.errors.join('\n')}\n` : '')
    await browser.close()
  }
  console.log(`${chosen.length - failed} of ${chosen.length} views, ${browser.errors.length} error line(s) in ${join(out, 'errors.txt')}`)
  return browser.errors.length ? 1 : 0
}

async function evaluate(argv) {
  const { lang, width, height, scale, profile, shot, plain } = options(argv)
  const [url, expression] = plain
  if (!url || !expression) {
    console.error('usage: browser.mjs eval <url> <javascript> [--shot <file.png>] [--profile <dir>] [--width 1280] [--height 900] [--lang en|ja]')
    return 2
  }
  const browser = await open({ width, height, scale, lang, profile })
  try {
    await browser.go(url)
    // The app, when it is the app: give it the time to draw; another page only has to be loaded.
    if (await browser.js(`!!document.querySelector('#root')`)) {
      try {
        await drawn(browser)
      } catch {
        // a page that never draws the nav is still something to look at
      }
    }
    let value
    try {
      value = await browser.js(expression)
    } catch (error) {
      console.error(`the expression failed: ${error.message}`)
      if (shot) await browser.shot(shot).catch(() => {})
      if (browser.errors.length) console.error(browser.errors.join('\n'))
      return 1
    }
    if (shot) await browser.shot(shot)
    console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2))
    if (browser.errors.length) console.error(browser.errors.join('\n'))
    return 0
  } finally {
    await browser.close()
  }
}

// The commands, only when this file is the program and not an import.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...rest] = process.argv.slice(2)
  if (command === 'shots') process.exit(await shots(rest))
  else if (command === 'eval') process.exit(await evaluate(rest))
  else if (command === 'which') {
    const found = findBrowser()
    console.log(found ?? noBrowser())
    process.exit(found ? 0 : 2)
  } else {
    console.error('usage: browser.mjs shots <base url> <out dir> | eval <url> <javascript> | which')
    process.exit(2)
  }
}
