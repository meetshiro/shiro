import { describe, expect, it } from 'vitest'
import { diffText, mergeHunks } from '../src'

const older = (d: ReturnType<typeof diffText>) => mergeHunks(d, () => true)
const newer = (d: ReturnType<typeof diffText>) => mergeHunks(d, () => false)

describe('diff', () => {
  it('finds no change between equal texts', () => {
    const d = diffText('Rain.\n\nThe harbour.\n', 'Rain.\n\nThe harbour.\n')
    expect(d.hunks).toEqual([])
    expect(newer(d)).toBe('Rain.\n\nThe harbour.\n')
  })

  it('shows a small edit as the words it touched', () => {
    const d = diffText(
      'The rain came in off the sea.\n\nShe read the letter twice.\n',
      'The rain came in off the grey sea.\n\nShe read the letter twice.\n',
    )
    expect(d.hunks.map((h) => [h.del, h.add])).toEqual([['', 'grey ']])
    expect(d.blocks[0]).toEqual({ kind: 'changed', parts: expect.any(Array) })
    expect(d.blocks[1]).toEqual({ kind: 'same', text: '\nShe read the letter twice.\n' })
  })

  it('gives back both texts exactly', () => {
    const cases: Array<[string, string]> = [
      ['', 'A new scene.'],
      ['An old scene.', ''],
      ['One.\nTwo.\nThree.', 'One.\nTwo and a half.\nThree.\nFour.\n'],
      ['« Bonjour », dit-elle.\n\nIl pleut.', '« Bonsoir », dit-elle.\n\nIl pleut encore.\n\nFin.'],
      ['a\nb', 'a\nb\nc'],
      ['*Italic* and [[Mara]].\n', 'Bold and [[Mara Voss]].\n'],
    ]
    for (const [a, b] of cases) {
      const d = diffText(a, b)
      expect(older(d)).toBe(a)
      expect(newer(d)).toBe(b)
    }
  })

  it('keeps separate edits apart, so each can be taken alone', () => {
    const a = 'The lamp was lit.\n\nNobody came to the door.\n\nThe tide went out at six.\n'
    const b = 'The lamp was dark.\n\nNobody came to the door.\n\nThe tide went out at seven.\n'
    const d = diffText(a, b)
    expect(d.hunks.map((h) => [h.del, h.add])).toEqual([
      ['lit', 'dark'],
      ['six', 'seven'],
    ])
    expect(mergeHunks(d, (h) => h.index === 0)).toBe(
      'The lamp was lit.\n\nNobody came to the door.\n\nThe tide went out at seven.\n',
    )
  })

  it('puts an addition where the writer made it', () => {
    const d = diffText(
      "The handwriting was her mother's.",
      "Later, The handwriting was her mother's. She burned it.",
    )
    expect(d.hunks.map((h) => h.add)).toEqual(['Later, ', ' She burned it.'])
    const e = diffText('Rain. Wind.', 'Rain. More rain. Wind.')
    expect(e.hunks.map((h) => h.add)).toEqual([' More rain.'])
  })

  it('reads changes a word apart as one', () => {
    const d = diffText('She walked to the old harbour.', 'He ran to the old harbour.')
    expect(d.hunks.map((h) => [h.del, h.add])).toEqual([['She walked', 'He ran']])
  })

  it('shows a rewritten paragraph as one change', () => {
    const d = diffText(
      'The rain came in off the sea and the lamps were lit early.\n',
      'By dusk the street was empty, and the boats had all gone in.\n',
    )
    expect(d.hunks).toHaveLength(1)
  })

  it('gives back both texts for random edits', () => {
    let seed = 7
    const rand = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n)
    const vocab = ['the', 'sea', 'rain', ',', '.', ' ', ' ', '\n', '\n\n', 'Mara', '«', '»', 'lamp']
    const text = (n: number) => Array.from({ length: n }, () => vocab[rand(vocab.length)]).join('')
    for (let i = 0; i < 300; i++) {
      const a = text(rand(60))
      const chars = [...a]
      for (let e = rand(6); e > 0; e--) chars.splice(rand(chars.length + 1), rand(3), text(rand(4)))
      const b = chars.join('')
      const d = diffText(a, b)
      expect(older(d)).toBe(a)
      expect(newer(d)).toBe(b)
      const pick = mergeHunks(d, (h) => h.index % 2 === 0)
      expect(typeof pick).toBe('string')
    }
  })

  it('stays fast on a long scene with many edits', () => {
    const para = (i: number) =>
      `Paragraph ${i} has some words in it about the harbour and the rain.`
    const a = Array.from({ length: 2000 }, (_, i) => para(i)).join('\n\n')
    const b = Array.from({ length: 2000 }, (_, i) =>
      i % 7 ? para(i) : `${para(i)} Then more.`,
    ).join('\n\n')
    const t = performance.now()
    const d = diffText(a, b)
    expect(performance.now() - t).toBeLessThan(2000)
    expect(d.hunks).toHaveLength(286)
    expect(newer(d)).toBe(b)
    expect(older(d)).toBe(a)
  })
})
