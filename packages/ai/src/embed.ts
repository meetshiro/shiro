import { unit } from '@shiro/core'
import type { EmbeddingSpace } from './catalogue'
import type { Connection } from './providers'
import { AiError, paymentError } from './types'

/**
 * A search model (docs/search, section 3): what `Adapter` is to chat. Vectors come back cut to
 * the space's length and unit length, so every route to one model gives the same vectors.
 */
export interface Embedder {
  space: EmbeddingSpace
  /** The model's id at its provider. */
  model: string
  embed(texts: string[], as: 'query' | 'document', signal?: AbortSignal): Promise<Float32Array[]>
}

/** Texts per call: small enough for every provider's limit, large enough to read a book fast. */
export const EMBED_BATCH = 32

/** The OpenAI-compatible `POST {baseURL}/embeddings`, which every search route offers. */
export function embedder(c: Connection, model: string, space: EmbeddingSpace): Embedder {
  const f = c.fetch ?? globalThis.fetch.bind(globalThis)
  async function call(input: string[], signal?: AbortSignal): Promise<Float32Array[]> {
    let res: Response
    try {
      res = await f(`${c.baseURL.replace(/\/+$/, '')}/embeddings`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(c.apiKey ? { authorization: `Bearer ${c.apiKey}` } : {}),
          ...(c.provider === 'openrouter'
            ? { 'x-title': 'Shiro', 'http-referer': 'https://meetshiro.com' }
            : {}),
          ...c.headers,
        },
        body: JSON.stringify({ model, input, encoding_format: 'float' }),
        ...(signal ? { signal } : {}),
      })
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') throw new AiError('Stopped', 'other')
      throw new AiError(e instanceof Error ? e.message : String(e), 'network')
    }
    const body = (await res.json().catch(() => null)) as {
      data?: { index?: number; embedding?: number[] }[]
      error?: { message?: string; code?: string; type?: string } | string
    } | null
    if (!res.ok) {
      const err = typeof body?.error === 'object' ? body.error : undefined
      const msg = err?.message ?? (typeof body?.error === 'string' ? body.error : `${res.status}`)
      if (res.status === 401 || res.status === 403) throw new AiError(msg, 'auth')
      if (res.status === 402) throw paymentError(msg, err)
      if (res.status === 404) throw new AiError(msg, 'model')
      if (res.status === 429) throw new AiError(msg, 'rate')
      throw new AiError(msg, 'other')
    }
    const data = [...(body?.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    if (data.length !== input.length || data.some((d) => !Array.isArray(d.embedding)))
      throw new AiError('The search model gave no vectors', 'model')
    return data.map((d) => unit(d.embedding!, space.keep))
  }
  return {
    space,
    model,
    async embed(texts, as, signal) {
      const input = as === 'query' && space.query ? texts.map((t) => `${space.query}${t}`) : texts
      const out: Float32Array[] = []
      for (let i = 0; i < input.length; i += EMBED_BATCH)
        out.push(...(await call(input.slice(i, i + EMBED_BATCH), signal)))
      return out
    },
  }
}

/** About four characters a token, for the cost shown before a book is read. */
export function embedTokens(texts: string[]): number {
  return Math.ceil(texts.reduce((n, t) => n + t.length, 0) / 4)
}
