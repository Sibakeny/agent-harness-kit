// Text from outside, made safe to look at. An issue is written by anybody, and a plan is written from it: a character
// that is drawn as nothing can carry an order the person never sees, and one that turns the direction of text can make
// `docs/<U+202E>dm.etov` read as `docs/vote.md`. Each is replaced by a mark a person can see, such as `[U+202E]`. Only
// what is drawn changes: hashes and everything that is sent keep the text as it came.
//
// This is the one place that says which characters are marked, and which are left alone. The second list is short on
// purpose: every exception is a way to hide something, and a mark too many stops nobody. So the variant of a kanji in a
// name, or a joiner inside a Persian word, does get a mark.
//
// What is left, and looks the same with or without it: one or two blanks at the end of a line, U+00A0 for the blank
// between two words, a Windows line end among others, the look of an emoji (there or not) and a joiner between two emoji.
// Each says a few bits at most, but a long text has a place for one at every word and line, so an order in a code that its
// reader knows still fits in. The marks stop what a reader takes in as plain text, not every code.
//
// Fewer than 200 blanks between two words get no mark. The whole texts draw each of them (`break-spaces` in styles.ts), so
// many are a wide gap; a run that only fills the rest of a line, with a word behind it too long for that line, still looks
// like a line end. A title or a table draws such a run as one blank.

/** Marked: what Unicode says is drawn as nothing (zero widths, joiners, tags, variation selectors, fillers, and every mark that turns direction), every other character that is there for a program and not for a reader, numbers that are no character yet, control characters, the blanks that plain writing has no need of, and U+1878, a Mongolian letter that many machines have no shape for and draw as nothing. */
const UNSEEN = String.raw`[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cn}\0-\x08\x0B-\x1F\x7F-\x9F\u1680\u1878\u2000-\u200A\u2028\u2029\u202F\u205F\u2800\uFFFC]`

/** Left alone, each only in its one place, and never a second one behind the first. The tags of the three flags are allowed letter for letter, so they can say nothing else. */
const ORDINARY = [
  // The first half of a Windows line end.
  String.raw`\r(?=\n)`,
  // An emoji in its colours, and the digits in a box.
  String.raw`(?<=\p{Extended_Pictographic})\uFE0F`,
  String.raw`(?<=[0-9#*])\uFE0F(?=\u20E3)`,
  // Emoji joined into one, such as a family.
  String.raw`(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}]\uFE0F?)\u200D(?=\p{Extended_Pictographic})`,
  // The flags of England, Scotland and Wales.
  String.raw`(?<=\u{1F3F4})\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}`,
].join('|')

/**
 * Three or more blanks where a line ends: one or two are how Markdown breaks a line. Elsewhere 200 or more: no plain text
 * has so many, and a browser takes minutes to draw 900,000 tabs in a row. It starts only where the blanks
 * do, so that a long run is gone through once.
 */
const BLANK = String.raw`[ \t\u00A0\u3000]`
const RUN = String.raw`(?<!${BLANK})(${BLANK}{3,}(?=\r?\n|$)|${BLANK}{200,})`

// The look ahead comes first, so that a long text is passed over quickly.
const FOUND = new RegExp(`${RUN}|(?=${UNSEEN})(?:${ORDINARY}|(${UNSEEN}))`, 'gu')

/** A text, or every text in an answer, with its marks, and how many there are. A run of blanks is one mark, `[blank x448]`. */
export function marked<T>(value: T): { value: T; hidden: number } {
  let hidden = 0
  const walk = (one: unknown): unknown => {
    if (typeof one === 'string') {
      return one.replace(FOUND, (found: string, blanks?: string, unseen?: string) => {
        if (blanks === undefined && unseen === undefined) return found
        hidden += 1
        if (blanks !== undefined) return `[blank x${blanks.length}]`
        return `[U+${unseen!.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}]`
      })
    }
    if (Array.isArray(one)) return one.map(walk)
    if (one && typeof one === 'object') return Object.fromEntries(Object.entries(one).map(([key, inner]) => [key, walk(inner)]))
    return one
  }
  return { value: walk(value) as T, hidden }
}
