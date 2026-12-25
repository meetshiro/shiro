import { describe, expect, it } from 'vitest'
import {
  buildInput,
  cloudMediaModel,
  COVER_MODEL,
  guessModel,
  mediaCredits,
  MEDIA_PICKS,
  moreFields,
  nearestShape,
  outputUrls,
  readReplicateModel,
  replicateMedia,
  replicateModelId,
  runMedia,
  type MediaModel,
} from '../src'
import schemas from './fixtures/replicate-schemas.json'

const pick = (id: string) => MEDIA_PICKS.find((m) => m.id === id)!
type Call = { url: string; method: string; body?: unknown }

function fakeFetch(routes: [RegExp, (n: number, body: unknown) => unknown, number?][]) {
  const calls: Call[] = []
  const seen = new Map<RegExp, number>()
  const f = (async (url: string, init: RequestInit = {}) => {
    const body =
      typeof init.body === 'string' ? JSON.parse(init.body) : init.body ? init.body : undefined
    calls.push({ url, method: init.method ?? 'GET', body })
    const r = routes.find(([re]) => re.test(url))
    if (!r) return new Response('{}', { status: 404 })
    const n = seen.get(r[0]) ?? 0
    seen.set(r[0], n + 1)
    return Response.json(r[1](n, body), { status: r[2] ?? 200 })
  }) as unknown as typeof fetch
  return { f, calls }
}

describe("Shiro's picks", () => {
  it('offers four image models and two for shorts, all on Cloud', () => {
    expect(MEDIA_PICKS.filter((m) => m.kind === 'image').map((m) => m.id)).toEqual([
      'prunaai/p-image',
      'black-forest-labs/flux-2-klein-9b',
      'bytedance/seedream-5-pro',
      'openai/gpt-image-2.6-flare',
    ])
    expect(MEDIA_PICKS.filter((m) => m.kind === 'video').map((m) => m.id)).toEqual([
      'alibaba/wan-3',
      'bytedance/seedance-2.5',
    ])
    expect(cloudMediaModel('alibaba/wan-3')?.name).toBe('Wan 3')
    expect(cloudMediaModel('someone/else')).toBeUndefined()
  })

  it('sends FLUX.2 klein a 2:3 cover on its quick run, and pictures to keep as images', () => {
    const klein = pick(COVER_MODEL)
    expect(cloudMediaModel(COVER_MODEL)).toBe(klein)
    expect(
      buildInput(klein, { model: COVER_MODEL, prompt: 'A lake at dawn', shape: '2:3', seed: 7 }),
    ).toEqual({
      prompt: 'A lake at dawn',
      aspect_ratio: '2:3',
      seed: 7,
      go_fast: true,
      output_format: 'jpg',
      output_quality: 95,
      output_megapixels: '1',
    })
    const refs = ['a', 'b', 'c', 'd', 'e'].map((x) => `https://x/${x}.png`)
    const input = buildInput(klein, { model: COVER_MODEL, prompt: 'Warmer', references: refs })
    expect(input.images).toEqual(refs.slice(0, 4))
    expect(mediaCredits(klein, { model: COVER_MODEL, prompt: '' })).toBe(20)
  })

  it('sends Seedream its references under its own name, with its default size', () => {
    const input = buildInput(pick('bytedance/seedream-5-pro'), {
      model: 'bytedance/seedream-5-pro',
      prompt: 'Rousse at the wheel',
      references: ['https://x/a.png', 'https://x/b.png'],
      shape: '3:4',
    })
    expect(input).toEqual({
      output_format: 'png',
      prompt: 'Rousse at the wheel',
      image_input: ['https://x/a.png', 'https://x/b.png'],
      aspect_ratio: '3:4',
      size: '2K',
    })
  })

  it('never lets GPT Image fall back to its auto quality', () => {
    const input = buildInput(pick('openai/gpt-image-2.6-flare'), {
      model: 'openai/gpt-image-2.6-flare',
      prompt: 'A shop sign that reads Marr & Daughters',
    })
    expect(input.quality).toBe('medium')
    expect(input.number_of_images).toBe(1)
  })

  it('takes the nearest shape a model has', () => {
    expect(nearestShape(['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'], '4:5')).toBe('3:4')
    expect(nearestShape(['adaptive', '16:9', '9:16'], '21:9')).toBe('16:9')
    const input = buildInput(pick('prunaai/p-image'), {
      model: 'prunaai/p-image',
      prompt: 'Salt flats',
      shape: '21:9',
      references: ['https://x/a.png'],
    })
    expect(input.aspect_ratio).toBe('16:9')
    expect(input).not.toHaveProperty('image_input')
  })

  it('lets Seedance drop references once it starts from a picture', () => {
    const m = pick('bytedance/seedance-2.5')
    const base = { model: m.id, prompt: 'Rain on the quay', references: ['https://x/r.png'] }
    expect(buildInput(m, base)).toMatchObject({
      reference_images: ['https://x/r.png'],
      duration: 5,
      resolution: '720p',
      generate_audio: true,
      watermark: false,
    })
    const started = buildInput(m, { ...base, start: 'https://x/s.png', length: 45, sound: false })
    expect(started).toMatchObject({ image: 'https://x/s.png', duration: 30, generate_audio: false })
    expect(started).not.toHaveProperty('reference_images')
  })

  it('lets Wan follow the start picture rather than a shape', () => {
    const m = pick('alibaba/wan-3')
    const input = buildInput(m, {
      model: m.id,
      prompt: 'Push in',
      start: 'https://x/s.png',
      shape: '9:16',
      negative: ' text, logos ',
    })
    expect(input).not.toHaveProperty('aspect_ratio')
    expect(input).toMatchObject({ image: 'https://x/s.png', negative_prompt: 'text, logos' })
  })

  it('prices a run in credits from Replicate’s list prices', () => {
    expect(mediaCredits(pick('prunaai/p-image'), { model: '', prompt: '' })).toBe(5)
    expect(
      mediaCredits(pick('bytedance/seedream-5-pro'), { model: '', prompt: '', quality: '1K' }),
    ).toBe(45)
    expect(
      mediaCredits(pick('bytedance/seedance-2.5'), {
        model: '',
        prompt: '',
        quality: '720p',
        length: 5,
      }),
    ).toBe(1156)
    expect(
      mediaCredits(pick('alibaba/wan-3'), { model: '', prompt: '', quality: '1080p', length: 10 }),
    ).toBe(1400)
  })
})

describe('a model the writer adds', () => {
  const info = (id: keyof typeof schemas, official = true) => {
    const [owner, name] = id.split('/')
    return {
      owner: owner!,
      name: name!,
      is_official: official,
      latest_version: { id: 'v123', openapi_schema: schemas[id] },
    }
  }

  it('reads a model from a name or a link', () => {
    expect(replicateModelId('black-forest-labs/flux-kontext-pro')).toBe(
      'black-forest-labs/flux-kontext-pro',
    )
    expect(replicateModelId('https://replicate.com/alibaba/wan-3/api?x=1')).toBe('alibaba/wan-3')
    expect(replicateModelId('https://api.replicate.com/v1/models/openai/gpt-image-2.6-flare')).toBe(
      'openai/gpt-image-2.6-flare',
    )
    expect(replicateModelId('https://replicate.com/collections/text-to-image')).toBeNull()
    expect(replicateModelId('just words')).toBeNull()
  })

  it('guesses FLUX Kontext’s fields and leaves the rest for the ⋯ panel', () => {
    const m = guessModel(info('black-forest-labs/flux-kontext-pro'))
    expect(m.kind).toBe('image')
    expect(m.version).toBeUndefined()
    expect(m.controls.prompt?.field).toBe('prompt')
    expect(m.controls.references).toMatchObject({ field: 'input_image', single: true })
    expect(m.controls.shape?.field).toBe('aspect_ratio')
    expect(m.controls.shape?.values).toContain('match_input_image')
    expect(m.controls.seed?.field).toBe('seed')
    expect(Object.keys(m.more ?? {}).sort()).toEqual(['prompt_upsampling', 'safety_tolerance'])
    expect(m.output).toBe('one')
    expect(moreFields(m).map((f) => [f.key, f.kind])).toEqual([
      ['safety_tolerance', 'number'],
      ['prompt_upsampling', 'toggle'],
    ])
    expect(buildInput(m, { model: m.id, prompt: 'p', references: ['a', 'b'] }).input_image).toBe(
      'a',
    )
  })

  it('reads a short’s first picture, length and quality, and pins a community version', () => {
    const m = guessModel(info('alibaba/wan-3', false))
    expect(m.kind).toBe('video')
    expect(m.version).toBe('v123')
    expect(m.controls.start).toMatchObject({ field: 'image', single: true })
    expect(m.controls.negative?.field).toBe('negative_prompt')
    expect(m.controls.quality?.values).toEqual(['480p', '720p', '1080p'])
    expect(m.controls.length).toMatchObject({ field: 'duration', min: 2, max: 30 })
    expect(Object.keys(m.more ?? {})).toEqual(['enable_prompt_expansion'])
  })

  it('never draws a key field, and turns the count field into one image', () => {
    const m = guessModel(info('openai/gpt-image-2.6-flare'))
    expect(m.controls.references?.field).toBe('input_images')
    expect(m.controls.quality?.field).toBe('quality')
    expect(m.fixed).toEqual({ number_of_images: 1 })
    expect(m.more).not.toHaveProperty('openai_api_key')
    expect(m.more).not.toHaveProperty('output_format')
    expect(m.output).toBe('list')
  })
})

describe('running on Replicate', () => {
  const wait = async () => {}

  it('runs an official model by name and a community one by version', async () => {
    const { f, calls } = fakeFetch([
      [
        /\/predictions\/p1$/,
        (n) =>
          n
            ? { id: 'p1', status: 'succeeded', output: ['https://r/o.png'] }
            : { id: 'p1', status: 'processing' },
      ],
      [/\/predictions$/, () => ({ id: 'p1', status: 'starting' })],
    ])
    const r = replicateMedia({ baseURL: 'https://api.replicate.com/v1', apiKey: 'r8_k', fetch: f })
    const seedream = pick('bytedance/seedream-5-pro')
    const urls = await runMedia(r, seedream, { model: seedream.id, prompt: 'Harbour' }, { wait })
    expect(urls).toEqual(['https://r/o.png'])
    expect(calls[0]!.url).toBe(
      'https://api.replicate.com/v1/models/bytedance/seedream-5-pro/predictions',
    )
    expect(calls[0]!.body).toMatchObject({ input: { prompt: 'Harbour', size: '2K' } })

    const mine: MediaModel = { ...seedream, id: 'me/model', version: 'abc', picked: false }
    await runMedia(r, mine, { model: mine.id, prompt: 'Harbour' }, { wait })
    const started = calls.filter((c) => c.method === 'POST')
    expect(started[1]!.url).toBe('https://api.replicate.com/v1/predictions')
    expect(started[1]!.body).toMatchObject({ version: 'abc', input: { prompt: 'Harbour' } })
  })

  it('sends a large picture through the files API', async () => {
    const big = `data:image/png;base64,${'A'.repeat(300_000)}`
    const { f, calls } = fakeFetch([
      [/\/files$/, () => ({ urls: { get: 'https://api.replicate.com/v1/files/f1' } })],
      [/\/predictions\/p1$/, () => ({ id: 'p1', status: 'succeeded', output: 'https://r/o.mp4' })],
      [/\/predictions$/, () => ({ id: 'p1', status: 'starting' })],
    ])
    const r = replicateMedia({ baseURL: 'https://api.replicate.com/v1', apiKey: 'k', fetch: f })
    const m = pick('bytedance/seedance-2.5')
    expect(await runMedia(r, m, { model: m.id, prompt: 'Go', start: big }, { wait })).toEqual([
      'https://r/o.mp4',
    ])
    const pred = calls.find((c) => c.url.endsWith('/predictions'))!
    expect((pred.body as { input: { image: string } }).input.image).toBe(
      'https://api.replicate.com/v1/files/f1',
    )
  })

  it('says why a run failed, and reads a model to add', async () => {
    const { f } = fakeFetch([
      [
        /\/predictions\/p1$/,
        () => ({ id: 'p1', status: 'failed', error: 'NSFW content detected' }),
      ],
      [/\/predictions$/, () => ({ id: 'p1', status: 'starting' })],
      [
        /\/models\/black-forest-labs\/flux-kontext-pro$/,
        () => ({
          owner: 'black-forest-labs',
          name: 'flux-kontext-pro',
          is_official: true,
          latest_version: {
            id: 'v1',
            openapi_schema: schemas['black-forest-labs/flux-kontext-pro'],
          },
        }),
      ],
    ])
    const c = { baseURL: 'https://api.replicate.com/v1', apiKey: 'k', fetch: f }
    const m = pick('prunaai/p-image')
    await expect(
      runMedia(replicateMedia(c), m, { model: m.id, prompt: 'x' }, { wait }),
    ).rejects.toThrow('NSFW content detected')
    const added = await readReplicateModel(
      c,
      'https://replicate.com/black-forest-labs/flux-kontext-pro',
    )
    expect(added.id).toBe('black-forest-labs/flux-kontext-pro')
    expect(added.controls.references?.field).toBe('input_image')
  })

  it('finds the links in any output shape', () => {
    expect(outputUrls('https://a/1.png')).toEqual(['https://a/1.png'])
    expect(outputUrls(['https://a/1.png', 'https://a/2.png'])).toHaveLength(2)
    expect(outputUrls({ video: { url: 'https://a/v.mp4' } })).toEqual(['https://a/v.mp4'])
    expect(outputUrls('not a link')).toEqual([])
  })
})
