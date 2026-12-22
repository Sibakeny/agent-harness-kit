// Which characters are marked and which are plain writing. Every hidden character here is written by its number, so that a reader of this file sees it.
import { describe, expect, it } from 'vitest'
import { marked } from '../src/factory/marked'

const c = (...codes: number[]) => String.fromCodePoint(...codes)
/** A text spelled in tag characters, which are drawn as nothing. */
const tags = (text: string) => c(...[...text].map((letter) => 0xe0000 + letter.codePointAt(0)!))
const flag = (region: string) => c(0x1f3f4) + tags(region) + c(0xe007f)

describe('marked', () => {
  it('puts a mark in the place of every character that is hidden or turns the direction, and counts them', () => {
    expect(marked(`docs/${c(0x202e)}dm.etov`)).toEqual({ value: 'docs/[U+202E]dm.etov', hidden: 1 })
    expect(marked(`Do it.${tags('no')}`)).toEqual({ value: 'Do it.[U+E006E][U+E006F]', hidden: 2 })
    const direction = [0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]
    const nothing = [0x00ad, 0x034f, 0x115f, 0x1160, 0x180e, 0x200b, 0x200c, 0x200d, 0x2028, 0x2029, 0x2060, 0x2061, 0x2064, 0x206f, 0x2800, 0x3164, 0xfe00, 0xfe0f, 0xfeff, 0xffa0, 0xfff9, 0xfffb, 0x1d173, 0xe0001, 0xe0020, 0xe007f, 0xe0100, 0xe01ef, 0xe0fff]
    const control = [0x00, 0x08, 0x0b, 0x0c, 0x0d, 0x1b, 0x7f, 0x85, 0x9f]
    for (const code of [...direction, ...nothing, ...control]) {
      const name = `[U+${code.toString(16).toUpperCase().padStart(4, '0')}]`
      // Alone, at both ends, and between plain letters and kana.
      expect(marked(c(code))).toEqual({ value: name, hidden: 1 })
      expect(marked(`a${c(code)}b`), name).toEqual({ value: `a${name}b`, hidden: 1 })
      expect(marked(`の${c(code)}の`), name).toEqual({ value: `の${name}の`, hidden: 1 })
    }
  })

  it('leaves plain writing alone', () => {
    for (const text of [
      '',
      'Plain words, tabs\tand\nlines\r\nof Windows; [U+202E] in letters.',
      '日本語の文。全角の空白　と「かぎ」、半角のｶﾀｶﾅ。',
      `${c(0x845b, 0xe0100)}城市の${c(0x8fbb, 0xe0101)}さん`, // the variants of two kanji
      `${c(0x2764, 0xfe0f)} ${c(0x263a, 0xfe0e)} ${c(0x26a0, 0xfe0f)}`, // a heart, a face as text, a warning
      `${c(0x31, 0xfe0f, 0x20e3)}${c(0x23, 0xfe0f, 0x20e3)}`, // digits in a box
      c(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467), // a family
      c(0x1f469, 0x1f3fd, 0x200d, 0x1f4bb), // a person with a skin tone at a computer
      c(0x1f3f3, 0xfe0f, 0x200d, 0x1f308), // the rainbow flag
      c(0x1f1ef, 0x1f1f5), // the flag of Japan
      flag('gbeng') + flag('gbsct') + flag('gbwls'),
      c(0x645, 0x6cc, 0x200c, 0x62e, 0x648, 0x627, 0x647, 0x645), // a Persian word with its joiner
      c(0x915, 0x94d, 0x200d, 0x937), // two Hindi letters kept apart
      'שלום, مرحبا', // letters that run from right to left by themselves
    ]) {
      expect(marked(text)).toEqual({ value: text, hidden: 0 })
    }
  })

  it('marks what uses the ordinary ones to hide a text: a run of them, or one where it does nothing', () => {
    const smile = 0x1f600
    // Bytes behind one emoji or one kanji, as selectors: the first may be plain, the rest is not.
    expect(marked(c(smile, 0xfe0f, 0xfe01, 0xfe02, 0xe0123))).toEqual({ value: `${c(smile, 0xfe0f)}[U+FE01][U+FE02][U+E0123]`, hidden: 3 })
    expect(marked(c(0x845b, 0xe0100, 0xe0101, 0xe0102)).hidden).toBe(2)
    expect(marked(c(smile, 0xe0100)).hidden).toBe(1)
    // One behind each kanji, with the numbers that letters are spelled in.
    expect(marked(c(0x8a08, 0xe0151, 0x753b, 0xe0152)).hidden).toBe(2)
    expect(marked(c(0x8fbb, 0xe011f)).hidden).toBe(0)
    expect(marked(`1${c(0xfe0f)}`).hidden).toBe(1)
    // Joiners: twice, after nothing to join, and between Latin letters.
    expect(marked(c(0x1f468, 0x200d, 0x200d, 0x1f469)).hidden).toBe(2)
    expect(marked(`${c(smile, 0x200d)}a`).hidden).toBe(1)
    expect(marked(c(0x645, 0x200c, 0x200d, 0x200c)).hidden).toBe(2)
    // A flag that is none, one with a text behind it, and tags with no flag.
    expect(marked(flag('delete')).hidden).toBe(7)
    expect(marked(flag('gbeng') + tags('rm')).hidden).toBe(2)
    expect(marked(c(0x1f3f4) + tags('gbeng')).hidden).toBe(5)
  })

  it('goes through every text of an answer, and leaves the answer itself as it came', () => {
    const answer = { title: `a${c(0x200b)}`, units: [{ files: [`b${c(0x202e)}`, 'c'], count: 3, pr: null }], ok: true }
    const before = structuredClone(answer)
    expect(marked(answer)).toEqual({ value: { title: 'a[U+200B]', units: [{ files: ['b[U+202E]', 'c'], count: 3, pr: null }], ok: true }, hidden: 2 })
    expect(answer).toEqual(before)
  })

  it('is done with a text of 1 MiB at once, whatever is in it', () => {
    const size = 1024 * 1024
    const bytes = (text: string) => new TextEncoder().encode(text).length
    for (const piece of ['a', 'あ', 'a\r\n', c(0x202e), tags('x'), c(0x1f600, 0xfe0f), c(0x845b, 0xe0100, 0xe0101), c(0x645, 0x200c), c(0x1f468, 0x200d), `${c(0x1f3f4)}${tags('gben')}`]) {
      const text = piece.repeat(Math.floor(size / bytes(piece)))
      const began = performance.now()
      marked(text)
      // About a tenth of a second here at the worst; a way that grows with the square of the length would take minutes.
      expect(performance.now() - began, JSON.stringify(piece)).toBeLessThan(2000)
    }
  })
})
