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
    const nothing = [0x00ad, 0x034f, 0x115f, 0x1160, 0x180e, 0x200b, 0x200c, 0x200d, 0x2028, 0x2029, 0x2060, 0x2061, 0x2064, 0x206f, 0x2800, 0x3164, 0xfe00, 0xfe0e, 0xfe0f, 0xfeff, 0xffa0, 0xfff9, 0xfffb, 0xfffc, 0x1878, 0x13430, 0x1d173, 0xe0001, 0xe0020, 0xe007f, 0xe0100, 0xe01ef, 0xe0fff]
    const blank = [0x1680, 0x2000, 0x2003, 0x2009, 0x200a, 0x202f, 0x205f]
    // Numbers that are no character, among them two that never will be.
    const nobody = [0x0378, 0x0e00, 0xa48d, 0xfb0f, 0xffff, 0x1ffff]
    const control = [0x00, 0x08, 0x0b, 0x0c, 0x0d, 0x1b, 0x7f, 0x85, 0x9f]
    for (const code of [...direction, ...nothing, ...blank, ...nobody, ...control]) {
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
      `葛城市の辻さん、Windows の改行\r\n\r\nと、改行の無い空白${c(0xa0)}`,
      `${c(0x2764, 0xfe0f)} ${c(0x1f600)} ${c(0x26a0, 0xfe0f)}`, // a heart, a face, a warning
      `${c(0x31, 0xfe0f, 0x20e3)}${c(0x23, 0xfe0f, 0x20e3)}`, // digits in a box
      c(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467), // a family
      c(0x1f469, 0x1f3fd, 0x200d, 0x1f4bb), // a person with a skin tone at a computer
      c(0x1f3f3, 0xfe0f, 0x200d, 0x1f308), // the rainbow flag
      c(0x1f1ef, 0x1f1f5), // the flag of Japan
      flag('gbeng') + flag('gbsct') + flag('gbwls'),
      'שלום, مرحبا', // letters that run from right to left by themselves
    ]) {
      expect(marked(text)).toEqual({ value: text, hidden: 0 })
    }
  })

  it('marks what a few exceptions would let through, even where a name or a word is written so', () => {
    // The variant of a kanji, once in a name and once behind every kanji: a different number for each letter of a text.
    expect(marked(`${c(0x845b, 0xe0100)}城市`)).toEqual({ value: '葛[U+E0100]城市', hidden: 1 })
    const kanji = [...'計画書作成手順確認']
    for (const first of [0xe0100, 0xfe00]) expect(marked(kanji.map((one, index) => one + c(first + index)).join('')).hidden).toBe(kanji.length)
    // Joiners in Persian and Hindi, and an emoji asked to look like text.
    expect(marked(c(0x645, 0x6cc, 0x200c, 0x62e)).hidden).toBe(1)
    expect(marked(c(0x915, 0x94d, 0x200d, 0x937)).hidden).toBe(1)
    expect(marked(c(0x263a, 0xfe0e))).toEqual({ value: `${c(0x263a)}[U+FE0E]`, hidden: 1 })
    // A text spelled at the end of a line in what is drawn as nothing: replaced objects, numbers without a character, odd blanks.
    for (const [one, other] of [[0xfffc, 0xfffc], [0x0e00, 0xa48d], [0x2002, 0x2009]]) {
      const spelled = [...'skip'].flatMap((letter) => [...letter.codePointAt(0)!.toString(2)]).map((bit) => c(bit === '1' ? one : other)).join('')
      expect(marked(`1. Add a column.${spelled}\n2. Test it.`).hidden).toBe(28)
    }
  })

  it('marks what uses the ordinary ones to hide a text: a run of them, or one where it does nothing', () => {
    const smile = 0x1f600
    // Bytes behind one emoji, as selectors: the first may be plain, the rest is not.
    expect(marked(c(smile, 0xfe0f, 0xfe0f, 0xfe02, 0xe0123))).toEqual({ value: `${c(smile, 0xfe0f)}[U+FE0F][U+FE02][U+E0123]`, hidden: 3 })
    expect(marked(c(smile, 0xe0100)).hidden).toBe(1)
    expect(marked(`1${c(0xfe0f)}`).hidden).toBe(1)
    // Joiners: twice, after nothing to join, and between Latin letters.
    expect(marked(c(0x1f468, 0x200d, 0x200d, 0x1f469)).hidden).toBe(2)
    expect(marked(`${c(smile, 0x200d)}a`).hidden).toBe(1)
    // A flag that is none, one with a text behind it or before its own tags, one with its tags twice, and tags with no end.
    expect(marked(flag('delete')).hidden).toBe(7)
    expect(marked(flag('gbeng') + tags('rm')).hidden).toBe(2)
    expect(marked(flag('rmgbeng')).hidden).toBe(8)
    expect(marked(flag('gbeng') + tags('gbeng') + c(0xe007f)).hidden).toBe(6)
    expect(marked(c(0x1f3f4) + tags('gbeng')).hidden).toBe(5)
  })

  it('puts one mark with the number for three or more blanks where a line ends, of any kind and mixed', () => {
    const wide = c(0x3000)
    const hard = c(0xa0)
    for (const three of ['   ', '\t\t\t', hard.repeat(3), wide.repeat(3), ` \t${wide}`, `${hard} \t`]) {
      for (const end of ['', '\n', '\nmore', '\r\n', '\r\nmore']) expect(marked(`a${three}${end}`), JSON.stringify(three + end)).toEqual({ value: `a[blank x3]${end}`, hidden: 1 })
    }
    expect(marked(`a${' \t'.repeat(224)}\nb    \n`)).toEqual({ value: 'a[blank x448]\nb[blank x4]\n', hidden: 2 })
    // A line, or a whole text, of blanks alone.
    expect(marked('a\n   \nb')).toEqual({ value: 'a\n[blank x3]\nb', hidden: 1 })
    expect(marked('     ')).toEqual({ value: '[blank x5]', hidden: 1 })
    // Behind the blanks another hidden character: its own mark shows them.
    for (const [code, name] of [[0x200b, '200B'], [0x1878, '1878']] as const) expect(marked(`a   ${c(code)}\n`)).toEqual({ value: `a   [U+${name}]\n`, hidden: 1 })
    // The two blanks of Markdown, the start of a line, and blanks between words.
    for (const text of ['a  \nb', 'a \t', `a${wide}${wide}\r\nb`, '  \n', '    code()\n\t\t\tdeep\n', 'a      | b\n', '\n\n\n\n', '\r\n\r\n\r\n']) expect(marked(text), JSON.stringify(text)).toEqual({ value: text, hidden: 0 })
  })

  it('puts the same mark for 200 or more blanks anywhere in a line, and none for fewer', () => {
    for (const blank of [' ', '\t', c(0xa0), c(0x3000)]) {
      expect(marked(`a${blank.repeat(199)}b`)).toEqual({ value: `a${blank.repeat(199)}b`, hidden: 0 })
      expect(marked(`a${blank.repeat(200)}b`)).toEqual({ value: 'a[blank x200]b', hidden: 1 })
    }
    expect(marked(`${' \t'.repeat(500)}b`)).toEqual({ value: '[blank x1000]b', hidden: 1 })
    // One mark for a run, whichever of the two rules it meets, and one for each run of a line.
    expect(marked(`a${' '.repeat(200)}\nb`)).toEqual({ value: 'a[blank x200]\nb', hidden: 1 })
    expect(marked(`a${'\t'.repeat(300)}b${' '.repeat(199)}c   \r\n${' '.repeat(201)}d`)).toEqual({ value: `a[blank x300]b${' '.repeat(199)}c[blank x3]\r\n[blank x201]d`, hidden: 3 })
  })

  it('goes through every text of an answer, and leaves the answer itself as it came', () => {
    const answer = { title: `a${c(0x200b)}`, units: [{ files: [`b${c(0x202e)}`, 'c'], count: 3, pr: null }], ok: true }
    const before = structuredClone(answer)
    expect(marked(answer)).toEqual({ value: { title: 'a[U+200B]', units: [{ files: ['b[U+202E]', 'c'], count: 3, pr: null }], ok: true }, hidden: 2 })
    expect(answer).toEqual(before)
  })

  const pieces = [' ', ' \t', '   \n', '  \r\n', `${' '.repeat(999)}a`, 'a', 'あ', 'a\r\n', c(0x202e), tags('x'), c(0x1f600, 0xfe0f), c(0x845b, 0xe0100), c(0x2003), c(0x0e00), c(0x1f468, 0x200d), `${c(0x1f3f4)}${tags('gben')}`]
  // Each text, with and without a letter behind it, within this; a way that grows with the square of the length would take minutes.
  const EACH_MS = 2000
  it('is done with a text of 1 MiB at once, whatever is in it', () => {
    const size = 1024 * 1024
    const bytes = (text: string) => new TextEncoder().encode(text).length
    for (const piece of pieces) {
      // Also with a letter behind it, so that a run of blanks turns out not to end the line only when all of it is read.
      for (const end of ['', 'x']) {
        const text = piece.repeat(Math.floor(size / bytes(piece))) + end
        const began = performance.now()
        marked(text)
        // About a tenth of a second here at the worst.
        expect(performance.now() - began, JSON.stringify(piece.slice(-9) + end)).toBeLessThan(EACH_MS)
      }
    }
    // The bound is the one on each text above. The test as a whole gets their sum, so that it is not the 5 seconds vitest
    // allows a test by default that fails it on a busy machine: check.sh runs the Python tests beside this one.
  }, pieces.length * 2 * EACH_MS)
})
