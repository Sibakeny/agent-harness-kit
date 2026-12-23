// The colours of the app's surfaces: the ground of the page, the cards on it,
// what lies inside a card, the inputs, and the quiet, good and bad texts.
//
// A theme may give all its background variables the same value, or values too
// close to tell apart. The surfaces are therefore not taken from several of
// them: all start from ONE background and take a little of the text's colour,
// each a different share. The shares are in one table, `SHARES`; the CSS is
// made from it, and `test/surface.test.tsx` works the contrasts out of that CSS.
// A contrast that is too low on a real theme is put right in the table only.

const TEXT = 'var(--text-strong, var(--text))'

/**
 * `base` is the background the surfaces start from; every number is the share of the text's colour, in percent.
 * `dark` is for the theme of that name. The dashboard's other dark themes are named `kiro-dark` and the like and take `light`:
 * there the ground is lighter than a card, and the surfaces are as far apart. So `bad` and `fieldLine` of `light` serve both.
 */
export const SHARES = {
  light: { base: 'var(--card, var(--bg))', ground: 6, card: 0, inset: 4, line: 18, fieldLine: 60, quiet: 30, good: 40, bad: 40 },
  // The ground is the darkest surface here, and a card is lighter than it.
  dark: { base: 'var(--bg)', ground: 0, card: 7, inset: 12, line: 22, fieldLine: 50, quiet: 30, good: 40, bad: 40 },
} as const

const mix = (share: number, into: string) => (share ? `color-mix(in srgb, ${TEXT} ${share}%, ${into})` : into)

const colours = ({ base, ...share }: (typeof SHARES)[keyof typeof SHARES]) =>
  Object.entries({
    '--ahk-ground': mix(share.ground, base),
    '--ahk-card': mix(share.card, base),
    '--ahk-inset': mix(share.inset, base),
    '--ahk-line': mix(share.line, base),
    '--ahk-field': 'var(--ahk-ground)',
    '--ahk-field-line': mix(share.fieldLine, base),
    '--ahk-quiet': mix(share.quiet, 'var(--muted)'),
    '--ahk-good': mix(share.good, 'var(--ok, var(--text))'),
    '--ahk-bad': mix(share.bad, 'var(--danger)'),
  })
    .map(([name, value]) => `${name}: ${value};`)
    .join(' ')

/** The rules that define every `--ahk-*` colour, on the element `App` draws around the whole page. */
export const SURFACES = `
.ahk-root { ${colours(SHARES.light)} }
[data-theme="dark"] .ahk-root { ${colours(SHARES.dark)} }
`
