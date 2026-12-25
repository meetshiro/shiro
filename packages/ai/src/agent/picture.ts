import { complete } from '../types'
import type { ModelHandle } from './harness'

/**
 * A picture dropped into World (docs/world/pictures.md): the Pictures model looks at it once and
 * gives it a short name and a plain description of what it shows. The name replaces the camera's
 * file name ("IMG_0798") only while the writer has not named it; the description is what
 * text-only models and the manuscript checks know of the picture.
 */

/** A name fits the outline on one line. */
export const PICTURE_NAME_MAX = 60
/** A description is two or three sentences. */
export const PICTURE_DESCRIPTION_MAX = 600

export interface PictureReading {
  name: string
  description: string
}

/** Reads the model's answer: a JSON object, or a `Name:` and a `Description:` line. */
export function readPicture(raw: string): PictureReading | null {
  const clean = (s: unknown, max: number) => {
    if (typeof s !== 'string') return ''
    const t = s
      .replace(/^["“«'*\s]+|["”»'*\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    return t.length > max ? '' : t
  }
  let name = ''
  let description = ''
  const json = raw.match(/\{[\s\S]*\}/)
  if (json) {
    try {
      const o = JSON.parse(json[0]) as Record<string, unknown>
      name = clean(o.name, PICTURE_NAME_MAX)
      description = clean(o.description, PICTURE_DESCRIPTION_MAX)
    } catch {
      // Not JSON after all: try the lines below.
    }
  }
  if (!name && !description)
    for (const line of raw.split('\n')) {
      const m = line.match(/^\s*(name|nom|description)\s*:\s*(.+)$/i)
      if (!m) continue
      if (m[1]!.toLowerCase() === 'description') description = clean(m[2], PICTURE_DESCRIPTION_MAX)
      else name = clean(m[2], PICTURE_NAME_MAX)
    }
  name = name.replace(/\.$/, '')
  if (!name && !description) return null
  return { name, description }
}

const LANGUAGE = {
  en: 'English',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
  hi: 'Hindi',
  ja: 'Japanese',
} as const

export async function seePicture(
  m: ModelHandle,
  image: { mime: string; data: string },
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  signal?: AbortSignal,
): Promise<PictureReading | null> {
  const prompt = [
    'A novelist dropped this picture into the World of their book, where they keep characters, places, objects and reference material.',
    `Give it a name of 2 to 6 words, in ${LANGUAGE[language]}, in sentence case, under ${PICTURE_NAME_MAX} characters, naming what it shows the way the writer would look for it ("Paperback on the wicker chair", not "Photo of a book").`,
    `Then describe what it shows in 1 to 3 plain sentences, in ${LANGUAGE[language]}: the subject, the setting, colours and light, any text you can read. Say what you see, not what it might mean for a story.`,
    'Answer with JSON only: {"name": "…", "description": "…"}',
  ].join('\n\n')
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [{ text: 'You name and describe pictures for a writer. Answer with JSON only.' }],
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', mime: image.mime, data: image.data },
            { type: 'text', text: prompt },
          ],
        },
      ],
      temperature: 0.3,
      maxTokens: 300,
      effort: 'low',
    },
    signal,
  )
  return readPicture(res.text)
}
