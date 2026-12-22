// Text from outside, made safe to look at. An issue is written by anybody, and a plan is written from it: a character
// that is drawn as nothing can carry an order the person never sees, and one that turns the direction of text can make
// `docs/<U+202E>dm.etov` read as `docs/vote.md`. Each is replaced by a mark a person can see, such as `[U+202E]`. Only
// what is drawn changes: hashes and everything that is sent keep the text as it came.
//
// This is the one place that says which characters are marked, and which are left alone. The second list is short on
// purpose: every exception is a way to hide something, and a mark too many stops nobody. So the variant of a kanji in a
// name, or a joiner inside a Persian word, does get a mark. What is left can still carry a little unseen: the look of an
// emoji (there or not), a joiner between two emoji, and plain blanks at the end of a line.

/** Marked: what Unicode says is drawn as nothing (zero widths, joiners, tags, variation selectors, fillers, and every mark that turns direction), every other character that is there for a program and not for a reader, numbers that are no character yet, control characters, and the blanks that plain writing has no need of. */
const UNSEEN = String.raw`[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cn}\0-\x08\x0B-\x1F\x7F-\x9F\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u2800\uFFFC]`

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

// The look ahead comes first, so that a long text is passed over quickly.
const FOUND = new RegExp(`(?=${UNSEEN})(?:${ORDINARY}|(${UNSEEN}))`, 'gu')

/** A text, or every text in an answer, with its marks, and how many there are. */
export function marked<T>(value: T): { value: T; hidden: number } {
  let hidden = 0
  const walk = (one: unknown): unknown => {
    if (typeof one === 'string') {
      return one.replace(FOUND, (found: string, unseen?: string) => {
        if (unseen === undefined) return found
        hidden += 1
        return `[U+${unseen.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}]`
      })
    }
    if (Array.isArray(one)) return one.map(walk)
    if (one && typeof one === 'object') return Object.fromEntries(Object.entries(one).map(([key, inner]) => [key, walk(inner)]))
    return one
  }
  return { value: walk(value) as T, hidden }
}
