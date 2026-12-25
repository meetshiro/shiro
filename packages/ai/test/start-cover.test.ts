import { describe, expect, it } from 'vitest'
import {
  cleanCoverPrompt,
  COVER_COMPOSITION,
  coverPrompt,
  HOSTED_MODELS,
  proposeCovers,
  readCovers,
  ScriptedAdapter,
  type ModelHandle,
} from '../src'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

const LAKE =
  'A single seated figure seen from behind on a smooth stone at the edge of a still mountain lake at dawn, as a soft watercolour, mist on the water in pale sage #C9D3C0.'

/** Words FLUX turns into lettering, which no prompt may carry. */
const LETTERING = /\b(text|letters?|words?|title|typography|logo|cover|poster)\b/i

describe("With AI's covers", () => {
  it('asks for three looks in prose, subject first, colours as hex codes, never naming lettering', async () => {
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          covers: [
            { look: 'Aquarelle', prompt: LAKE, type: 'cormorant' },
            { look: 'Photographie', prompt: `${LAKE} Shot on 35mm film.`, type: 'montserrat' },
            { look: 'Gravure', prompt: `${LAKE} As a wood engraving.`, type: 'comic-sans' },
            { look: 'Extra', prompt: `${LAKE} A fourth.`, type: 'serif' },
          ],
        }),
      },
    ])
    const got = await proposeCovers(handle(a), {
      material: { text: 'Un livre sur la méditation pour débutants.', parts: [], title: 'Le Lac' },
      fiction: false,
      genre: 'self-help',
      about: 'Ten minutes a day, from the first breath.',
      language: 'French',
    })
    expect(got?.map((c) => [c.look, c.type])).toEqual([
      ['Aquarelle', 'cormorant'],
      ['Photographie', 'montserrat'],
      // A typeface that is not offered falls back to the book serif.
      ['Gravure', 'serif'],
    ])
    const sent = JSON.stringify(a.requests[0]!.messages)
    expect(sent).toContain('Le Lac')
    expect(sent).toContain('Ten minutes a day')
    expect(sent).toContain('1. The one main subject')
    expect(sent).toContain('two or three colours as hex codes')
    expect(sent).toContain('not even to exclude them')
    expect(sent).toContain('Write the looks in French; the prompts always in English.')
  })

  it('leaves the model room to think before the three prompts', async () => {
    const a = new ScriptedAdapter([
      { text: JSON.stringify({ covers: [{ look: 'Ink', prompt: LAKE, type: 'serif' }] }) },
    ])
    await proposeCovers(handle(a), {
      material: { text: 'A book on meditation.', parts: [], title: 'The Art of Meditation' },
      fiction: false,
      language: 'English',
    })
    // Haiku 5.5 spent 1200 and then 2400 tokens thinking and wrote nothing (2026-12-05).
    expect(a.requests[0]!.maxTokens).toBeGreaterThanOrEqual(8000)
  })

  it('asks again when the first reply is cut off before a word, never sending it back empty', async () => {
    const a = new ScriptedAdapter([
      { text: '', stop: 'length' },
      { text: JSON.stringify({ covers: [{ look: 'Ink', prompt: LAKE, type: 'serif' }] }) },
    ])
    const got = await proposeCovers(handle(a), {
      material: { text: 'A book on meditation.', parts: [], title: 'The Art of Meditation' },
      fiction: false,
      language: 'English',
    })
    expect(got?.map((c) => c.look)).toEqual(['Ink'])
    const retry = a.requests[1]!
    // Providers refuse an empty text block: the empty reply is not said back.
    expect(retry.messages).toEqual(a.requests[0]!.messages)
    const blocks = retry.messages.flatMap((m) => m.content)
    expect(blocks.every((b) => b.type !== 'text' || b.text.trim())).toBe(true)
    // The thinking that spent the budget gets more room the second time.
    expect(retry.maxTokens).toBe(a.requests[0]!.maxTokens! * 2)
  })

  it('takes out every sentence that names lettering, "no text" included', () => {
    const dirty = `${LAKE} No text or letters anywhere. Leave room for the title at the top. The book cover glows. Snow covers the far peaks.`
    const clean = cleanCoverPrompt(dirty)
    expect(clean).toBe(`${LAKE} Snow covers the far peaks.`)
    expect(clean).not.toMatch(LETTERING)
    expect(readCovers([{ look: 'Ink', prompt: dirty, type: 'fell' }])[0]!.prompt).toBe(clean)
  })

  it('keeps a cover whose subject is a letter, a sign or someone writing', () => {
    const letter =
      'An old woman writing a letter at a kitchen table by a window. A gouache painting with visible brushwork. A wall in ochre #E8D5A8.'
    expect(cleanCoverPrompt(letter)).toBe(letter)
    expect(cleanCoverPrompt('A road sign half buried in snow. Two-colour linocut.')).toBe(
      'A road sign half buried in snow. Two-colour linocut.',
    )
    // The subject stays even when it names lettering; the clauses denying it go.
    expect(cleanCoverPrompt('A fox in snow, no text, oil painting. Gold lettering above.')).toBe(
      'A fox in snow, oil painting.',
    )
    expect(cleanCoverPrompt('A crow on a fence without any words, ink wash.')).toBe(
      'A crow on a fence, ink wash.',
    )
    // Other clauses with "no" are the writer's picture, not lettering.
    expect(cleanCoverPrompt('A street with no people, at dusk.')).toBe(
      'A street with no people, at dusk.',
    )
  })

  it('sends the writer’s own description whole', () => {
    const own = "A lighthouse keeper reading his dead wife's letters. Linocut, deep blues."
    expect(coverPrompt(own, true)).toBe(`${own} ${COVER_COMPOSITION}`)
    expect(coverPrompt(own)).toBe(`${own} ${COVER_COMPOSITION}`)
  })

  it('keeps only covers with a look and a real prompt', () => {
    expect(readCovers(null)).toEqual([])
    expect(
      readCovers([
        { look: 'Ink', prompt: 'too short', type: 'fell' },
        { look: '', prompt: LAKE, type: 'fell' },
        { look: '"Ink"', prompt: LAKE, type: 'fell' },
      ]),
    ).toEqual([{ look: 'Ink', prompt: LAKE, type: 'fell' }])
  })

  it('ends every prompt with the composition, said as what is there', () => {
    expect(coverPrompt(` ${LAKE} `)).toBe(`${LAKE} ${COVER_COMPOSITION}`)
    expect(COVER_COMPOSITION).toMatch(/upper third and the lowest fifth are calm open space/)
    expect(COVER_COMPOSITION).not.toMatch(LETTERING)
    expect(COVER_COMPOSITION).not.toMatch(/\bno\b/i)
  })
})
