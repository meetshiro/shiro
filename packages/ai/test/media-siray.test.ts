import { describe, expect, it } from 'vitest'
import {
  buildInput,
  endpointOf,
  guessSirayModel,
  picksOn,
  pickOn,
  readSirayModel,
  runMedia,
  SIRAY_PICKS,
  sirayMedia,
  sirayModelId,
} from '../src'
import specs from './fixtures/siray-specs.json'

type Spec = Parameters<typeof guessSirayModel>[0]
const spec = (name: keyof typeof specs) => specs[name] as unknown as Spec
const wait = async () => {}

describe('the picks on Siray', () => {
  it('has three: no P-Image, and Seedream 5 Pro only as an uncensored variant', () => {
    expect(SIRAY_PICKS.map((m) => m.pick)).toEqual([
      'openai/gpt-image-2.6-flare',
      'alibaba/wan-3',
      'bytedance/seedance-2.5',
    ])
    expect(picksOn('replicate')).toHaveLength(6)
    expect(picksOn('fal')).toHaveLength(4)
    expect(pickOn('siray', 'prunaai/p-image')).toBeUndefined()
    expect(pickOn('siray', 'alibaba/wan-3')?.id).toBe('alibaba/wan-3.0-t2v')
  })

  it('names the model for each mode, and spells GPT Image’s shape as Siray’s sizes', () => {
    const gpt = pickOn('siray', 'openai/gpt-image-2.6-flare')!
    const ask = { model: gpt.id, prompt: 'A sign', references: ['https://x/r.png'], shape: '3:4' }
    expect(endpointOf(gpt, ask)).toBe('openai/gpt-image-2.6-flare-edit')
    expect(buildInput(gpt, ask)).toMatchObject({
      images: ['https://x/r.png'],
      size: '768x1024',
      quality: 'medium',
      n: 1,
    })
    const wan = pickOn('siray', 'alibaba/wan-3')!
    expect(endpointOf(wan, { start: 'https://x/s.png', references: ['https://x/r.png'] })).toBe(
      'alibaba/wan-3.0-i2v',
    )
    expect(endpointOf(wan, { references: ['https://x/r.png'] })).toBe('alibaba/wan-3.0-ref2v')
    expect(
      buildInput(wan, { model: wan.id, prompt: 'Go', start: 'https://x/s.png', shape: '9:16' }),
    ).toMatchObject({
      image: 'https://x/s.png',
      aspect_ratio: '9:16',
      size: '720p',
      duration: 5,
      audio_enable: true,
    })
  })
})

describe('a Siray model the writer adds', () => {
  it('reads a model from its name or its console link', () => {
    expect(sirayModelId('alibaba/wan-3.0-i2v')).toBe('alibaba/wan-3.0-i2v')
    expect(sirayModelId('https://console.siray.ai/model-detail/bytedance/seedance-2.5-t2v')).toBe(
      'bytedance/seedance-2.5-t2v',
    )
    expect(sirayModelId('wan')).toBeNull()
  })

  it('guesses an image model: pictures, sizes as shapes, its model name kept out of ⋯', () => {
    const m = guessSirayModel(spec('gpt-image-2.6-flare-edit'), 'openai/gpt-image-2.6-flare-edit')
    expect(m).toMatchObject({ provider: 'siray', kind: 'image', name: 'GPT Image 2.6 Flare Edit' })
    expect(m.controls.references?.field).toBe('images')
    expect(m.controls.shape?.field).toBe('size')
    expect(m.controls.shape?.map).toMatchObject({ '1:1': '1024x1024', '16:9': '2560x1440' })
    expect(m.controls.quality?.field).toBe('quality')
    expect(m.fixed).toEqual({ n: 1 })
    expect(m.more).not.toHaveProperty('model')
    expect(m.more).toHaveProperty('background')
  })

  it('guesses a short: start and end pictures, few lengths within its range, sound', () => {
    const m = guessSirayModel(spec('wan-3.0-i2v'), 'alibaba/wan-3.0-i2v')
    expect(m.kind).toBe('video')
    expect(m.controls.start).toMatchObject({ field: 'image', single: true })
    expect(m.controls.end?.field).toBe('end_image')
    expect(m.controls.quality).toMatchObject({ field: 'size', values: ['480p', '720p', '1080p'] })
    expect(m.controls.length).toMatchObject({
      field: 'duration',
      values: [5, 10, 15, 30],
      min: 2,
      max: 30,
    })
    expect(m.controls.sound?.field).toBe('audio_enable')
    expect(m.controls.seed?.field).toBe('seed')
  })
})

describe('running on Siray', () => {
  it('starts on the video API with the mode’s model, and reads the task’s outputs', async () => {
    const calls: { url: string; body?: Record<string, unknown>; auth: string | null }[] = []
    const f = (async (url: string, init: RequestInit = {}) => {
      calls.push({
        url,
        ...(typeof init.body === 'string' ? { body: JSON.parse(init.body) } : {}),
        auth: new Headers(init.headers).get('authorization'),
      })
      if (init.method === 'POST')
        return Response.json({ code: 'success', message: '', data: { task_id: 'video_1' } })
      return Response.json({
        code: 'success',
        message: '',
        data: {
          task_id: 'video_1',
          status: 'SUCCESS',
          outputs: ['https://api.siray.ai/redirect/o'],
        },
      })
    }) as unknown as typeof fetch
    const r = sirayMedia({ baseURL: 'https://api.siray.ai/v1', apiKey: 'sk-1', fetch: f })
    const m = pickOn('siray', 'bytedance/seedance-2.5')!
    const urls = await runMedia(
      r,
      m,
      { model: m.id, prompt: 'Rain', start: 'data:image/png;base64,AA', shape: '9:16' },
      { wait },
    )
    expect(urls).toEqual(['https://api.siray.ai/redirect/o'])
    expect(calls[0]).toMatchObject({
      url: 'https://api.siray.ai/v1/video/generations',
      auth: 'Bearer sk-1',
      body: {
        model: 'bytedance/seedance-2.5-i2v',
        image: 'data:image/png;base64,AA',
        aspect_ratio: '9:16',
        duration: 5,
      },
    })
    expect(calls[1]!.url).toBe('https://api.siray.ai/v1/video/generations/video_1')
  })

  it('says why a task failed', async () => {
    const f = (async (_url: string, init: RequestInit = {}) =>
      init.method === 'POST'
        ? Response.json({ code: 'success', message: '', data: { task_id: 't' } })
        : Response.json({
            code: 'success',
            message: '',
            data: { task_id: 't', status: 'FAILURE', fail_reason: 'Prompt refused' },
          })) as unknown as typeof fetch
    const r = sirayMedia({ baseURL: 'https://api.siray.ai/v1', apiKey: 'k', fetch: f })
    const m = pickOn('siray', 'openai/gpt-image-2.6-flare')!
    await expect(runMedia(r, m, { model: m.id, prompt: 'x' }, { wait })).rejects.toThrow(
      'Prompt refused',
    )
  })

  it('reads a model to add from its public spec', async () => {
    let asked = ''
    const f = (async (url: string) => {
      asked = url
      return Response.json(specs['wan-3.0-i2v'])
    }) as unknown as typeof fetch
    const m = await readSirayModel(
      { baseURL: 'https://docs.siray.ai/api-reference/openapi-spec', fetch: f },
      'https://console.siray.ai/model-detail/alibaba/wan-3.0-i2v',
    )
    expect(asked).toBe('https://docs.siray.ai/api-reference/openapi-spec/wan-3.0-i2v.json')
    expect(m).toMatchObject({ id: 'alibaba/wan-3.0-i2v', kind: 'video' })
  })
})
