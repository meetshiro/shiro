import { describe, expect, it } from 'vitest'
import {
  buildInput,
  endpointOf,
  FAL_PICKS,
  falMedia,
  falModelId,
  guessFalModel,
  readFalModel,
  runMedia,
  type FalModelInfo,
} from '../src'
import models from './fixtures/fal-models.json'

const fal = (pick: string) => FAL_PICKS.find((m) => m.pick === pick)!
const info = (id: keyof typeof models) => models[id] as unknown as FalModelInfo
const wait = async () => {}

describe('the picks on fal', () => {
  it('has four of the five: P-Image is not on fal', () => {
    expect(FAL_PICKS.map((m) => m.pick)).toEqual([
      'bytedance/seedream-5-pro',
      'openai/gpt-image-2.6-flare',
      'alibaba/wan-3',
      'bytedance/seedance-2.5',
    ])
    expect(FAL_PICKS.every((m) => m.provider === 'fal' && m.picked)).toBe(true)
  })

  it('sends Seedream to its edit endpoint with pictures, and spells the shape fal’s way', () => {
    const m = fal('bytedance/seedream-5-pro')
    const ask = {
      model: m.id,
      prompt: 'Rousse',
      references: ['data:image/png;base64,AA'],
      shape: '3:4',
    }
    expect(endpointOf(m, ask)).toBe('bytedance/seedream/v5/pro/edit')
    expect(endpointOf(m, { references: [] })).toBe('bytedance/seedream/v5/pro/text-to-image')
    expect(buildInput(m, ask)).toEqual({
      output_format: 'png',
      num_images: 1,
      prompt: 'Rousse',
      image_urls: ['data:image/png;base64,AA'],
      image_size: 'portrait_4_3',
    })
    // A ratio fal has no preset for takes the nearest one.
    expect(buildInput(m, { ...ask, shape: '2:3' }).image_size).toBe('portrait_4_3')
  })

  it('sends Seedance’s length as text, and picks the endpoint for a start picture', () => {
    const m = fal('bytedance/seedance-2.5')
    const start = {
      model: m.id,
      prompt: 'Rain',
      start: 'https://x/s.png',
      references: ['https://x/r.png'],
      length: 10,
      shape: '9:16',
    }
    expect(endpointOf(m, start)).toBe('bytedance/seedance-2.5/us/image-to-video')
    const input = buildInput(m, start)
    expect(input).toMatchObject({
      image_url: 'https://x/s.png',
      duration: '10',
      resolution: '720p',
    })
    expect(input).not.toHaveProperty('image_urls')
    expect(input).not.toHaveProperty('aspect_ratio')
    const refs = { model: m.id, prompt: 'Rain', references: ['https://x/r.png'], shape: '9:16' }
    expect(endpointOf(m, refs)).toBe('bytedance/seedance-2.5/us/reference-to-video')
    expect(buildInput(m, refs)).toMatchObject({
      image_urls: ['https://x/r.png'],
      aspect_ratio: '9:16',
      duration: '5',
    })
  })

  it('lets Wan on fal keep its sound and start from a picture', () => {
    const m = fal('alibaba/wan-3')
    const ask = { model: m.id, prompt: 'Push in', start: 'https://x/s.png', sound: false }
    expect(endpointOf(m, ask)).toBe('alibaba/wan-3.0/image-to-video')
    expect(buildInput(m, ask)).toMatchObject({
      start_image_url: 'https://x/s.png',
      audio: false,
      duration: 5,
    })
  })
})

describe('a fal model the writer adds', () => {
  it('reads an endpoint from its id or its link', () => {
    expect(falModelId('fal-ai/flux/dev')).toBe('fal-ai/flux/dev')
    expect(falModelId('https://fal.ai/models/bytedance/seedream/v5/pro/edit/api')).toBe(
      'bytedance/seedream/v5/pro/edit',
    )
    expect(falModelId('https://fal.ai/models/alibaba/wan-3.0/image-to-video?tab=api')).toBe(
      'alibaba/wan-3.0/image-to-video',
    )
    expect(falModelId('flux')).toBeNull()
  })

  it('guesses FLUX dev: its preset sizes become shapes, the plumbing stays out of ⋯', () => {
    const m = guessFalModel(info('fal-ai/flux/dev'))
    expect(m).toMatchObject({ provider: 'fal', id: 'fal-ai/flux/dev', kind: 'image', maker: 'fal' })
    expect(m.controls.prompt?.field).toBe('prompt')
    expect(m.controls.shape?.field).toBe('image_size')
    expect(m.controls.shape?.values).toEqual(expect.arrayContaining(['1:1', '3:4', '16:9']))
    expect(buildInput(m, { model: m.id, prompt: 'A quay', shape: '16:9' }).image_size).toBe(
      'landscape_16_9',
    )
    expect(m.controls.seed?.field).toBe('seed')
    expect(m.fixed).toEqual({ num_images: 1 })
    expect(m.more).not.toHaveProperty('sync_mode')
    expect(m.more).not.toHaveProperty('enable_safety_checker')
  })

  it('guesses an edit endpoint’s pictures and a video’s start, end, length and sound', () => {
    const edit = guessFalModel(info('bytedance/seedream/v5/pro/edit'))
    expect(edit.controls.references).toMatchObject({ field: 'image_urls' })
    const wan = guessFalModel(info('alibaba/wan-3.0/image-to-video'))
    expect(wan.kind).toBe('video')
    expect(wan.controls.start).toMatchObject({ field: 'start_image_url', single: true })
    expect(wan.controls.end?.field).toBe('end_image_url')
    expect(wan.controls.length?.field).toBe('duration')
    expect(wan.controls.sound?.field).toBe('audio')
    expect(wan.controls.quality?.values).toEqual(['480p', '720p', '1080p'])
    const seedance = guessFalModel(info('bytedance/seedance-2.5/us/image-to-video'))
    expect(seedance.controls.start?.field).toBe('image_url')
    expect(seedance.controls.length).toMatchObject({
      field: 'duration',
      asString: true,
      min: 4,
      max: 30,
    })
    expect(seedance.more).not.toHaveProperty('end_user_id')
  })
})

describe('running on fal', () => {
  function fakeFal(result: { ok: boolean; body: unknown }) {
    const calls: { url: string; method: string; body?: unknown; auth?: string }[] = []
    const f = (async (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers)
      calls.push({
        url,
        method: init.method ?? 'GET',
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
        auth: headers.get('authorization') ?? undefined,
      })
      if (url.endsWith('/status')) return Response.json({ status: 'COMPLETED' })
      if (url.includes('/requests/'))
        return Response.json(result.body, { status: result.ok ? 200 : 422 })
      if (url.startsWith('https://api.fal.ai/v1/models'))
        return Response.json({ models: [models['fal-ai/flux/dev']] })
      return Response.json({
        request_id: 'r1',
        status_url: 'https://queue.fal.run/x/requests/r1/status',
        response_url: 'https://queue.fal.run/x/requests/r1',
      })
    }) as unknown as typeof fetch
    return { f, calls }
  }

  it('starts on the right endpoint with fal’s key, and reads the images that come back', async () => {
    const { f, calls } = fakeFal({
      ok: true,
      body: { images: [{ url: 'https://v3b.fal.media/a.png' }] },
    })
    const r = falMedia({ baseURL: 'https://queue.fal.run', apiKey: 'k:s', fetch: f })
    const m = fal('bytedance/seedream-5-pro')
    const urls = await runMedia(
      r,
      m,
      { model: m.id, prompt: 'Harbour', references: ['https://x/a.png'] },
      { wait },
    )
    expect(urls).toEqual(['https://v3b.fal.media/a.png'])
    expect(calls[0]).toMatchObject({
      url: 'https://queue.fal.run/bytedance/seedream/v5/pro/edit',
      method: 'POST',
      auth: 'Key k:s',
      body: { prompt: 'Harbour', image_urls: ['https://x/a.png'] },
    })
  })

  it('says why a run failed, from the response fal completes it with', async () => {
    const { f } = fakeFal({
      ok: false,
      body: { detail: [{ msg: 'image_url is not a valid image' }] },
    })
    const r = falMedia({ baseURL: 'https://queue.fal.run', apiKey: 'k', fetch: f })
    const m = fal('alibaba/wan-3')
    await expect(
      runMedia(r, m, { model: m.id, prompt: 'x', start: 'https://x/s.png' }, { wait }),
    ).rejects.toThrow('image_url is not a valid image')
  })

  it('reads a model to add, with its schema, from fal’s API', async () => {
    const { f, calls } = fakeFal({ ok: true, body: {} })
    const m = await readFalModel(
      { baseURL: 'https://api.fal.ai/v1', apiKey: 'k', fetch: f },
      'https://fal.ai/models/fal-ai/flux/dev',
    )
    expect(m.id).toBe('fal-ai/flux/dev')
    expect(calls[0]!.url).toBe(
      'https://api.fal.ai/v1/models?endpoint_id=fal-ai%2Fflux%2Fdev&expand=openapi-3.0',
    )
    expect(calls[0]!.auth).toBe('Key k')
  })
})
