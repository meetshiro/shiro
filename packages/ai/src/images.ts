import { CREDIT_USD, type Entry } from '@shiro/core'

/**
 * Images from before the five picks (media/spec.ts `MEDIA_PICKS`, which `media/run.ts` runs): the
 * models and prices older apps still name, which Shiro Cloud answers and charges by, the shapes
 * a plugin asks an image in, and what is kept beside a generated picture.
 */

/** Who made a picture: the writer's own key at one of these, or Shiro Cloud. */
export type ImageProvider = 'fal' | 'replicate' | 'siray' | 'shiro'
export type Aspect = '3:4' | '1:1' | '4:3' | '16:9'

/**
 * What Shiro Cloud ran on fal before the five picks, with the price an app from then shows: the
 * server charges such an app no more than that for an image (`imageCredits`).
 */
const OLD_CLOUD_IMAGES: { id: string; price: number }[] = [
  { id: 'fal-ai/flux/schnell', price: 0.003 },
  { id: 'fal-ai/flux-pro/kontext', price: 0.04 },
]

/** Credits an older app shows for `n` images on Cloud, rounded up; 0 for a model it never named. */
export function imageCredits(id: string, n: number): number {
  const m = OLD_CLOUD_IMAGES.find((x) => x.id === id)
  return m ? Math.ceil((m.price * n) / CREDIT_USD) : 0
}

export interface ImageRequest {
  model: string
  prompt: string
  n: number
  aspect: Aspect
  seed: number
  /** An image to keep the face from, as a data URL. */
  reference?: string
}

/** A new seed, so the writer can make the same image again. */
export const newSeed = () => Math.floor(Math.random() * 2 ** 31)

export type ImageStyle = 'photo' | 'painted' | 'ink' | 'watercolour'

/** Words added to the prompt for each style preset. Prompts stay in English for the models. */
export const IMAGE_STYLES: Record<ImageStyle, string> = {
  photo: 'photographic portrait, natural light, 50mm, shallow depth of field',
  painted: 'oil painting, visible brushwork, muted palette',
  ink: 'ink drawing, cross-hatching, black and white',
  watercolour: 'watercolour illustration, soft edges, paper texture',
}

/** The same styles for a cover: a wide scene, not a face. */
export const ENTRY_COVER_STYLES: Record<ImageStyle, string> = {
  photo: 'wide establishing photograph, natural light, 24mm, deep focus',
  painted: 'wide oil painting, visible brushwork, muted palette',
  ink: 'wide ink drawing, cross-hatching, black and white',
  watercolour: 'wide watercolour illustration, soft edges, paper texture',
}

const field = (e: Entry, k: string) => {
  const v = e.data[k]
  return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : ''
}

/** The prompt for an entry's image, from its fields (appearance, age, setting). */
export function entryPrompt(e: Entry, setting = ''): string {
  const bits: string[] = []
  if (e.kind === 'character') {
    const age = field(e, 'age')
    bits.push(`Portrait of ${e.name}${age ? `, ${/^\d+$/.test(age) ? `age ${age}` : age}` : ''}.`)
    const look = field(e, 'appearance')
    if (look) bits.push(look)
    const role = field(e, 'role')
    if (role) bits.push(`Role: ${role}.`)
  } else {
    bits.push(`${e.name}${field(e, 'place_kind') ? `, ${field(e, 'place_kind')}` : ''}.`)
    const d = field(e, 'description') || field(e, 'senses')
    if (d) bits.push(d)
  }
  if (setting.trim()) bits.push(`Setting: ${setting.trim()}`)
  return bits.join(' ').replace(/\s+/g, ' ').trim()
}

/**
 * The prompt for an entry's cover (docs/world/pictures.md, "Cover"): a wide banner of the world it
 * lives in, no one's face. A character's comes from their role and what they want, anything else's
 * from its name and description.
 */
export function entryCoverPrompt(e: Entry, setting = ''): string {
  const bits: string[] = []
  if (e.kind === 'character') {
    bits.push(`A wide banner of the world of ${e.name}, with no one in close-up.`)
    const role = field(e, 'role')
    if (role) bits.push(`Their role: ${role}.`)
    const wants = field(e, 'wants')
    if (wants) bits.push(`What they want: ${wants}`)
  } else {
    bits.push(
      `A wide banner of ${e.name}${field(e, 'place_kind') ? `, ${field(e, 'place_kind')}` : ''}.`,
    )
    const d = field(e, 'description') || field(e, 'senses')
    if (d) bits.push(d)
  }
  if (setting.trim()) bits.push(`Setting: ${setting.trim()}`)
  return bits.join(' ').replace(/\s+/g, ' ').trim()
}

/** What is kept beside a generated file, so the AI use report can list it. */
export interface Generated {
  provider: ImageProvider
  model: string
  prompt: string
  seed: number
  at: string
}

/** The sidecar beside a media file. */
export const sidecarPath = (path: string) => `${path}.json`

export interface GeneratedMedia extends Generated {
  path: string
}

/** Reads the sidecars of `paths` and returns the files Shiro made. */
export async function readGenerated(
  fs: { exists(p: string): Promise<boolean>; read(p: string): Promise<string> },
  paths: string[],
): Promise<GeneratedMedia[]> {
  const out: GeneratedMedia[] = []
  for (const path of paths) {
    const side = sidecarPath(path)
    if (!(await fs.exists(side))) continue
    try {
      const g = (JSON.parse(await fs.read(side)) as { generated?: Generated }).generated
      if (g?.model) out.push({ ...g, path })
    } catch {
      // A sidecar that is not JSON says nothing about AI.
    }
  }
  return out
}
