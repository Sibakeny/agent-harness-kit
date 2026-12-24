// A small mark that stands before an agent's name wherever one is listed: two letters of the name on a tint. The same
// name has the same letters and the same tint on every view, so an agent is found again by its look.
//
// It says nothing the name beside it does not say. The letters are therefore drawn by the style sheet from an attribute
// (`content: attr(data-initials)`): they are no text of the page, a screen reader skips the mark, and what a row says
// stays the name alone.

/** How many tints there are (`.ahk-avatar[data-tint="…"]` in styles.ts). */
export const TINTS = 6

/** The letters of a name: the first of its first two parts, without the kit's `ahk-` in front. One part gives its first two. */
export function initials(name: string): string {
  const parts = name
    .replace(/^ahk-/, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  if (!parts.length) return ''
  const letters = parts.length > 1 ? [...parts[0]][0] + [...parts[1]][0] : [...parts[0]].slice(0, 2).join('')
  return letters.toUpperCase()
}

/** Which tint a name has: a number from 0 to `TINTS - 1` that depends on nothing but the name. */
export function tintOf(name: string): number {
  let sum = 0
  for (const letter of name) sum = (sum * 31 + letter.codePointAt(0)!) % 9973
  return sum % TINTS
}

/** The tint of a name's mark, and none for a name that has no letters to show. */
export function tint(name: string): number | undefined {
  return initials(name) ? tintOf(name) : undefined
}

export interface AvatarProps {
  name: string
  /** `small` fits in a line of text; `large` stands beside a heading. */
  size?: 'small' | 'large'
}

export function Avatar({ name, size }: AvatarProps) {
  // A name of no letters (Kiro Crew's own work has none) gets a mark without letters, in no tint.
  return <span className="ahk-avatar" data-initials={initials(name)} data-tint={tint(name)} data-size={size} aria-hidden="true" />
}
