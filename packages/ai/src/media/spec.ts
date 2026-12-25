import { CREDIT_USD } from '@shiro/core'

/**
 * Images and shorts (docs/world/create.md): every model, Shiro's picks and the ones a writer adds
 * with their own Replicate key, is described by a spec that says which of the model's input
 * fields plays which of Shiro's controls. No two models agree: pictures arrive as `image_input`,
 * `input_images` or `reference_images`, quality is `size`, `quality` or `resolution`, and the
 * result is one link or a list. The builder only ever speaks in controls.
 */

export type MediaKind = 'image' | 'video'

/** What the builder can set. A model offers the ones its spec maps. */
export type Control =
  | 'prompt'
  | 'negative'
  | 'references'
  | 'start'
  | 'end'
  | 'shape'
  | 'quality'
  | 'length'
  | 'sound'
  | 'seed'
  | 'count'

export const CONTROLS: readonly Control[] = [
  'prompt',
  'negative',
  'references',
  'start',
  'end',
  'shape',
  'quality',
  'length',
  'sound',
  'seed',
  'count',
]

/** One input field of a model, as a control uses it. */
export interface ControlField {
  field: string
  /** The values the model takes, spelled as it spells them (an enum). */
  values?: (string | number)[]
  min?: number
  max?: number
  default?: string | number | boolean
  /** A list of pictures: at most this many. */
  maxItems?: number
  /** Takes one picture, not a list. */
  single?: boolean
  /** The model's own spelling of each value, where it differs: fal's `portrait_4_3` for 3:4. */
  map?: Record<string, unknown>
  /** A number the model takes as text: fal's Seedance wants `"5"`. */
  asString?: boolean
}

/** A JSON Schema property, as a model's schema gives it, for the ⋯ panel. */
export interface SchemaProp {
  type?: string
  title?: string
  description?: string
  enum?: (string | number)[]
  default?: unknown
  minimum?: number
  maximum?: number
  format?: string
  items?: { type?: string; format?: string }
  maxItems?: number
  'x-order'?: number
}

/** US dollars, kept for credits and the usage page; never shown while creating. */
export interface MediaPrice {
  per: 'image' | 'second'
  /** One price, or one per value of the quality control. */
  usd: number | Record<string, number>
}

export type MediaProvider = 'replicate' | 'fal' | 'siray'

export interface MediaModel {
  provider: MediaProvider
  /** `owner/name` on Replicate; on fal, the endpoint for words alone. */
  id: string
  /**
   * fal splits a model by what it starts from: the endpoints for pictures to keep and for a start
   * picture, when they differ from `id` (docs/world/create.md).
   */
  routes?: { references?: string; start?: string }
  /** On another provider, the pick this is: the Replicate id ("bytedance/seedream-5-pro"). */
  pick?: string
  /** Pinned for a model that is not an official one; official models run by name. */
  version?: string
  kind: MediaKind
  name: string
  /** Who made it, for the mark beside its name. */
  maker: string
  /** One line on what it is good at. */
  blurb?: string
  /** Short capabilities shown under the chosen model: "10 references". */
  tags?: string[]
  /** One of Shiro's picks. */
  picked?: boolean
  controls: Partial<Record<Control, ControlField>>
  /** Values Shiro always sends and never shows. */
  fixed?: Record<string, unknown>
  /** Fields for the ⋯ panel, drawn from the schema. */
  more?: Record<string, SchemaProp>
  /** What a run returns: one link, or a list. */
  output: 'one' | 'list'
  rules?: {
    /** A start picture and references cannot be sent together: references give way. */
    startExcludesReferences?: boolean
    /** The shape follows the start picture: none is sent with one. */
    startOverridesShape?: boolean
  }
  /** Seconds a run usually takes, until the writer's own runs say. */
  typical?: number
  price?: MediaPrice
}

/**
 * The cover model (Start with AI's covers, "Make a cover"): FLUX.2 klein 9B, the quickest picture
 * model that keeps the pictures it is given, so a cover can be refined from itself.
 */
export const COVER_MODEL = 'black-forest-labs/flux-2-klein-9b'

// Read from each model's schema and pricing on Replicate, 11 November 2026; klein 3 December 2026.
export const MEDIA_PICKS: MediaModel[] = [
  {
    provider: 'replicate',
    id: 'prunaai/p-image',
    kind: 'image',
    name: 'P-Image',
    maker: 'Pruna AI',
    blurb: 'The quickest, for trying ideas. It does not use pictures.',
    tags: ['Fastest'],
    picked: true,
    controls: {
      prompt: { field: 'prompt' },
      shape: { field: 'aspect_ratio', values: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'] },
      seed: { field: 'seed' },
    },
    fixed: { disable_safety_checker: false },
    output: 'one',
    typical: 3,
    price: { per: 'image', usd: 0.005 },
  },
  {
    provider: 'replicate',
    id: COVER_MODEL,
    kind: 'image',
    name: 'FLUX.2 klein',
    maker: 'Black Forest Labs',
    blurb: 'Nearly instant, and keeps the pictures you give it. Shiro makes covers with it.',
    tags: ['Instant', '4 references'],
    picked: true,
    controls: {
      prompt: { field: 'prompt' },
      references: { field: 'images', maxItems: 4 },
      shape: {
        field: 'aspect_ratio',
        values: [
          'match_input_image',
          '1:1',
          '16:9',
          '9:16',
          '3:2',
          '2:3',
          '4:3',
          '3:4',
          '4:5',
          '5:4',
        ],
      },
      seed: { field: 'seed' },
    },
    // One megapixel (816 × 1232 at 2:3) is over KDP's smallest cover; go_fast is its 4-step run.
    fixed: { go_fast: true, output_format: 'jpg', output_quality: 95, output_megapixels: '1' },
    output: 'list',
    typical: 2,
    // Billed by the megapixel, out and in: 2 cents a 2:3 cover, its height over a megapixel; a
    // picture kept as a reference costs about as much again.
    price: { per: 'image', usd: 0.02 },
  },
  {
    provider: 'replicate',
    id: 'bytedance/seedream-5-pro',
    kind: 'image',
    name: 'Seedream 5 Pro',
    maker: 'ByteDance',
    blurb: 'Keeps faces and places from the pictures you mention.',
    tags: ['10 references', 'Up to 2K'],
    picked: true,
    controls: {
      prompt: { field: 'prompt' },
      references: { field: 'image_input', maxItems: 10 },
      shape: {
        field: 'aspect_ratio',
        values: ['match_input_image', '1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'],
      },
      quality: { field: 'size', values: ['1K', '2K'], default: '2K' },
    },
    fixed: { output_format: 'png' },
    output: 'list',
    typical: 30,
    price: { per: 'image', usd: { '1K': 0.045, '2K': 0.09 } },
  },
  {
    provider: 'replicate',
    id: 'openai/gpt-image-2.6-flare',
    kind: 'image',
    name: 'GPT Image 2.6 Flare',
    maker: 'OpenAI',
    blurb: 'Best with lettering: signs, posters, a page of a letter.',
    tags: ['Lettering', 'References'],
    picked: true,
    controls: {
      prompt: { field: 'prompt' },
      references: { field: 'input_images', maxItems: 10 },
      shape: {
        field: 'aspect_ratio',
        values: ['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16'],
      },
      quality: { field: 'quality', values: ['low', 'medium', 'high'], default: 'medium' },
    },
    // Its default quality, auto, is billed as xhigh: Shiro always sends one.
    fixed: { number_of_images: 1, moderation: 'auto', output_format: 'png' },
    more: {
      background: {
        type: 'string',
        title: 'Background',
        enum: ['auto', 'transparent', 'opaque'],
        default: 'auto',
        description: 'Transparent works for a figure you will place on something else.',
      },
    },
    output: 'list',
    typical: 25,
    price: { per: 'image', usd: { low: 0.05, medium: 0.09, high: 0.128 } },
  },
  {
    provider: 'replicate',
    id: 'alibaba/wan-3',
    kind: 'video',
    name: 'Wan 3',
    maker: 'Alibaba',
    blurb: 'Up to 1080p and 30 seconds, from words or a first picture.',
    tags: ['Up to 1080p', '30 s'],
    picked: true,
    controls: {
      prompt: { field: 'prompt' },
      negative: { field: 'negative_prompt' },
      start: { field: 'image', single: true },
      shape: { field: 'aspect_ratio', values: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4'] },
      quality: { field: 'resolution', values: ['480p', '720p', '1080p'], default: '720p' },
      length: { field: 'duration', values: [5, 10, 15, 30], min: 2, max: 30, default: 5 },
      seed: { field: 'seed' },
    },
    fixed: { enable_prompt_expansion: true },
    rules: { startOverridesShape: true },
    output: 'one',
    typical: 90,
    price: { per: 'second', usd: { '480p': 0.035, '720p': 0.07, '1080p': 0.14 } },
  },
  {
    provider: 'replicate',
    id: 'bytedance/seedance-2.5',
    kind: 'video',
    name: 'Seedance 2.5',
    maker: 'ByteDance',
    blurb: 'With sound. Keeps faces from up to 30 pictures, or starts from one.',
    tags: ['Sound', '30 references'],
    picked: true,
    controls: {
      prompt: { field: 'prompt' },
      start: { field: 'image', single: true },
      end: { field: 'last_frame_image', single: true },
      references: { field: 'reference_images', maxItems: 30 },
      shape: {
        field: 'aspect_ratio',
        values: ['adaptive', '16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
      },
      quality: { field: 'resolution', values: ['480p', '720p'], default: '720p' },
      // -1 lets the model pick a length; Shiro keeps it fixed, so the credits are known.
      length: { field: 'duration', values: [5, 10, 15, 30], min: 2, max: 30, default: 5 },
      sound: { field: 'generate_audio', default: true },
      seed: { field: 'seed' },
    },
    fixed: { watermark: false, output_format: 'mp4' },
    rules: { startExcludesReferences: true },
    output: 'one',
    typical: 120,
    price: { per: 'second', usd: { '480p': 0.1028, '720p': 0.2312 } },
  },
]

/** fal's spelling of a ratio for `image_size`. */
const FAL_SIZES: Record<string, string> = {
  '1:1': 'square_hd',
  '3:4': 'portrait_4_3',
  '4:3': 'landscape_4_3',
  '9:16': 'portrait_16_9',
  '16:9': 'landscape_16_9',
}
const falSize = { field: 'image_size', values: Object.keys(FAL_SIZES), map: FAL_SIZES }

/**
 * The picks on fal, for writers with their own fal key (read from fal's schemas, 12 November 2026).
 * P-Image is not on fal. Each mode is its own endpoint; `routes` says which.
 */
/** A pick by its Replicate id, for the other providers' copies of it. */
const pickOf = (id: string) => MEDIA_PICKS.find((m) => m.id === id)!

export const FAL_PICKS: MediaModel[] = [
  {
    ...pickOf('bytedance/seedream-5-pro'),
    provider: 'fal',
    id: 'bytedance/seedream/v5/pro/text-to-image',
    routes: { references: 'bytedance/seedream/v5/pro/edit' },
    pick: 'bytedance/seedream-5-pro',
    tags: ['10 references'],
    controls: {
      prompt: { field: 'prompt' },
      references: { field: 'image_urls', maxItems: 10 },
      shape: falSize,
    },
    fixed: { output_format: 'png', num_images: 1 },
    output: 'list',
    price: undefined,
  },
  {
    ...pickOf('openai/gpt-image-2.6-flare'),
    provider: 'fal',
    id: 'openai/gpt-image-2.6/flare/text-to-image',
    routes: { references: 'openai/gpt-image-2.6/flare/edit' },
    pick: 'openai/gpt-image-2.6-flare',
    controls: {
      prompt: { field: 'prompt' },
      references: { field: 'image_urls', maxItems: 16 },
      shape: falSize,
      quality: { field: 'quality', values: ['low', 'medium', 'high'], default: 'medium' },
    },
    fixed: { num_images: 1, output_format: 'png' },
    output: 'list',
    price: undefined,
  },
  {
    ...pickOf('alibaba/wan-3'),
    provider: 'fal',
    id: 'alibaba/wan-3.0/text-to-video',
    routes: { start: 'alibaba/wan-3.0/image-to-video' },
    pick: 'alibaba/wan-3',
    tags: ['Sound', 'Up to 1080p'],
    controls: {
      prompt: { field: 'prompt' },
      start: { field: 'start_image_url', single: true },
      end: { field: 'end_image_url', single: true },
      shape: { field: 'aspect_ratio', values: ['adaptive', '16:9', '4:3', '1:1', '3:4', '9:16'] },
      quality: { field: 'resolution', values: ['480p', '720p', '1080p'], default: '720p' },
      length: { field: 'duration', values: [5, 10, 15, 30], min: 2, max: 30, default: 5 },
      sound: { field: 'audio', default: true },
      seed: { field: 'seed' },
    },
    fixed: { enable_prompt_expansion: true },
    rules: undefined,
    price: undefined,
  },
  {
    ...pickOf('bytedance/seedance-2.5'),
    provider: 'fal',
    id: 'bytedance/seedance-2.5/us/text-to-video',
    routes: {
      start: 'bytedance/seedance-2.5/us/image-to-video',
      references: 'bytedance/seedance-2.5/us/reference-to-video',
    },
    pick: 'bytedance/seedance-2.5',
    controls: {
      prompt: { field: 'prompt' },
      start: { field: 'image_url', single: true },
      end: { field: 'end_image_url', single: true },
      references: { field: 'image_urls', maxItems: 30 },
      shape: {
        field: 'aspect_ratio',
        values: ['auto', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
      },
      quality: { field: 'resolution', values: ['480p', '720p', '1080p'], default: '720p' },
      length: {
        field: 'duration',
        values: [5, 10, 15, 30],
        min: 4,
        max: 30,
        default: 5,
        asString: true,
      },
      sound: { field: 'generate_audio', default: true },
    },
    // From a start picture the shape is always the picture's.
    rules: { startExcludesReferences: true, startOverridesShape: true },
    fixed: undefined,
    price: undefined,
  },
]

/** Siray's sizes for GPT Image, by ratio: the smallest it offers for each. */
const SIRAY_GPT_SIZES: Record<string, string> = {
  '1:1': '1024x1024',
  '3:4': '768x1024',
  '4:3': '1024x768',
  '2:3': '1024x1536',
  '3:2': '1536x1024',
  '9:16': '1440x2560',
  '16:9': '2560x1440',
}

/**
 * The picks on Siray, for writers with their own Siray key (read from Siray's model specs,
 * 12 November 2026). P-Image is not on Siray, and Seedream 5 Pro only in an uncensored
 * ("spicy") variant, which Shiro does not pick for writers; either can be added by hand. Siray
 * also splits a model by mode: `routes` names the model for each.
 */
export const SIRAY_PICKS: MediaModel[] = [
  {
    ...pickOf('openai/gpt-image-2.6-flare'),
    provider: 'siray',
    id: 'openai/gpt-image-2.6-flare-t2i',
    routes: { references: 'openai/gpt-image-2.6-flare-edit' },
    pick: 'openai/gpt-image-2.6-flare',
    controls: {
      prompt: { field: 'prompt' },
      references: { field: 'images', maxItems: 16 },
      shape: { field: 'size', values: Object.keys(SIRAY_GPT_SIZES), map: SIRAY_GPT_SIZES },
      quality: { field: 'quality', values: ['low', 'medium', 'high'], default: 'medium' },
    },
    fixed: { n: 1, output_format: 'png', moderation: 'auto' },
    output: 'list',
    price: undefined,
  },
  {
    ...pickOf('alibaba/wan-3'),
    provider: 'siray',
    id: 'alibaba/wan-3.0-t2v',
    routes: { start: 'alibaba/wan-3.0-i2v', references: 'alibaba/wan-3.0-ref2v' },
    pick: 'alibaba/wan-3',
    tags: ['Sound', 'Up to 1080p'],
    controls: {
      prompt: { field: 'prompt' },
      start: { field: 'image', single: true },
      end: { field: 'end_image', single: true },
      references: { field: 'images', maxItems: 10 },
      shape: { field: 'aspect_ratio', values: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4'] },
      quality: { field: 'size', values: ['480p', '720p', '1080p'], default: '720p' },
      length: { field: 'duration', values: [5, 10, 15, 30], min: 2, max: 30, default: 5 },
      sound: { field: 'audio_enable', default: true },
      seed: { field: 'seed' },
    },
    fixed: { prompt_expansion_enable: true },
    rules: { startExcludesReferences: true },
    price: undefined,
  },
  {
    ...pickOf('bytedance/seedance-2.5'),
    provider: 'siray',
    id: 'bytedance/seedance-2.5-t2v',
    routes: { start: 'bytedance/seedance-2.5-i2v', references: 'bytedance/seedance-2.5-ref2v' },
    pick: 'bytedance/seedance-2.5',
    controls: {
      prompt: { field: 'prompt' },
      start: { field: 'image', single: true },
      end: { field: 'end_image', single: true },
      references: { field: 'images', maxItems: 30 },
      shape: {
        field: 'aspect_ratio',
        values: ['adaptive', '16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
      },
      quality: { field: 'size', values: ['480p', '720p', '1080p'], default: '720p' },
      length: { field: 'duration', values: [5, 10, 15, 30], min: 4, max: 30, default: 5 },
      sound: { field: 'audio_enable', default: true },
    },
    // Siray asks for a shape even from a start picture, so the shape is always sent.
    rules: { startExcludesReferences: true },
    fixed: undefined,
    price: undefined,
  },
]

/** A pick as another provider spells it, when that provider has it. */
export function pickOn(provider: MediaProvider, pick: string): MediaModel | undefined {
  if (provider === 'replicate') return MEDIA_PICKS.find((m) => m.id === pick)
  return (provider === 'fal' ? FAL_PICKS : SIRAY_PICKS).find((m) => m.pick === pick)
}

/** The picks a provider runs: all six on Replicate, four on fal, three on Siray. */
export const picksOn = (provider: MediaProvider): MediaModel[] =>
  provider === 'replicate' ? MEDIA_PICKS : provider === 'fal' ? FAL_PICKS : SIRAY_PICKS

/**
 * Where a run goes: on fal the endpoint, on Siray the model, for a start picture or for pictures to
 * keep when the model has one; else the model's own.
 */
export function endpointOf(m: MediaModel, a: Pick<MediaAsk, 'start' | 'references'>): string {
  if (a.start && m.routes?.start) return m.routes.start
  if (
    a.references?.length &&
    m.routes?.references &&
    !(a.start && m.rules?.startExcludesReferences)
  )
    return m.routes.references
  return m.id
}

/** Shiro Cloud runs the picks on its own Replicate account. */
export const cloudMediaModel = (id: string) => MEDIA_PICKS.find((m) => m.id === id)

/** What the builder asks for, in Shiro's controls. Pictures are data URLs or https links. */
export interface MediaAsk {
  model: string
  prompt: string
  negative?: string
  references?: string[]
  start?: string
  end?: string
  shape?: string
  quality?: string
  length?: number
  sound?: boolean
  seed?: number
  /** Values for the ⋯ panel's fields, by field name. */
  more?: Record<string, unknown>
}

/** "3:4" as a number, or null for values that are not a ratio ("adaptive"). */
export function ratioOf(v: string | number): number | null {
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(String(v))
  return m ? Number(m[1]) / Number(m[2]) : null
}

/** The shape the model takes that is nearest `want`, or its first ratio. */
export function nearestShape(values: (string | number)[], want: string): string | undefined {
  if (values.includes(want)) return want
  const r = ratioOf(want)
  const ratios = values.map(String).filter((v) => ratioOf(v) !== null)
  if (r === null) return ratios[0]
  let best: string | undefined
  let gap = Infinity
  for (const v of ratios) {
    const d = Math.abs(Math.log(ratioOf(v)! / r))
    if (d < gap) {
      gap = d
      best = v
    }
  }
  return best
}

const nearestNumber = (values: number[], want: number) =>
  values.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a), values[0]!)

function fitMore(p: SchemaProp, v: unknown): unknown {
  if (p.enum) return p.enum.includes(v as string | number) ? v : undefined
  if (p.type === 'boolean') return typeof v === 'boolean' ? v : undefined
  if (p.type === 'integer' || p.type === 'number') {
    const n = Number(v)
    if (!Number.isFinite(n)) return undefined
    const lo = p.minimum ?? -Infinity
    const hi = p.maximum ?? Infinity
    const c = Math.min(hi, Math.max(lo, n))
    return p.type === 'integer' ? Math.round(c) : c
  }
  if (p.type === 'array')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : undefined
  return typeof v === 'string' && v !== '' ? v : undefined
}

/** A value as the model spells it. */
const spelled = (c: ControlField, v: string | number) =>
  c.map && String(v) in c.map ? c.map[String(v)] : v

/** The model's input for an ask: its own field names and values, with the fixed ones. */
export function buildInput(m: MediaModel, a: MediaAsk): Record<string, unknown> {
  const c = m.controls
  const out: Record<string, unknown> = { ...m.fixed }
  if (c.prompt) out[c.prompt.field] = a.prompt
  if (c.negative && a.negative?.trim()) out[c.negative.field] = a.negative.trim()
  const start = c.start ? a.start : undefined
  if (start) out[c.start!.field] = start
  if (c.end && a.end && start) out[c.end.field] = a.end
  const refs = (a.references ?? []).filter(Boolean)
  if (c.references && refs.length && !(start && m.rules?.startExcludesReferences)) {
    const r = c.references
    out[r.field] = r.single ? refs[0] : refs.slice(0, r.maxItems ?? refs.length)
  }
  if (c.shape && a.shape && !(start && m.rules?.startOverridesShape)) {
    const v = c.shape.values ? nearestShape(c.shape.values, a.shape) : a.shape
    if (v) out[c.shape.field] = spelled(c.shape, v)
  }
  const quality = a.quality ?? (c.quality?.default as string | undefined)
  if (c.quality && quality && (!c.quality.values || c.quality.values.includes(quality)))
    out[c.quality.field] = spelled(c.quality, quality)
  if (c.length) {
    const l = c.length
    let n = a.length ?? (typeof l.default === 'number' ? l.default : undefined)
    if (n !== undefined) {
      if (l.min !== undefined) n = Math.max(l.min, n)
      if (l.max !== undefined) n = Math.min(l.max, n)
      const ints = l.values?.filter((x): x is number => typeof x === 'number')
      if (ints?.length && (l.min === undefined || l.max === undefined)) n = nearestNumber(ints, n)
      const whole = Math.round(n)
      out[l.field] = l.asString ? String(whole) : spelled(l, whole)
    }
  }
  if (c.sound) {
    const s = a.sound ?? (typeof c.sound.default === 'boolean' ? c.sound.default : undefined)
    if (s !== undefined) out[c.sound.field] = s
  }
  if (c.seed && a.seed !== undefined) out[c.seed.field] = a.seed
  if (c.count && !(c.count.field in out)) out[c.count.field] = 1
  for (const [k, v] of Object.entries(a.more ?? {})) {
    const p = m.more?.[k]
    if (!p) continue
    const fit = fitMore(p, v)
    if (fit !== undefined) out[k] = fit
  }
  return out
}

/** The quality a run uses: the one asked for, else the model's default. */
export const qualityOf = (m: MediaModel, a: Pick<MediaAsk, 'quality'>) =>
  a.quality ?? (m.controls.quality?.default as string | undefined)

/** The length a run uses, in seconds, for a short. */
export function lengthOf(m: MediaModel, a: Pick<MediaAsk, 'length'>): number {
  const l = m.controls.length
  const n = a.length ?? (typeof l?.default === 'number' ? l.default : 5)
  return Math.min(l?.max ?? n, Math.max(l?.min ?? n, n))
}

/** What a run costs in US dollars, when the model's price is known. */
export function mediaUsd(m: MediaModel, a: MediaAsk): number | undefined {
  const p = m.price
  if (!p) return undefined
  const q = qualityOf(m, a)
  const unit = typeof p.usd === 'number' ? p.usd : q !== undefined ? p.usd[q] : undefined
  if (unit === undefined) return undefined
  return p.per === 'image' ? unit : unit * lengthOf(m, a)
}

/** Credits for one run on Shiro Cloud, rounded up. */
export function mediaCredits(m: MediaModel, a: MediaAsk): number {
  const usd = mediaUsd(m, a)
  return usd === undefined ? 0 : Math.ceil(usd / CREDIT_USD - 1e-9)
}
