import { render, screen } from '@testing-library/react'
import type { CSSProperties } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import App from '../src/App'
import { FACTORY_STYLES } from '../src/factory/styles'
import { STYLES } from '../src/styles'
import { SURFACES } from '../src/surface'
import { fakeBackend, setApi } from './sample-app'

type Rgb = [number, number, number]
type Colours = Record<string, string>

// The dashboard's own values for its `light` and `dark` themes. Each is tried with both of their reds.
const LIGHT: Colours = { '--bg': '#fafafa', '--card': '#ffffff', '--bg-elevated': '#ffffff', '--text': '#3f3f46', '--text-strong': '#18181b', '--muted': '#6d6d75', '--ok': '#16a34a' }
const DARK: Colours = { '--bg': '#12141a', '--card': '#181b22', '--bg-elevated': '#1a1d25', '--text': '#e4e4e7', '--text-strong': '#fafafa', '--muted': '#909098', '--ok': '#22c55e' }
const REDS = ['#dc2626', '#ef4444']

/** What stands between the braces of the rule with exactly this selector. */
function rule(css: string, selector: string): string {
  const line = css.split('\n').find((one) => one.startsWith(`${selector} {`))
  if (!line) throw new Error(`no rule for ${selector}`)
  return line.slice(selector.length + 2, line.lastIndexOf('}'))
}

const declared = (body: string): Colours => Object.fromEntries([...body.matchAll(/([\w-]+): ([^;]+);/g)].map(([, name, value]) => [name, value]))

/** The two arguments of a CSS function, split at its first comma that is in no inner brackets. */
function halves(inside: string): [string, string] {
  let depth = 0
  for (let at = 0; at < inside.length; at += 1) {
    if (inside[at] === '(') depth += 1
    if (inside[at] === ')') depth -= 1
    if (inside[at] === ',' && !depth) return [inside.slice(0, at).trim(), inside.slice(at + 1).trim()]
  }
  return [inside.trim(), '']
}

/** The colour a browser makes of a hex value, a `var()` or a `color-mix(in srgb, …)`, so that the CSS itself is measured. */
function colour(value: string, of: Colours): Rgb {
  if (/^#[0-9a-f]{6}$/.test(value)) return [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16)) as Rgb
  if (value.startsWith('var(')) {
    const [name, instead] = halves(value.slice(4, -1))
    return colour(of[name] ?? instead, of)
  }
  const mixed = /^color-mix\(in srgb, (.*)\)$/.exec(value)
  if (!mixed) throw new Error(`not a colour: ${value}`)
  const [first, second] = halves(mixed[1])
  const [, one, percent] = /^(.*) (\d+)%$/.exec(first)!
  const [a, b, share] = [colour(one, of), colour(second, of), Number(percent) / 100]
  return a.map((part, at) => part * share + b[at] * (1 - share)) as Rgb
}

function contrast(one: Rgb, other: Rgb): number {
  const light = (rgb: Rgb) => {
    const [r, g, b] = rgb.map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [high, low] = [light(one), light(other)].sort((a, b) => b - a)
  return (high + 0.05) / (low + 0.05)
}

const RULES = { light: '.ahk-root', dark: '[data-theme="dark"] .ahk-root' } as const

describe('the surfaces', () => {
  const same = (theme: Colours, value: string) => ({ ...theme, '--bg': value, '--card': value, '--bg-elevated': value })
  const { '--card': _none, ...cardless } = LIGHT
  const themes: [string, keyof typeof RULES, Colours][] = [
    ['light', 'light', LIGHT],
    ['light, every background the same', 'light', same(LIGHT, '#ffffff')],
    ['light, without --card', 'light', cardless],
    ['dark', 'dark', DARK],
    ['dark, every background the same', 'dark', same(DARK, '#12141a')],
    // A dark theme of another name, every background the same: it takes the light rule.
    ['a dark theme with a name of its own', 'light', same(DARK, '#12141a')],
  ]

  it.each(themes)('are told apart, and so are the inputs and the texts on them: %s', (_name, rules, theme) => {
    for (const red of REDS) {
      const all: Colours = { ...theme, '--danger': red, ...declared(rule(SURFACES, RULES[rules])) }
      const of = (name: string) => colour(`var(${name})`, all)
      const [ground, card, inset] = [of('--ahk-ground'), of('--ahk-card'), of('--ahk-inset')]
      expect(contrast(ground, card), 'ground and card').toBeGreaterThanOrEqual(1.07)
      expect(contrast(card, inset), 'card and inset').toBeGreaterThanOrEqual(1.05)
      for (const [name, surface] of Object.entries({ ground, card, inset })) {
        expect(contrast(of('--ahk-line'), surface), `line on ${name}`).toBeGreaterThan(1.2)
        expect(contrast(of('--ahk-field-line'), surface), `field line on ${name}`).toBeGreaterThanOrEqual(3)
        for (const text of ['--text', '--text-strong', '--ahk-quiet', '--ahk-good', '--ahk-bad']) {
          expect(contrast(of(text), surface), `${text} on ${name}`).toBeGreaterThanOrEqual(4.5)
        }
      }
      // The warnings on a ground with some red in it.
      for (const selector of ['.ahk-f-state[data-tone="warn"]', '.ahk-f-attention', '.ahk-f-row[data-attention="true"] td']) {
        const behind = colour(declared(rule(FACTORY_STYLES, selector)).background, all)
        expect(contrast(of('--ahk-bad'), behind), selector).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('take every colour they use from the table, in light and in dark, and no background from the theme', () => {
    expect(STYLES.startsWith(SURFACES)).toBe(true)
    const own = STYLES.slice(SURFACES.length)
    const [light, dark] = [RULES.light, RULES.dark].map((selector) => Object.keys(declared(rule(SURFACES, selector))))
    expect(dark).toEqual(light)
    for (const css of [own, FACTORY_STYLES]) {
      const used = new Set([...css.matchAll(/var\((--ahk-[\w-]+)/g)].map(([, name]) => name))
      expect(used.size).toBeGreaterThan(5)
      expect([...used].filter((name) => !light.includes(name))).toEqual([])
      expect(css).not.toMatch(/var\(--(bg|card)\b/) // --bg, --bg-elevated, --bg-hover, --card, --card-fg
    }
    expect(STYLES).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
  })
})

describe('the page', () => {
  afterEach(() => {
    delete document.documentElement.dataset.theme
  })

  it('stands whole inside the element that holds the colours, in light and in dark', async () => {
    const { api } = fakeBackend()
    setApi(api)
    const { container } = render(<App />)
    const root = container.firstElementChild!
    expect(root.className).toBe('ahk-root')
    expect([root.getAttribute('role'), root.getAttribute('tabindex')]).toEqual([null, null])
    expect(root.contains(screen.getByRole('banner'))).toBe(true)
    expect([...document.querySelectorAll('.ahk-page')].map((page) => page.closest('.ahk-root'))).toEqual([root])
    expect(root.matches(RULES.light)).toBe(true)
    expect(root.matches(RULES.dark)).toBe(false)
    document.documentElement.dataset.theme = 'dark'
    expect(root.matches(RULES.dark)).toBe(true)
    await screen.findByTestId('agent-table')
  })

  it('never lays a surface on its own colour, and draws a line around each', () => {
    // One plain value for each colour, so that what is read back says which of them a surface has.
    const plain = { '--ahk-card': 'rgb(1, 1, 1)', '--ahk-inset': 'rgb(2, 2, 2)', '--ahk-line': 'rgb(3, 3, 3)', '--danger': 'rgb(4, 4, 4)' }
    render(
      <div className="ahk-page" style={plain as CSSProperties}>
        <style>{STYLES}</style>
        <p className="ahk-notice" data-tone="error" data-testid="on-ground" />
        <div className="ahk-card" data-testid="card">
          <p className="ahk-notice" data-tone="error" data-testid="in-card" />
          <pre className="ahk-pre" data-testid="pre" />
          <aside className="ahk-card ahk-inset" data-testid="aside" />
          <details className="ahk-planfile" data-testid="planfile">
            <pre className="ahk-pre" data-testid="pre-inside" />
          </details>
        </div>
      </div>,
    )
    const style = (id: string) => getComputedStyle(screen.getByTestId(id))
    for (const id of ['on-ground', 'card', 'pre-inside']) expect(style(id).backgroundColor, id).toBe(plain['--ahk-card'])
    for (const id of ['in-card', 'pre', 'aside', 'planfile']) expect(style(id).backgroundColor, id).toBe(plain['--ahk-inset'])
    for (const id of ['card', 'pre', 'pre-inside', 'aside', 'planfile']) expect(style(id).borderTopColor, id).toBe(plain['--ahk-line'])
    for (const id of ['on-ground', 'in-card']) expect(style(id).borderTopColor, id).toBe(plain['--danger'])
    for (const id of ['on-ground', 'card', 'in-card', 'pre', 'pre-inside', 'aside', 'planfile']) expect([style(id).borderTopStyle, style(id).borderTopWidth], id).toEqual(['solid', '1px'])
  })
})
