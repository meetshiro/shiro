import type { ModelHandle } from '../agent/harness'
import { answerText, propose } from '../agent/propose'
import { materialText, type Material } from './reading'

/**
 * Start with AI's cover (docs/start-with-ai, "The cover"): three directions for the book's cover
 * while the writer answers the questions, each in a look and a typeface of its own. The pictures
 * carry no lettering at all: the title, the subtitle and the pen name are set over them by the app
 * (HTML and CSS on screen, the same layout drawn into the file). Nothing here is meant to be
 * perfect: a cover the writer keeps in one click, and changes later in Publish › Make a cover.
 *
 * How the prompts are written follows Black Forest Labs' guides for FLUX.2 and klein: prose, not
 * keywords; the subject first, since the model weighs what comes first; then the medium, the
 * setting, the light; colours as hex codes tied to one object each; 40 to 80 words, since klein
 * does not expand a prompt. FLUX takes no negative prompt, and naming a thing pulls it in, so a
 * prompt never says "no text": it never names text, letters, a title, a book or a cover at all,
 * and describes the calm space for the type as what is there (an open sky, a plain wall).
 */

/** The typefaces a cover's title can be set in: the app's own fonts and the bundled library's. */
export const COVER_TYPEFACES = [
  'serif',
  'sans',
  'playfair',
  'cormorant',
  'cinzel',
  'fell',
  'josefin',
  'oswald',
  'montserrat',
] as const
export type CoverTypeface = (typeof COVER_TYPEFACES)[number]

/** What each typeface is for, as Shiro picks one for a look. */
const TYPEFACE_USES: Record<CoverTypeface, string> = {
  serif: 'EB Garamond, a classic book serif: literary fiction, memoir, history',
  sans: 'Figtree, a friendly sans: practical non-fiction, self-help, business',
  playfair: 'Playfair Display, a high-contrast display serif: romance, upmarket fiction, lifestyle',
  cormorant:
    'Cormorant Garamond, a delicate light serif: poetry, quiet literary books, spirituality',
  cinzel: 'Cinzel, Roman capitals: epic fantasy, historical epics, myth',
  fell: 'IM FELL English, an old printed face: gothic, folk horror, period mysteries',
  josefin: 'Josefin Sans, geometric capitals: science fiction, modern design, minimal covers',
  oswald: 'Oswald, condensed bold capitals: thrillers, crime, action, bold non-fiction',
  montserrat: 'Montserrat, a strong geometric sans: business, science, how-to',
}

export interface CoverIdea {
  /** The look, in 1 to 3 words in the book's language ("Ink and wash"). */
  look: string
  /** The prompt for the image model, in English. */
  prompt: string
  /** The typeface Shiro sets the title in for this look. */
  type: CoverTypeface
}

/**
 * What every cover prompt ends with: the shape, and the calm bands where the app sets the title
 * and the pen name, said as what is there. Never a word for lettering.
 */
export const COVER_COMPOSITION =
  'Vertical portrait composition. The main subject sits in the middle of the frame, and the upper third and the lowest fifth are calm open space with soft, even tone and little detail.'

/**
 * Words for lettering set on a picture: a sentence that names one is about the type, never the
 * subject, and pulls letters into a FLUX picture. Words that are often the subject itself (a letter
 * being written, a sign on a road, someone writing) are not among them.
 */
const LETTERING =
  /\b(text|texts|lettering|typography|typeface|fonts?|logos?|captions?|watermarks?|titles?|headlines?|book\s*covers?|cover\s*art|inscriptions?|calligraphy)\b/i
/** What a "no ..." clause may name: lettering, and the words that are lettering only once denied. */
const UNWANTED =
  /\b(text|texts|letters?|lettering|words?|writing|typography|typeface|fonts?|logos?|captions?|signatures?|watermarks?|labels?|signs?|signage|titles?|headlines?|posters?|inscriptions?|calligraphy)\b/i
/** A "no ..." or "without ..." clause, up to the next comma or the sentence's end. */
const DENIAL = /(?:,\s*|\s+|^)(?:with\s+)?(?:no|without(?:\s+any)?|free\s+of)\s+[^,.;!?]*/gi

/**
 * A prompt with the "no ..." clauses about lettering left out (FLUX reads "no text" as "text"),
 * and every sentence about lettering set on the picture after the first. The first sentence is the
 * subject and always stays (`subject`): a letter, a sign or someone writing can be what the cover
 * shows. A change asked of a picture has no subject of its own: none of its sentences stays.
 */
export function cleanCoverPrompt(prompt: string, subject = true): string {
  return prompt
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(DENIAL, (m) => (UNWANTED.test(m) ? '' : m)).trim())
    .map((s) => (/^[,;:\s]*[.!?]?$/.test(s) ? '' : s.replace(/^[,;]\s*/, '')))
    .filter((s, i) => s && ((subject && i === 0) || !LETTERING.test(s)))
    .join(' ')
    .trim()
}

/**
 * A cover prompt as it goes to the image model: the idea, then the composition. The writer's own
 * words (`whole`) go as they wrote them: they said what they want.
 */
export const coverPrompt = (idea: string, whole = false) => {
  const clean = whole ? idea.trim() : cleanCoverPrompt(idea)
  return `${clean || idea.trim()} ${COVER_COMPOSITION}`
}

export async function proposeCovers(
  m: ModelHandle,
  o: {
    material: Material
    fiction: boolean
    genre?: string | null
    /** The book in a sentence, as the steps have it. */
    about?: string
    language: string
  },
  signal?: AbortSignal,
): Promise<CoverIdea[] | null> {
  return propose(
    m,
    {
      name: 'covers',
      role: 'You are an art director commissioning the artwork for a new book from an image model.',
      prompt: [
        materialText(o.material, 4000, 'What the writer says about the book, in their words:') ||
          'The writer said little yet: go by the kind of book.',
        `A ${o.fiction ? 'fiction' : 'non-fiction'} book${o.genre ? ` (${o.genre})` : ''}.`,
        o.about?.trim() ? `The book in a sentence: ${o.about.trim()}` : '',
        [
          'Propose three pieces of artwork for it, each in a different look that this genre wears on the shelf (for example a painting, a photograph, a flat graphic, an engraving, a watercolour, a collage).',
          'For each, the look in 1 to 3 words, and a prompt for the image model FLUX.2, written in English as one paragraph of 40 to 80 words of plain prose, in this order:',
          '1. The one main subject, concrete and specific, and what it is doing. One clear focal point that still reads as a small thumbnail.',
          '2. The medium and style (for example "a gouache painting with visible brushwork", "a 35mm film photograph, shallow depth of field", "a two-colour linocut").',
          '3. The setting, the mood and the light (time of day, direction, quality).',
          '4. The palette: two or three colours as hex codes, each tied to one thing ("a sky in pale ochre #E8D5A8").',
          '5. Where the space is: the subject in the middle, the upper third and the lowest fifth calm and open, said as what is there (an empty sky, a bare wall, still water, plain paper).',
          'The artwork is a picture only. Never mention text, letters, words, titles, names, signs, logos, books, covers or posters, not even to exclude them: the model draws whatever is named. Describe only what should be seen.',
        ].join('\n'),
        `For each, a typeface for the title that suits the look and the genre, one of:\n${COVER_TYPEFACES.map((t) => `- ${t}: ${TYPEFACE_USES[t]}`).join('\n')}`,
        `Write the looks in ${o.language}; the prompts always in English.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema: {
        type: 'object',
        properties: {
          covers: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                look: { type: 'string' },
                prompt: { type: 'string' },
                type: { type: 'string', enum: [...COVER_TYPEFACES] },
              },
              required: ['look', 'prompt', 'type'],
              additionalProperties: false,
            },
          },
        },
        required: ['covers'],
        additionalProperties: false,
      },
      read: (v) => {
        const r = readCovers((v as { covers?: unknown } | null)?.covers)
        return r.length ? r : null
      },
      // Room for the thinking before the reply: Claude Haiku 5.5 thinks by default, even at low
      // effort, and its thinking counts in the same budget. At 1200 (and 2400 on the retry) it
      // was cut off before a word, and the step said the model sent nothing back. The three
      // prompts themselves take some 600 tokens; only what is written is paid for.
      maxTokens: 8000,
      temperature: 0.9,
      effort: 'low',
    },
    signal,
  )
}

const isTypeface = (x: unknown): x is CoverTypeface =>
  typeof x === 'string' && (COVER_TYPEFACES as readonly string[]).includes(x)

/** The covers in a reply: a look, a clean prompt and a typeface each, three at most. */
export function readCovers(list: unknown): CoverIdea[] {
  if (!Array.isArray(list)) return []
  return list
    .map((x) => {
      const c = (x ?? {}) as Record<string, unknown>
      return {
        look: answerText(c.look, { max: 40 }),
        prompt: cleanCoverPrompt(answerText(c.prompt, { lines: true })),
        type: isTypeface(c.type) ? c.type : 'serif',
      }
    })
    .filter((c) => c.look && c.prompt.length > 20)
    .slice(0, 3)
}
