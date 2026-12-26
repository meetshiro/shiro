import { AnthropicAdapter } from './adapters/anthropic'
import { OpenAiAdapter } from './adapters/openai'
import type { Adapter } from './types'
import { HOSTED_MODELS } from './catalogue'

/**
 * Where a model runs. Local is this computer (llama.cpp, Ollama, LM Studio); key is the writer's
 * own provider account; cloud is Shiro Cloud (M7); media is images and video.
 */
export type Route = 'local' | 'key' | 'cloud' | 'media'

export interface ModelRef {
  route: Route
  provider: ProviderId
  modelId: string
}

export type ProviderId =
  | 'llamacpp'
  | 'ollama'
  | 'lmstudio'
  | 'openrouter'
  | 'anthropic'
  | 'openai'
  | 'google'
  | 'mistral'
  | 'custom'
  | 'brave'
  | 'fal'
  | 'replicate'
  | 'siray'
  | 'shiro'

export interface ProviderInfo {
  id: ProviderId
  name: string
  route: Route
  protocol: 'openai' | 'anthropic' | 'none'
  /** Default base URL; custom endpoints and local servers can change it. */
  baseURL: string
  /** Lists its models from `GET {baseURL}/models`. */
  listsModels: boolean
  /** Needs a key from the writer. */
  needsKey: boolean
  group: 'local' | 'writing' | 'media' | 'search'
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  llamacpp: p(
    'llamacpp',
    'Shiro local models',
    'local',
    'openai',
    'http://127.0.0.1:8737/v1',
    'local',
    false,
  ),
  ollama: p('ollama', 'Ollama', 'local', 'openai', 'http://127.0.0.1:11434/v1', 'local', false),
  lmstudio: p(
    'lmstudio',
    'LM Studio',
    'local',
    'openai',
    'http://127.0.0.1:1234/v1',
    'local',
    false,
  ),
  openrouter: p(
    'openrouter',
    'OpenRouter',
    'key',
    'openai',
    'https://openrouter.ai/api/v1',
    'writing',
  ),
  anthropic: p(
    'anthropic',
    'Anthropic (Claude)',
    'key',
    'anthropic',
    'https://api.anthropic.com',
    'writing',
  ),
  openai: p('openai', 'OpenAI', 'key', 'openai', 'https://api.openai.com/v1', 'writing'),
  google: p(
    'google',
    'Google (Gemini)',
    'key',
    'openai',
    'https://generativelanguage.googleapis.com/v1beta/openai',
    'writing',
  ),
  mistral: p('mistral', 'Mistral', 'key', 'openai', 'https://api.mistral.ai/v1', 'writing'),
  custom: p('custom', 'Custom endpoint', 'key', 'openai', '', 'writing', false),
  brave: p(
    'brave',
    'Brave Search',
    'key',
    'none',
    'https://api.search.brave.com/res/v1',
    'search',
    true,
    false,
  ),
  fal: p('fal', 'fal', 'media', 'none', 'https://queue.fal.run', 'media', true, false),
  replicate: p(
    'replicate',
    'Replicate',
    'media',
    'none',
    'https://api.replicate.com/v1',
    'media',
    true,
    false,
  ),
  siray: p('siray', 'Siray', 'media', 'none', 'https://api.siray.ai/v1', 'media', true, false),
  shiro: p(
    'shiro',
    'Shiro Cloud',
    'cloud',
    'openai',
    'https://api.meetshiro.com/v1',
    'writing',
    false,
    false,
  ),
}

function p(
  id: ProviderId,
  name: string,
  route: Route,
  protocol: ProviderInfo['protocol'],
  baseURL: string,
  group: ProviderInfo['group'],
  needsKey = true,
  listsModels = true,
): ProviderInfo {
  return { id, name, route, protocol, baseURL, group, needsKey, listsModels }
}

/**
 * Shiro's own search server, beside the chat server on 8737, so the chat model keeps running
 * while the book is read (docs/search, section 3).
 */
export const LOCAL_SEARCH_URL = 'http://127.0.0.1:8738/v1'

export const KEY_PROVIDERS: ProviderId[] = ['openrouter', 'anthropic', 'openai', 'google', 'custom']
/**
 * Images and shorts on the writer's own key (docs/world/create.md): Replicate runs all six of Shiro's
 * picks, fal four of them, Siray three; on each, the writer can add any model.
 */
export const MEDIA_PROVIDERS: ProviderId[] = ['replicate', 'fal', 'siray']
export const SEARCH_PROVIDERS: ProviderId[] = ['brave']

/**
 * Where a writer makes a key for each provider, and what the key looks like, for the add-key form
 * in Hosted models. `place` names the page as the provider does; the placeholder is the key's
 * real opening, so a writer sees at a glance which key goes where.
 */
export const KEY_HELP: Partial<
  Record<ProviderId, { url: string; place: string; placeholder: string }>
> = {
  openrouter: {
    url: 'https://openrouter.ai/settings/keys',
    place: 'OpenRouter',
    placeholder: 'sk-or-v1-…',
  },
  anthropic: {
    url: 'https://console.anthropic.com/settings/keys',
    place: 'Claude Console',
    placeholder: 'sk-ant-…',
  },
  openai: {
    url: 'https://platform.openai.com/api-keys',
    place: 'OpenAI Platform',
    placeholder: 'sk-proj-…',
  },
  google: {
    url: 'https://aistudio.google.com/apikey',
    place: 'Google AI Studio',
    placeholder: 'AIza…',
  },
  fal: { url: 'https://fal.ai/dashboard/keys', place: 'fal dashboard', placeholder: '…:…' },
  replicate: {
    url: 'https://replicate.com/account/api-tokens',
    place: 'Replicate',
    placeholder: 'r8_…',
  },
  siray: { url: 'https://siray.ai', place: 'Siray', placeholder: 'sk-…' },
  brave: {
    url: 'https://api-dashboard.search.brave.com/app/keys',
    place: 'Brave Search API',
    placeholder: 'BSA…',
  },
}

/** What the app knows about one configured provider. Keys live in the OS keychain, not here. */
export interface ProviderConfig {
  baseURL?: string
  /** Display name for a custom endpoint. */
  label?: string
  /**
   * The models the writer turned on for this provider. Absent means the catalogue's picks
   * (`recommendedModels`) and any models added by ID.
   */
  models?: string[]
  /** Writing models entered by ID, available even when the provider cannot list them. */
  manualModels?: string[]
  /**
   * Local models the writer switched off in Local models: still on this computer, kept out of the
   * model menus. Absent means every model is offered.
   */
  hidden?: string[]
}

export interface Connection {
  /** Only set by the desktop app for its own pinned llama-server build. */
  bundled?: 'fast' | 'standard'
  provider: ProviderId
  baseURL: string
  apiKey?: string
  fetch?: typeof fetch
  /** Claude's own web search; on by request for research. */
  webSearch?: boolean
  /** Extra headers on every call (Shiro Cloud's task and credits consent). */
  headers?: Record<string, string>
  /** The model the adapter is for: on Shiro Cloud, Claude goes through Anthropic's Messages API. */
  model?: string
}

/**
 * Whether Shiro Cloud runs a model on Anthropic's Messages API (its proxy's `/v1/ai/anthropic`),
 * for prompt caching, effort and structured output as on a Claude key.
 */
export const isCloudClaude = (model: string | undefined): boolean =>
  !!model && HOSTED_MODELS.some((m) => m.id === model && m.provider === 'anthropic' && !!m.price)

/**
 * Where Shiro Cloud passes a hosted model on to: Claude to Anthropic on Shiro's own key, every
 * other model (GPT, Gemini, Kimi, Grok) through OpenRouter, whoever made it.
 */
export const cloudUpstream = (model: string): ProviderId =>
  isCloudClaude(model) ? 'anthropic' : 'openrouter'

/** The OpenAI-compatible routes whose models think before they write. */
const HOSTED_THINKERS: readonly ProviderId[] = ['openai', 'openrouter', 'google', 'shiro']

/** Builds the adapter for a provider. Media and search providers have no chat adapter. */
export function adapterFor(c: Connection): Adapter {
  const info = PROVIDERS[c.provider]
  if (c.provider === 'shiro' && isCloudClaude(c.model))
    // The session is the credential; Shiro's own key stays on the proxy. No provider web search:
    // Shiro Cloud does not meter it.
    return new AnthropicAdapter({
      authToken: c.apiKey ?? '',
      baseURL: `${c.baseURL.replace(/\/$/, '')}/anthropic`,
      ...(c.headers ? { headers: c.headers } : {}),
      // The caller's budget, which the body does not carry (claudeMaxOutput), for the server's
      // check that what is left pays for the answer.
      answerHeader: true,
      ...(c.fetch ? { fetch: c.fetch } : {}),
    })
  if (info.protocol === 'anthropic')
    return new AnthropicAdapter({
      apiKey: c.apiKey ?? '',
      ...(c.baseURL !== info.baseURL ? { baseURL: c.baseURL } : {}),
      ...(c.fetch ? { fetch: c.fetch } : {}),
      webSearch: c.webSearch,
    })
  if (info.protocol === 'openai')
    return new OpenAiAdapter({
      baseURL: c.baseURL,
      apiKey: c.apiKey,
      // OpenAI, OpenRouter and Gemini's compatible endpoint take `reasoning_effort`, and Shiro
      // Cloud passes it on (all checked live); the caller sends none to a model whose profile
      // lists no effort (`withFitEffort`). A hosted model writes up to its own limit, its
      // thinking included; a server on the writer's computer keeps the budget it was given.
      effort: HOSTED_THINKERS.includes(c.provider),
      ...(c.provider === 'llamacpp' && c.bundled ? { bundled: c.bundled } : {}),
      ...(info.route !== 'local' ? { fullOutput: true } : {}),
      ...(c.provider === 'openai' ? { completionBudget: true } : {}),
      ...(c.provider === 'shiro' ? { answerHeader: true } : {}),
      ...(c.provider === 'openrouter'
        ? { headers: { 'X-Title': 'Shiro', 'HTTP-Referer': 'https://meetshiro.com' } }
        : c.headers
          ? { headers: c.headers }
          : {}),
      fetch: providerFetch(c),
    })
  throw new Error(`${info.name} has no chat models`)
}

/** True for any address on this computer, so "Local" can be checked before a request leaves. */
export function isLocalUrl(url: string): boolean {
  try {
    const { protocol, hostname: h } = new URL(url)
    if (protocol !== 'http:' && protocol !== 'https:') return false
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1'
  } catch {
    return false
  }
}

/** Local discovery, chat and search all stop at the loopback address, even on redirects. */
export function providerFetch(c: Connection): typeof fetch {
  const send = c.fetch ?? globalThis.fetch.bind(globalThis)
  if (PROVIDERS[c.provider].route !== 'local') return send
  return async (input, init) => {
    const url = typeof input === 'string' ? input : 'url' in input ? input.url : input.href
    if (!isLocalUrl(url)) throw new Error('Local models must run on this computer')
    return send(input, { ...init, redirect: 'error' })
  }
}

export interface ListedModel {
  id: string
  name: string
  context?: number
  /** Dollars per million tokens, input and output. */
  price?: { input: number; output: number }
  /** Takes tool calls, as OpenRouter lists it (`supported_parameters`); unknown elsewhere. */
  tools?: boolean
  /** Takes a JSON schema for its reply, as OpenRouter lists it. */
  structured?: boolean
}

/** Checks a key before saving it. OpenRouter's public model list also answers for invalid keys. */
export async function verifyKey(c: Connection): Promise<void> {
  if (c.provider === 'openrouter') await providerGet(c, '/key')
  else if (PROVIDERS[c.provider].listsModels) await listModels(c)
}

async function providerGet(c: Connection, path: string): Promise<Response> {
  const info = PROVIDERS[c.provider]
  const f = providerFetch(c)
  const url = `${c.baseURL.replace(/\/$/, '')}${path}`
  const headers: Record<string, string> =
    info.protocol === 'anthropic'
      ? {
          'x-api-key': c.apiKey ?? '',
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        }
      : c.apiKey
        ? { Authorization: `Bearer ${c.apiKey}` }
        : {}
  const res = await f(url, {
    headers,
    ...(info.route === 'local' ? { signal: AbortSignal.timeout(4000) } : {}),
  })
  if (!res.ok) throw new Error(`${info.name}: ${res.status}`)
  return res
}

/** Lists a provider's models from its models endpoint. */
export async function listModels(c: Connection): Promise<ListedModel[]> {
  const res = await providerGet(
    c,
    PROVIDERS[c.provider].protocol === 'anthropic' ? '/v1/models' : '/models',
  )
  const body = (await res.json()) as {
    data?: Record<string, unknown>[]
    models?: Record<string, unknown>[]
  }
  const rows = body.data ?? body.models ?? []
  return rows.map((m) => {
    const id = String(m.id ?? m.name ?? m.model ?? '')
    const pricing = m.pricing as { prompt?: string; completion?: string } | undefined
    const params = Array.isArray(m.supported_parameters) ? m.supported_parameters : undefined
    return {
      id,
      name: String(m.display_name ?? m.name ?? id),
      ...(typeof m.context_length === 'number' ? { context: m.context_length } : {}),
      ...(params
        ? {
            tools: params.includes('tools'),
            // `response_format` alone may be JSON mode without a schema: only a schema counts.
            structured: params.includes('structured_outputs'),
          }
        : {}),
      ...(pricing?.prompt
        ? {
            price: {
              input: Number(pricing.prompt) * 1e6,
              output: Number(pricing.completion ?? 0) * 1e6,
            },
          }
        : {}),
    }
  })
}
