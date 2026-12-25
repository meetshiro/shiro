import type { Control, ControlField, MediaKind, MediaModel, SchemaProp } from './spec'
import { ratioOf } from './spec'

/**
 * A model a writer adds with their own Replicate or fal key: Shiro reads its OpenAPI schema and
 * guesses which field plays which control, by name and type. The writer checks the guess before
 * using it (Settings › Keys › Replicate or fal › Add a model).
 */

/** What Replicate says about a model: `GET /v1/models/{owner}/{name}`. */
export interface ReplicateModelInfo {
  owner: string
  name: string
  description?: string | null
  is_official?: boolean
  latest_version?: { id: string; openapi_schema?: OpenApi } | null
}

/** What fal says about an endpoint: `GET /v1/models?endpoint_id=…&expand=openapi-3.0`. */
export interface FalModelInfo {
  endpoint_id: string
  metadata?: { display_name?: string; category?: string; description?: string }
  openapi?: OpenApi
}

interface OpenApi {
  info?: { title?: string; description?: string }
  paths?: Record<
    string,
    { post?: { requestBody?: { content?: Record<string, { schema?: InlineSchema }> } } }
  >
  components?: {
    schemas?: Record<
      string,
      {
        properties?: Record<string, RawProp>
        required?: string[]
        type?: string
        enum?: unknown[]
        items?: unknown
      }
    >
  }
}

type Part = { $ref?: string; enum?: (string | number)[]; type?: string }
type InlineSchema = { $ref?: string; properties?: Record<string, RawProp>; required?: string[] }
type RawProp = SchemaProp & { allOf?: Part[]; anyOf?: Part[]; oneOf?: Part[] }

/** `owner/name` from a name, a replicate.com link or an API link; null when it is neither. */
export function replicateModelId(text: string): string | null {
  const s = text.trim().replace(/[?#].*$/, '')
  const m =
    /^(?:https?:\/\/)?(?:www\.)?replicate\.com\/([\w.-]+)\/([\w.-]+)/i.exec(s) ??
    /^(?:https?:\/\/)?api\.replicate\.com\/v1\/models\/([\w.-]+)\/([\w.-]+)/i.exec(s) ??
    /^([\w.-]+)\/([\w.-]+)$/.exec(s)
  if (!m) return null
  const owner = m[1]!
  const name = m[2]!
  if (['account', 'collections', 'explore', 'docs', 'pricing', 'blog'].includes(owner)) return null
  return `${owner}/${name}`
}

/**
 * A fal endpoint from its id ("bytedance/seedream/v5/pro/edit") or its fal.ai link; null when it
 * is neither.
 */
export function falModelId(text: string): string | null {
  const s = text
    .trim()
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
  const link = /^(?:https?:\/\/)?(?:www\.)?fal\.ai\/models\/(.+)$/i.exec(s)
  const id = (link ? link[1]! : s).replace(/\/(api|playground|llms\.txt)$/i, '')
  return /^[\w.-]+(\/[\w.-]+)+$/.test(id) ? id : null
}

/**
 * The schema a run's input follows: the one its POST takes (by reference, or written inline as
 * Siray's are), else `Input`, else one named …Input.
 */
function inputSchema(schema: OpenApi | undefined): { name?: string; s?: InlineSchema } {
  const all = schema?.components?.schemas ?? {}
  for (const [path, item] of Object.entries(schema?.paths ?? {})) {
    if (path.includes('{')) continue
    const body = item.post?.requestBody?.content?.['application/json']?.schema
    if (body?.$ref) {
      const name = body.$ref.split('/').pop()!
      return { name, s: all[name] }
    }
    if (body?.properties) return { s: body }
  }
  const name = all.Input ? 'Input' : Object.keys(all).find((k) => /Input$/.test(k))
  return { ...(name ? { name, s: all[name] } : {}) }
}

/** `owner/name` of a Siray model from its name, its console link or its docs link. */
export function sirayModelId(text: string): string | null {
  const s = text
    .trim()
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
  const link = /^(?:https?:\/\/)?console\.siray\.ai\/model-detail\/([\w.-]+\/[\w.-]+)$/i.exec(s)
  const id = link ? link[1]! : s
  return /^[\w.-]+\/[\w.-]+$/.test(id) ? id : null
}

/** The input properties of a schema, with enums behind `$ref` and in `anyOf` written in. */
export function inputProps(schema: OpenApi | undefined): {
  props: Record<string, SchemaProp>
  required: string[]
  outputList: boolean
} {
  const all = schema?.components?.schemas ?? {}
  const { name, s: found } = inputSchema(schema)
  const input = found ?? { properties: {} }
  const props: Record<string, SchemaProp> = {}
  for (const [k, raw] of Object.entries(input.properties ?? {})) {
    const { allOf, anyOf, oneOf, ...p } = raw
    for (const part of [...(allOf ?? []), ...(anyOf ?? []), ...(oneOf ?? [])]) {
      const e = part.$ref ? all[part.$ref.split('/').pop()!] : part
      if (e?.enum && !p.enum)
        Object.assign(p, { enum: e.enum, type: p.type ?? part.type ?? e.type })
      else if (!p.type && (part.type ?? e?.type) && !part.$ref) p.type = part.type
    }
    props[k] = p
  }
  const outName = name?.replace(/Input$/, 'Output')
  const out = (outName && all[outName]) || all.Output
  return { props, required: input.required ?? [], outputList: out?.type === 'array' }
}

/** fal's `image_size` presets as ratios. */
const PRESETS: Record<string, string> = {
  square_hd: '1:1',
  square: '1:1',
  portrait_4_3: '3:4',
  landscape_4_3: '4:3',
  portrait_16_9: '9:16',
  landscape_16_9: '16:9',
}

/** A field that takes a link: by its format, a name ending in _url(s), or a description saying so. */
const saysUrl = (p: SchemaProp) => /\b(data )?url\b/i.test(p.description ?? '')
const isUri = (n: string, p: SchemaProp) =>
  p.type === 'string' && !p.enum && (p.format === 'uri' || /_url$/.test(n) || saysUrl(p))
const isUriList = (n: string, p: SchemaProp) =>
  p.type === 'array' &&
  (p.items?.format === 'uri' || /_urls$/.test(n) || saysUrl(p) || saysUrl(p.items ?? {}))
const isNumbers = (p: SchemaProp) =>
  !!p.enum?.length && p.enum.filter((x) => /^\d+$/.test(String(x))).length >= 2
/** Fields Shiro never draws: secrets, and the plumbing whose defaults are right. */
const HIDDEN = /api_key|token|password|secret|webhook|end_user_id/i
const PLUMBING =
  /^(output_|disable_safety|enable_safety|safety_checker|watermark|go_fast|return_|sync_mode)/i

/** "3:4" for 768 × 1024, when the size is one of the ratios Shiro names; else null. */
function ratioName(w: number, h: number): string | null {
  const r = w / h
  const names = ['1:1', '3:4', '4:3', '2:3', '3:2', '9:16', '16:9', '4:5', '5:4', '21:9', '9:21']
  for (const n of names) if (Math.abs(Math.log(ratioOf(n)! / r)) < 0.02) return n
  return null
}

/** Shiro's controls guessed from a schema's input properties, and the rest for ⋯. */
function guess(
  props: Record<string, SchemaProp>,
  required: string[],
  looksVideo: boolean,
): { controls: MediaModel['controls']; more: Record<string, SchemaProp>; kind: MediaKind } {
  const names = Object.keys(props)
  const used = new Set<string>()
  const controls: MediaModel['controls'] = {}
  const take = (c: Control, field: string | undefined, extra: Partial<ControlField> = {}) => {
    if (!field || used.has(field) || controls[c]) return
    used.add(field)
    const p = props[field]!
    controls[c] = {
      field,
      ...(p.enum ? { values: p.enum } : {}),
      ...(p.minimum !== undefined ? { min: p.minimum } : {}),
      ...(p.maximum !== undefined ? { max: p.maximum } : {}),
      ...(p.maxItems !== undefined ? { maxItems: p.maxItems } : {}),
      ...(typeof p.default === 'string' ||
      typeof p.default === 'number' ||
      typeof p.default === 'boolean'
        ? { default: p.default }
        : {}),
      ...extra,
    }
  }
  const find = (re: RegExp, ok: (n: string, p: SchemaProp) => boolean) =>
    names.find((n) => re.test(n) && ok(n, props[n]!) && !used.has(n) && !HIDDEN.test(n))
  const kind: MediaKind = looksVideo ? 'video' : 'image'

  take(
    'prompt',
    find(/^prompt$/, (_, p) => p.type === 'string') ??
      find(/prompt|text|caption/, (_, p) => p.type === 'string' && !p.enum) ??
      required.find((n) => props[n]?.type === 'string'),
  )
  take(
    'negative',
    find(/negative/, (_, p) => p.type === 'string'),
  )
  take('end', find(/last_frame|end_image|tail_image/, isUri), { single: true })
  if (kind === 'video')
    take(
      'start',
      find(
        /^(image|image_url|start_image|start_image_url|first_frame|first_frame_image|first_frame_url|input_image|init_image)$/,
        isUri,
      ),
      { single: true },
    )
  take('references', find(/image/, isUriList))
  if (!controls.references) take('references', find(/image|reference/, isUri), { single: true })
  const ratio = find(
    /^aspect_ratio$|^aspect$|^ratio$/,
    (_, p) => !!p.enum?.some((x) => ratioOf(x) !== null),
  )
  const pixels = ratio
    ? undefined
    : find(
        /^size$|^image_size$|^resolution$/,
        (_, p) => !!p.enum?.some((x) => /^\d+x\d+$/.test(String(x))),
      )
  if (ratio) take('shape', ratio)
  else if (pixels) {
    // Sizes in pixels ("768x1024"): shown as ratios, the smallest size for each.
    const map: Record<string, string> = {}
    const area: Record<string, number> = {}
    for (const x of props[pixels]!.enum!.map(String)) {
      const m = /^(\d+)x(\d+)$/.exec(x)
      if (!m) continue
      const w = Number(m[1])
      const h = Number(m[2])
      const r = ratioName(w, h)
      if (!r || (area[r] !== undefined && area[r]! <= w * h)) continue
      map[r] = x
      area[r] = w * h
    }
    take('shape', pixels, { values: Object.keys(map), map, default: undefined })
  } else {
    // fal's presets: shown as ratios, sent by their names.
    const size = find(/^image_size$|^size$/, (_, p) => !!p.enum?.some((x) => String(x) in PRESETS))
    if (size) {
      const presets = props[size]!.enum!.map(String).filter((x) => x in PRESETS)
      const map: Record<string, string> = {}
      for (const x of presets) map[PRESETS[x]!] ??= x
      take('shape', size, { values: Object.keys(map), map, default: undefined })
    }
  }
  take(
    'quality',
    find(
      /resolution|size|quality/,
      (_, p) =>
        !!p.enum?.length &&
        p.enum.every((x) =>
          /^(\d+(\.\d+)?k|\d+p|low|medium|high|xhigh|max|auto|standard|hd|fast|best)$/i.test(
            String(x),
          ),
        ),
    ),
  )
  const len = find(
    /^(duration|seconds|length)$/,
    (_, p) => p.type === 'integer' || p.type === 'number',
  )
  if (len) {
    // A long list of lengths (Siray's 2 to 30) is offered as a few, within its range.
    const nums = (props[len]!.enum ?? []).map(Number).filter((x) => x > 0)
    take(
      'length',
      len,
      nums.length
        ? {
            values: [5, 10, 15, 30].filter((x) => nums.includes(x)),
            min: Math.min(...nums),
            max: Math.max(...nums),
            default: nums.includes(5) ? 5 : nums[0],
          }
        : {},
    )
  } else {
    const text = find(/^(duration|seconds|length)$/, (_, p) => isNumbers(p))
    if (text) {
      const nums = props[text]!.enum!.filter((x) => /^\d+$/.test(String(x))).map(Number)
      take('length', text, {
        values: nums.filter((x) => [5, 10, 15, 30].includes(x)),
        min: Math.min(...nums),
        max: Math.max(...nums),
        default: nums.includes(5) ? 5 : nums[0],
        asString: true,
      })
    }
  }
  take(
    'sound',
    find(/audio|sound/, (_, p) => p.type === 'boolean'),
  )
  take(
    'seed',
    find(/^seed$/, (_, p) => p.type === 'integer'),
  )
  take(
    'count',
    find(/^(num_outputs|number_of_images|num_images|n)$/, (_, p) => p.type === 'integer'),
  )

  const more: Record<string, SchemaProp> = {}
  for (const n of names)
    if (!used.has(n) && !HIDDEN.test(n) && !PLUMBING.test(n) && props[n]!.format !== 'password')
      more[n] = props[n]!
  return { controls, more, kind }
}

const DURATION = /^(duration|num_frames|fps|frames_per_second|seconds)$/

/** A spec guessed from a Replicate model's schema. Fields no control takes go to the ⋯ panel. */
export function guessModel(info: ReplicateModelInfo, kind?: MediaKind): MediaModel {
  const v = info.latest_version
  const { props, required, outputList } = inputProps(v?.openapi_schema)
  const looksVideo =
    kind === 'video' ||
    (kind === undefined &&
      (Object.keys(props).some((n) => DURATION.test(n)) ||
        /\bvideo\b/i.test(info.description ?? '')))
  const g = guess(props, required, looksVideo)
  return {
    provider: 'replicate',
    id: `${info.owner}/${info.name}`,
    ...(info.is_official || !v?.id ? {} : { version: v.id }),
    kind: g.kind,
    name: info.name,
    maker: info.owner,
    ...(info.description ? { blurb: info.description.slice(0, 160) } : {}),
    controls: g.controls,
    ...(g.controls.count ? { fixed: { [g.controls.count.field]: 1 } } : {}),
    more: g.more,
    output: outputList ? 'list' : 'one',
  }
}

/** A spec guessed from a fal endpoint's schema. Its category says whether it makes video. */
export function guessFalModel(info: FalModelInfo, kind?: MediaKind): MediaModel {
  const { props, required } = inputProps(info.openapi)
  const category = info.metadata?.category ?? ''
  const looksVideo =
    kind === 'video' ||
    (kind === undefined &&
      (/video$/.test(category) || (!category && Object.keys(props).some((n) => DURATION.test(n)))))
  const g = guess(props, required, looksVideo)
  const owner = info.endpoint_id.split('/')[0]!
  return {
    provider: 'fal',
    id: info.endpoint_id,
    kind: g.kind,
    name: info.metadata?.display_name || info.endpoint_id,
    maker: owner === 'fal-ai' ? 'fal' : owner,
    ...(info.metadata?.description ? { blurb: info.metadata.description.slice(0, 160) } : {}),
    controls: g.controls,
    ...(g.controls.count ? { fixed: { [g.controls.count.field]: 1 } } : {}),
    more: g.more,
    output: 'list',
  }
}

/**
 * A spec guessed from a Siray model's spec (`docs.siray.ai/api-reference/openapi-spec/{name}.json`).
 * Its path says whether it makes video; its `model` field is the model's own name, always sent.
 */
export function guessSirayModel(spec: OpenApi, id: string, kind?: MediaKind): MediaModel {
  const { props, required } = inputProps(spec)
  const rest = Object.fromEntries(Object.entries(props).filter(([k]) => k !== 'model'))
  const video = Object.keys(spec.paths ?? {}).some((p) => /\/video\//.test(p))
  const g = guess(rest, required, kind ? kind === 'video' : video)
  const title = spec.info?.title?.replace(/\s+API$/, '')
  return {
    provider: 'siray',
    id,
    kind: g.kind,
    name: title || id.split('/')[1]!,
    maker: id.split('/')[0]!,
    ...(spec.info?.description ? { blurb: spec.info.description.slice(0, 160) } : {}),
    controls: g.controls,
    ...(g.controls.count ? { fixed: { [g.controls.count.field]: 1 } } : {}),
    more: g.more,
    output: 'list',
  }
}

/** A field of the ⋯ panel, as the builder draws it. */
export interface MoreField {
  key: string
  kind: 'choice' | 'toggle' | 'number' | 'text' | 'picture' | 'pictures'
  title: string
  description?: string
  options?: (string | number)[]
  min?: number
  max?: number
  step?: number
  default?: unknown
}

const titled = (key: string) => {
  const s = key.replace(/_/g, ' ').trim()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** The ⋯ panel for a model: one control per field, in the schema's order. */
export function moreFields(m: MediaModel): MoreField[] {
  return Object.entries(m.more ?? {})
    .sort((a, b) => (a[1]['x-order'] ?? 99) - (b[1]['x-order'] ?? 99))
    .map(([key, p]) => {
      const base = {
        key,
        title: p.title && p.title.toLowerCase() !== key.replace(/_/g, ' ') ? p.title : titled(key),
        ...(p.description ? { description: p.description } : {}),
        ...(p.default !== undefined ? { default: p.default } : {}),
      }
      if (p.enum) return { ...base, kind: 'choice' as const, options: p.enum }
      if (p.type === 'boolean') return { ...base, kind: 'toggle' as const }
      if (p.type === 'integer' || p.type === 'number')
        return {
          ...base,
          kind: 'number' as const,
          ...(p.minimum !== undefined ? { min: p.minimum } : {}),
          ...(p.maximum !== undefined ? { max: p.maximum } : {}),
          step: p.type === 'integer' ? 1 : 0.1,
        }
      if (isUriList(key, p)) return { ...base, kind: 'pictures' as const }
      if (isUri(key, p)) return { ...base, kind: 'picture' as const }
      return { ...base, kind: 'text' as const }
    })
}
