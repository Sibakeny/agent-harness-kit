// Text from outside, made safe to look at. An issue is written by anybody, and a plan is written from it: a character
// that is drawn as nothing can carry an order the person never sees, and one that turns the direction of text can make
// `docs/<U+202E>dm.etov` read as `docs/vote.md`. Each is replaced by a mark a person can see, such as `[U+202E]`. Only
// what is drawn changes: hashes and everything that is sent keep the text as it came.
//
// This is the one place that says which characters are marked, and which are left alone because plain writing needs them.

/** Marked: what Unicode says is drawn as nothing (zero widths, joiners, tags, variation selectors, fillers, and every mark that turns direction), control characters, and a few blanks it leaves out. */
const UNSEEN = String.raw`[\p{Default_Ignorable_Code_Point}\0-\x08\x0B-\x1F\x7F-\x9F\u2028\u2029\u2800\uFFF9-\uFFFB]`

/**
 * Left alone, each only right where plain writing puts it. None of them allows a second one behind the first, so a run
 * of selectors or joiners, which can spell out a hidden text, is marked from its second character on. Tags are allowed
 * in the three flags that are made of them, letter for letter.
 */
const ORDINARY = [
  // The first half of a Windows line end.
  String.raw`\r(?=\n)`,
  // An emoji's own look, and the digits in a box.
  String.raw`(?<=\p{Extended_Pictographic})[\uFE0E\uFE0F]`,
  String.raw`(?<=[0-9#*])\uFE0F(?=\u20E3)`,
  // Emoji joined into one, such as a family.
  String.raw`(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}]\uFE0F?)\u200D(?=\p{Extended_Pictographic})`,
  // The flags of England, Scotland and Wales.
  String.raw`(?<=\u{1F3F4})\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}`,
  // The variant of a kanji, as in names. Only the numbers in use: with all 240, one behind each kanji could spell a text.
  String.raw`(?<=\p{Unified_Ideograph})[\uFE00-\uFE02\u{E0100}-\u{E011F}]`,
  // Joiners inside the words of the scripts that are spelled with them, such as Persian and Hindi.
  String.raw`(?<=[${['Arabic', 'Syriac', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Khmer'].map((script) => String.raw`\p{Script=${script}}`).join('')}])[\u200C\u200D]`,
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
