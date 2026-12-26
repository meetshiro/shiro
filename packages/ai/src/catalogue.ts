import type { ModelCheck } from './model-check'
import type { ProviderId } from './providers'

/**
 * Shiro's model catalogue (handoff section 8; AI System section 3). It ships with the app; the
 * desktop app refreshes it in the background when not offline. Every entry carries a measured
 * profile that decides how Shiro drives the model.
 */

export type Harness = 'guided' | 'agent'
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export interface Profile {
  harness: Harness
  /** May run Max conversations. */
  max: boolean
  structuredOutput: 'native' | 'grammar' | 'prompt'
  /** Usable context window in tokens, often below the advertised one. */
  context: number
  /** Continuation and rewrite fidelity, 0 to 1, per language. */
  prose: { en: number; fr: number }
  effort?: Effort[]
  /** Reads images. */
  vision?: boolean
  /**
   * Files the model reads itself, beside text, in the standard shapes every route takes (an
   * image part, a PDF file part). Any other file reaches it as text, or not at all.
   */
  files?: FileInput[]
}

export type FileInput = 'image' | 'pdf'

/** The files a model reads itself; a profile from before `files` reads images if it has vision. */
export function readsFiles(p: Profile): FileInput[] {
  return p.files ?? (p.vision ? ['image'] : [])
}

export interface GgufFile {
  quant: string
  file: string
  /** Bytes. */
  size: number
  /** Filled from the Hugging Face file listing when empty. */
  sha256: string
}

export interface LocalModel {
  id: string
  name: string
  family: string
  licence: string
  /** Hugging Face repository; the R2 mirror uses the same path. */
  repo: string
  files: GgufFile[]
  /** Gigabytes of memory needed at the default quant. */
  ram: number
  context: number
  tier: 'tiny' | 'starter' | 'default' | 'best' | 'alternative' | 'workstation' | 'embeddings'
  /** For a search model: the space its vectors live in (`EMBEDDING_SPACES`). */
  space?: string
  note: { en: string; fr: string; de?: string; es?: string; hi?: string; ja?: string }
  profile: Profile
}

/** A model's list price, in dollars per million tokens. */
export interface ModelPrice {
  input: number
  output: number
  /** A prompt token the provider reports it read from its cache. Without it, every one is input. */
  cached?: number
  /** The rate card for a prompt longer than `above` tokens, when the provider has a second one. */
  long?: { above: number; input: number; output: number; cached?: number }
}

/** The rate card a prompt of `input` tokens is billed on. */
export function rateCard(p: ModelPrice, input: number): Omit<ModelPrice, 'long'> {
  return p.long && input > p.long.above ? p.long : p
}

/** A 5-minute cache write costs this much more than ordinary input (Anthropic's list price). */
export const CACHE_WRITE = 1.25
/** A 1-hour cache write costs this much more than ordinary input (Anthropic's list price). */
export const CACHE_WRITE_LONG = 2

/**
 * What Anthropic bills for one search of Claude's own web search: $10 per 1,000, beside the tokens
 * (its docs, read 2026-11-30). The count is `usage.server_tool_use.web_search_requests`; a search
 * that fails is not billed.
 */
export const WEB_SEARCH_USD = 0.01

/** Tokens from a provider's usage report: a whole count of at least 1, or nothing. */
const counted = (n: unknown): number =>
  typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : 0

/**
 * What a call costs in dollars at list price. `input` is the whole prompt. `cached` and `written`
 * are the parts of it the provider's own usage says it read from and wrote to its cache. A cache
 * read is billed at the cache price only when the model has one, the count is a whole positive
 * number, and the two together are no larger than the prompt; otherwise every prompt token is
 * ordinary input, so a cache hit is never assumed. A write costs `CACHE_WRITE` times the input;
 * `long`, the part of `written` kept for an hour, costs `CACHE_WRITE_LONG` times.
 */
export function callUsd(
  p: ModelPrice,
  input: number,
  output: number,
  cached?: number,
  written?: number,
  long?: number,
): number {
  const card = rateCard(p, input)
  let hit = card.cached === undefined ? 0 : counted(cached)
  let wrote = counted(written)
  if (hit + wrote > input) hit = wrote = 0
  const hour = Math.min(counted(long), wrote)
  const plain = input - hit - wrote
  return (
    (plain * card.input +
      hit * (card.cached ?? 0) +
      (wrote - hour) * card.input * CACHE_WRITE +
      hour * card.input * CACHE_WRITE_LONG +
      output * card.output) /
    1e6
  )
}

export interface HostedModel {
  id: string
  provider: ProviderId
  name: string
  profile: Profile
  /** List price in dollars per million tokens. */
  price?: ModelPrice
  /**
   * On by default when the writer adds a key, with what it is for. Models without a pick stay off
   * until the writer turns them on in Hosted models, so a new key does not fill every model
   * menu with a provider's whole history. Edit the picks here as models come and go: writers who
   * kept the default follow the change with the next release.
   */
  pick?: ModelPick
  /**
   * The maker's prefix at OpenRouter when Shiro reaches the model only there (`x-ai` for Grok,
   * `moonshotai` for Kimi): such a model's `provider` is `openrouter`.
   */
  vendor?: string
}

export type ModelPick = 'best' | 'everyday' | 'fast'

const GB = 1024 ** 3
const guided = (context: number, en: number, fr: number): Profile => ({
  harness: 'guided',
  max: false,
  structuredOutput: 'grammar',
  context,
  prose: { en, fr },
})
const agent = (context: number, en: number, fr: number, extra: Partial<Profile> = {}): Profile => ({
  harness: 'agent',
  max: false,
  structuredOutput: 'grammar',
  context,
  prose: { en, fr },
  ...extra,
})

export const LOCAL_MODELS: LocalModel[] = [
  {
    id: 'gemma-4-26b-a4b',
    name: 'Gemma 4 26B',
    family: 'gemma-4',
    licence: 'Apache-2.0',
    repo: 'ggml-org/gemma-4-26B-A4B-it-GGUF',
    files: [
      {
        quant: 'Q4_0',
        file: 'gemma-4-26B-A4B-it-Q4_0.gguf',
        size: 13.6 * GB,
        sha256: 'd208665ab1cd3a69f7a9a4bc59430e8448c8093d9b06334f566ac59d6d504a03',
      },
    ],
    ram: 24,
    context: 262144,
    tier: 'default',
    note: {
      en: 'Best balance for drafting, rewriting and chat',
      fr: 'Le meilleur équilibre pour écrire, réécrire et discuter',
      de: 'Die beste Balance zum Schreiben, Überarbeiten und Chatten',
      es: 'El mejor equilibrio para escribir, reescribir y conversar',
      hi: 'ड्राफ़्ट लिखने, दोबारा लिखने और चैट के लिए सबसे अच्छा संतुलन',
      ja: '下書き、書き直し、チャットに最適なバランス',
    },
    profile: guided(65536, 0.78, 0.72),
  },
  {
    id: 'gemma-4-e4b',
    name: 'Gemma 4 E4B',
    family: 'gemma-4',
    licence: 'Apache-2.0',
    repo: 'ggml-org/gemma-4-E4B-it-GGUF',
    files: [
      {
        quant: 'Q4_0',
        file: 'gemma-4-E4B-it-Q4_0.gguf',
        size: 4.3 * GB,
        sha256: 'a555b900214b477d8880e7832e0b8925e139b0159640036b09fe472b6f2097f2',
      },
    ],
    ram: 8,
    context: 131072,
    tier: 'starter',
    note: {
      en: 'Fast and light: titles, tags, summaries, quick chat',
      fr: 'Rapide et léger : titres, étiquettes, résumés, discussion',
      de: 'Schnell und leicht: Titel, Tags, Zusammenfassungen, kurzer Chat',
      es: 'Rápido y ligero: títulos, etiquetas, resúmenes, chat rápido',
      hi: 'तेज़ और हल्का: शीर्षक, टैग, सारांश, झटपट चैट',
      ja: '高速で軽量：タイトル、タグ、要約、ちょっとしたチャット',
    },
    profile: guided(32768, 0.62, 0.55),
  },
  {
    id: 'gemma-4-31b',
    name: 'Gemma 4 31B',
    family: 'gemma-4',
    licence: 'Apache-2.0',
    repo: 'ggml-org/gemma-4-31B-it-GGUF',
    files: [
      {
        quant: 'Q4_0',
        file: 'gemma-4-31B-it-Q4_0.gguf',
        size: 16.8 * GB,
        sha256: '031dc1c5fa9c5a0abbf3c39c5173fb2af65f5ac2dc2a090268561d3c72dcd834',
      },
    ],
    ram: 32,
    context: 262144,
    tier: 'best',
    note: {
      en: 'Highest quality for long scenes and revision',
      fr: 'La meilleure qualité pour les longues scènes et la révision',
      de: 'Höchste Qualität für lange Szenen und Überarbeitung',
      es: 'La máxima calidad para escenas largas y revisión',
      hi: 'लंबे दृश्यों और संशोधन के लिए सबसे अच्छी गुणवत्ता',
      ja: '長いシーンや推敲に最高の品質',
    },
    profile: agent(65536, 0.82, 0.76),
  },
  {
    id: 'gemma-4-e2b',
    name: 'Gemma 4 E2B',
    family: 'gemma-4',
    licence: 'Apache-2.0',
    repo: 'ggml-org/gemma-4-E2B-it-GGUF',
    files: [
      {
        quant: 'Q4_0',
        file: 'gemma-4-E2B-it-Q4_0.gguf',
        size: 2.6 * GB,
        sha256: '8e30dff3ac4c8434c49a7036fa15564bdbb6044e42bf04550bf1a096ad7e6a52',
      },
    ],
    ram: 4,
    context: 131072,
    tier: 'tiny',
    note: {
      en: 'Renames, titles, tags and summaries',
      fr: 'Renommer, titres, étiquettes et résumés',
      de: 'Umbenennen, Titel, Tags und Zusammenfassungen',
      es: 'Renombrar, títulos, etiquetas y resúmenes',
      hi: 'नाम बदलना, शीर्षक, टैग और सारांश',
      ja: '名前の変更、タイトル、タグ、要約',
    },
    profile: guided(16384, 0.45, 0.4),
  },
  {
    id: 'qwen-3.6-35b-a3b',
    name: 'Qwen 3.6 35B',
    family: 'qwen-3.6',
    licence: 'Apache-2.0',
    repo: 'ggml-org/Qwen3.6-35B-A3B-GGUF',
    files: [
      {
        quant: 'Q4_K_M',
        file: 'Qwen3.6-35B-A3B-Q4_K_M.gguf',
        size: 19 * GB,
        sha256: '671e47e0ec53c665d048b98c3ecbfd5236b5ca9c3e02ed19fc8f81f7b85140c7',
      },
    ],
    ram: 32,
    context: 262144,
    tier: 'alternative',
    note: {
      en: 'Strong at long context and structure',
      fr: 'Solide en contexte long et en structure',
      de: 'Stark bei langem Kontext und Struktur',
      es: 'Sólido con contexto largo y estructura',
      hi: 'लंबे संदर्भ और संरचना में मज़बूत',
      ja: '長いコンテキストと構成に強い',
    },
    profile: agent(98304, 0.74, 0.66),
  },
  {
    id: 'mistral-small-4',
    name: 'Mistral Small 4',
    family: 'mistral-small-4',
    licence: 'Apache-2.0',
    repo: 'mistralai/Mistral-Small-4-GGUF',
    files: [{ quant: 'Q4_K_M', file: 'Mistral-Small-4-Q4_K_M.gguf', size: 68 * GB, sha256: '' }],
    ram: 64,
    context: 131072,
    tier: 'workstation',
    note: {
      en: 'Excellent French',
      fr: 'Excellent en français',
      de: 'Hervorragend auf Französisch',
      es: 'Excelente en francés',
      hi: 'फ़्रेंच में बेहतरीन',
      ja: 'フランス語に優れる',
    },
    profile: agent(65536, 0.8, 0.86),
  },
  {
    id: 'qwen3-embedding-0.6b',
    name: 'Qwen3 Embedding 0.6B',
    family: 'qwen-3',
    licence: 'Apache-2.0',
    repo: 'Qwen/Qwen3-Embedding-0.6B-GGUF',
    files: [
      {
        quant: 'Q8_0',
        file: 'Qwen3-Embedding-0.6B-Q8_0.gguf',
        size: 0.6 * GB,
        sha256: '',
      },
    ],
    ram: 1,
    context: 8192,
    tier: 'embeddings',
    space: 'qwen3-embedding-0.6b',
    note: {
      en: 'Finds a passage from a description, on this computer',
      fr: 'Retrouve un passage d’après une description, sur cet ordinateur',
      de: 'Findet eine Passage anhand einer Beschreibung, auf diesem Computer',
      es: 'Encuentra un pasaje a partir de una descripción, en este equipo',
      hi: 'विवरण से कोई अंश ढूँढता है, इसी कंप्यूटर पर',
      ja: '説明から文章を探す（このコンピューター上で）',
    },
    profile: { ...guided(8192, 0, 0), structuredOutput: 'prompt' },
  },
]

const frontier = (context: number, max: boolean, effort?: Effort[]): Profile => ({
  harness: 'agent',
  max,
  structuredOutput: 'native',
  context,
  prose: { en: 0.92, fr: 0.88 },
  vision: true,
  files: ['image', 'pdf'],
  ...(effort ? { effort } : {}),
})

/** Hosted models Shiro has measured. Others a provider lists start as Guided until tested. */
export const HOSTED_MODELS: HostedModel[] = [
  {
    // Released 2026-11-09. Anthropic's strongest model, at twice Opus's price; adaptive thinking
    // is always on and forced tool use answers 400, which Shiro never sends.
    id: 'claude-fable-5-2',
    provider: 'anthropic',
    name: 'Claude Fable 5.2',
    pick: 'best',
    profile: frontier(800000, true, ['medium', 'high', 'xhigh', 'max']),
    price: { input: 8, output: 40, cached: 0.2 },
  },
  {
    id: 'claude-opus-5-5',
    provider: 'anthropic',
    name: 'Claude Opus 5.5',
    pick: 'best',
    profile: frontier(800000, true, ['medium', 'high', 'xhigh', 'max']),
    price: { input: 4, output: 20, cached: 0.2 },
  },
  {
    id: 'claude-sonnet-5-5',
    provider: 'anthropic',
    name: 'Claude Sonnet 5.5',
    pick: 'everyday',
    profile: frontier(800000, true, ['low', 'medium', 'high']),
    price: { input: 2, output: 10, cached: 0.1 },
  },
  {
    id: 'claude-haiku-5-5',
    provider: 'anthropic',
    name: 'Claude Haiku 5.5',
    pick: 'fast',
    profile: frontier(200000, false),
    // Two rate cards, split at a 100K-token prompt; a cache read is a tenth of the input price.
    price: {
      input: 0.1,
      output: 0.5,
      cached: 0.01,
      long: { above: 100_000, input: 0.5, output: 2.5, cached: 0.05 },
    },
  },
  {
    // Released 2026-12-11. OpenAI's strongest, at Fable's price and GPT-6.2 Astra's. Two rate
    // cards: a prompt past 272K tokens is billed whole at the long one (OpenAI's model page).
    id: 'gpt-6.3-astra',
    provider: 'openai',
    name: 'GPT-6.3 Astra',
    pick: 'best',
    profile: frontier(800000, true, ['low', 'medium', 'high']),
    price: {
      input: 8,
      output: 40,
      cached: 0.4,
      long: { above: 272_000, input: 16, output: 60, cached: 0.8 },
    },
  },
  {
    // The Astra before: no longer a pick, still run on Cloud for the writers who chose it.
    id: 'gpt-6.2-astra',
    provider: 'openai',
    name: 'GPT-6.2 Astra',
    profile: frontier(800000, true, ['low', 'medium', 'high']),
    price: { input: 8, output: 40, cached: 0.4 },
  },
  {
    id: 'gpt-6.2-sol',
    provider: 'openai',
    name: 'GPT-6.2 Sol',
    pick: 'everyday',
    profile: frontier(800000, true, ['low', 'medium', 'high']),
    price: { input: 2, output: 10, cached: 0.1 },
  },
  {
    id: 'gpt-6.1-sol',
    provider: 'openai',
    name: 'GPT-6.1 Sol',
    profile: frontier(400000, true, ['low', 'medium', 'high']),
  },
  {
    id: 'gpt-6-luna',
    provider: 'openai',
    name: 'GPT-6 Luna',
    pick: 'fast',
    // It thinks unless told not to: at low effort a title comes back in a dozen tokens, and
    // with none it spends a 40-token budget thinking (checked live, 2026-11-30).
    profile: {
      ...frontier(400000, false, ['low', 'medium', 'high']),
      prose: { en: 0.7, fr: 0.64 },
    },
    price: { input: 0.1, output: 0.5 },
  },
  {
    // Released 2026-11-18. Third on agentic benchmarks (Terminal-Bench 4.0 about 62-64%, beside
    // Sonnet 5.5), so it runs Max. Images, not PDF parts, on the OpenAI-compatible endpoint.
    id: 'gemini-4-neon',
    provider: 'google',
    name: 'Gemini 4 Neon',
    pick: 'best',
    profile: { ...frontier(1000000, true, ['low', 'medium', 'high']), files: ['image'] },
    price: { input: 3, output: 15, cached: 0.15 },
  },
  {
    id: 'gemini-3-pro',
    provider: 'google',
    name: 'Gemini 3 Pro',
    // Gemini's OpenAI-compatible endpoint takes images, not PDF file parts: PDFs go as text.
    profile: { ...frontier(1000000, false), files: ['image'] },
  },
  {
    // Through OpenRouter only. No Max until the evals have run on it (pnpm --filter @shiro/ai eval).
    id: 'grok-4.7',
    provider: 'openrouter',
    vendor: 'x-ai',
    name: 'Grok 4.7',
    pick: 'everyday',
    profile: { ...frontier(500000, false), prose: { en: 0.86, fr: 0.8 }, files: ['image'] },
    price: { input: 2, output: 6, cached: 0.5 },
  },
  {
    // Through OpenRouter only. No Max until the evals have run on it. Takes images, not PDFs.
    id: 'kimi-k3.1-pro',
    provider: 'openrouter',
    vendor: 'moonshotai',
    name: 'Kimi K3.1 Pro',
    pick: 'everyday',
    profile: { ...frontier(1000000, false), prose: { en: 0.86, fr: 0.8 }, files: ['image'] },
    price: { input: 0.25, output: 8.8, cached: 0.18 },
  },
  {
    id: 'mistral-large-latest',
    provider: 'mistral',
    name: 'Mistral Large',
    pick: 'best',
    // Mistral's own endpoint reads PDFs only in its own shape; Shiro sends their text instead.
    profile: { ...frontier(128000, false), prose: { en: 0.84, fr: 0.9 }, files: ['image'] },
  },
]

/** A typical call in Shiro: a scene's worth of context in, a few paragraphs out. */
const TYPICAL = { input: 8000, output: 800 }
/** Where a typical call's list price, in dollars, moves a model up a step of `costTier`. */
const COST_STEPS = [0.015, 0.04, 0.07]

/**
 * How dear a model is beside the others, from 1 to 4 (picked 2026-11-29: a scale in the model
 * menu, never an estimate in credits), from its list price on a typical call. Null without a
 * price: a model on this computer, or one the catalogue does not price.
 */
export function costTier(modelId: string): 1 | 2 | 3 | 4 | null {
  const bare = bareId(modelId)
  const price = HOSTED_MODELS.find((m) => m.id === bare && m.price)?.price
  if (!price) return null
  const usd = callUsd(price, TYPICAL.input, TYPICAL.output)
  return (COST_STEPS.filter((s) => usd >= s).length + 1) as 1 | 2 | 3 | 4
}

/**
 * The models a provider starts with when the writer adds a key: the catalogue's picks among the
 * models it lists, best first. OpenRouter lists other providers' models under their name
 * (`anthropic/claude-sonnet-5-5`), so their picks count there too. A custom endpoint is the
 * writer's own server: everything it lists is on. When the catalogue knows none of what a provider
 * lists, everything is on rather than nothing, so a key always gives the writer something to use.
 */
export function recommendedModels(provider: ProviderId, listed: { id: string }[]): string[] {
  if (provider === 'custom') return listed.map((m) => m.id)
  const order: ModelPick[] = ['best', 'everyday', 'fast']
  const picks = listed
    .map((m) => ({ id: m.id, hosted: pickOf(provider, m.id) }))
    .filter((m): m is { id: string; hosted: HostedModel } => !!m.hosted)
    .sort((a, b) => order.indexOf(a.hosted.pick!) - order.indexOf(b.hosted.pick!))
  return picks.length ? picks.map((m) => m.id) : listed.map((m) => m.id)
}

/** What a provider offers by default, known without asking it: for when its key cannot be used yet. */
export function knownModels(provider: ProviderId): { id: string; name: string }[] {
  return HOSTED_MODELS.filter(
    (h) => h.pick && (provider === 'openrouter' || h.provider === provider),
  ).map((h) => ({
    id: provider === 'openrouter' ? routerId(h) : h.id,
    name: h.name,
  }))
}

/** The catalogue entry that puts this listed model in the default set, if any. */
export function pickOf(provider: ProviderId, modelId: string): HostedModel | undefined {
  // A variant (`:batch`) is another way to call a pick, never one of the defaults itself.
  if (/:[a-z0-9-]+$/i.test(modelId)) return undefined
  const bare = bareId(modelId)
  return HOSTED_MODELS.find(
    (h) => h.pick && h.id === bare && (provider === 'openrouter' || h.provider === provider),
  )
}

/**
 * A listed model's id as the catalogue writes it: without OpenRouter's vendor prefix
 * (`google/`) and variant (`:batch`, `:free`), and with Claude's version in hyphens, as
 * Anthropic writes it (OpenRouter lists `claude-sonnet-5.5`).
 */
export function bareId(modelId: string): string {
  return plainId(modelId).replace(/:[a-z0-9-]+$/i, '')
}

/**
 * The same, keeping a variant: `anthropic/claude-sonnet-5.5` is Claude Sonnet 5.5, and its
 * `:free` or `:batch` is another way to call it, at another price.
 */
export function plainId(modelId: string): string {
  return modelId.replace(/^[a-z0-9-]+\//i, '').replace(/^(claude-[a-z]+-\d+)\.(\d+)/i, '$1-$2')
}

/**
 * A catalogue model's id at OpenRouter: under its maker, and Claude's version with a dot, as
 * OpenRouter writes it (`anthropic/claude-haiku-5.5`; the hyphens are Anthropic's own).
 */
export function routerId(m: Pick<HostedModel, 'id' | 'provider' | 'vendor'>): string {
  return `${m.vendor ?? m.provider}/${m.id.replace(/^(claude-[a-z]+-\d+)-(\d+)$/i, '$1.$2')}`
}

/**
 * What providers said about the models they list, the last time they were asked: whether a model
 * takes tools and JSON schemas, and its context. A model the catalogue has not measured runs on
 * what its provider says, rather than on the Guided harness meant for small models.
 */
const listedBy = new Map<string, ListedFacts>()
export interface ListedFacts {
  id: string
  context?: number
  /** Takes tool calls. */
  tools?: boolean
  /** Takes a JSON schema for its reply. */
  structured?: boolean
}
/** Keeps what a provider lists about its models, in place of what it listed before. */
export function noteListed(provider: ProviderId, models: ListedFacts[]) {
  for (const k of [...listedBy.keys()]) if (k.startsWith(`${provider}:`)) listedBy.delete(k)
  for (const m of models) listedBy.set(`${provider}:${m.id}`, m)
}

/** The profile of a model Shiro knows nothing about: Guided, the harness for small models. */
export const UNTESTED: Profile = {
  harness: 'guided',
  max: false,
  structuredOutput: 'prompt',
  context: 8192,
  prose: { en: 0.5, fr: 0.5 },
}

/**
 * What Shiro found out about models it does not know, and what the writer chose for any model
 * (`ModelCheck`), by `provider:model`: set by the app from its settings.
 */
const checkedBy = new Map<string, ModelCheck>()
/** Takes the checks the app keeps, in place of the ones before. */
export function noteChecked(checks: Record<string, ModelCheck>) {
  checkedBy.clear()
  for (const [k, c] of Object.entries(checks)) checkedBy.set(k, c)
}

/** The profile the catalogue measured for this model, if it did. */
function measured(provider: ProviderId, modelId: string): Profile | null {
  const bare = bareId(modelId)
  const local = LOCAL_MODELS.find(
    (m) => m.id === modelId || m.files.some((f) => f.file === modelId),
  )
  if (local) return local.profile
  const hosted = HOSTED_MODELS.find((m) => m.id === bare || m.id === modelId)
  if (hosted) return hosted.profile
  return claudeProfile(bare)
}

/** Whether Shiro knows this model from its catalogue: one it does not know is tested once on. */
export function isMeasured(provider: ProviderId, modelId: string): boolean {
  return provider === 'shiro' || !!measured(provider, modelId)
}

/** Finds a model's profile, whichever route it comes from. OpenRouter ids carry a vendor prefix. */
export function profileOf(
  provider: ProviderId,
  modelId: string,
  tested: Record<string, Profile> = {},
): Profile {
  const key = `${provider}:${modelId}`
  if (tested[key]) return tested[key]
  const known = measured(provider, modelId)
  const check = checkedBy.get(key)
  // The writer's choice wins over everything, the catalogue included; a test only over guesses.
  if (check?.by === 'writer') return asChecked(known ?? guessed(provider, modelId), check, key)
  if (known) return known
  if (check && !check.error) return asChecked(guessed(provider, modelId), check, key)
  return guessed(provider, modelId)
}

/** A profile turned to the harness a check gave, with what else the check found. */
function asChecked(base: Profile, check: ModelCheck, key: string): Profile {
  const schema =
    check.schema === undefined ? base.structuredOutput : check.schema ? 'native' : 'prompt'
  if (check.harness === 'guided')
    return { ...base, harness: 'guided', max: false, structuredOutput: schema }
  if (base.harness === 'agent') return { ...base, structuredOutput: schema }
  // Agent from Guided: the context the provider lists, else room for the tools and a chapter (a
  // local server's model is often run with less).
  const local = /^(llamacpp|ollama|lmstudio|custom):/.test(key)
  const context = listedBy.get(key)?.context ?? (local ? 32768 : 128000)
  return { ...unmeasured(context), structuredOutput: schema, vision: false, files: [] }
}

/** How Shiro drives a model nothing measured: by its family, by what its provider lists, or Guided. */
function guessed(provider: ProviderId, modelId: string): Profile {
  const key = `${provider}:${modelId}`
  const bare = bareId(modelId)
  // A local server's model is the writer's own: Guided, unless the catalogue knows it.
  if (provider === 'llamacpp' || provider === 'ollama' || provider === 'lmstudio') return UNTESTED
  const listed = listedBy.get(key)
  if (listed?.tools === false) return UNTESTED
  const family = familyProfile(bare)
  if (family)
    return listed?.context ? { ...family, context: Math.min(listed.context, 1000000) } : family
  // The tools alone are some 18,000 tokens: a model with less room than this stays Guided.
  if (listed?.tools && (listed.context ?? 0) >= 64000)
    return {
      ...unmeasured(listed.context ?? 64000),
      structuredOutput: listed.structured ? 'native' : 'prompt',
      vision: false,
      files: [],
    }
  return UNTESTED
}

/**
 * A model Shiro has not measured that takes tools: the Agent harness, without Max, whose long
 * tasks wait for a measured model, and with prose scores below the measured frontier's.
 */
const unmeasured = (context: number): Profile => ({
  ...frontier(Math.min(context, 1000000), false),
  prose: { en: 0.8, fr: 0.74 },
  files: ['image'],
})

/**
 * Gemini from 3 and GPT from 5, the catalogue's or not: every one takes tools and JSON schemas.
 * Image, audio and voice models share the names, and stay out.
 */
function familyProfile(id: string): Profile | null {
  if (/image|audio|realtime|tts|transcribe|embedding|search|omni|banana|live/i.test(id)) return null
  const gemini = /^gemini-(\d+)(?:\.\d+)?-/i.exec(id)
  if (gemini && Number(gemini[1]) >= 3) return unmeasured(1000000)
  const gpt = /^gpt-(\d+)(?:\.\d+)?(?:$|-)/i.exec(id)
  if (gpt && Number(gpt[1]) >= 5) return unmeasured(400000)
  return null
}

/**
 * A Claude model the catalogue does not list yet (a new release, or an older one the writer
 * turned on): from Claude 4.6 on they all take tools and native structured output, so they get
 * the Agent harness rather than Guided, whose JSON-in-the-prompt they do not need.
 */
function claudeProfile(id: string): Profile | null {
  const m = /^claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d{1,2}))?(?:$|-)/i.exec(id)
  if (!m) return null
  const major = Number(m[2])
  const minor = Number(m[3] ?? 0)
  if (major < 4 || (major === 4 && minor < 6)) return null
  const big = m[1]!.toLowerCase() !== 'haiku'
  return frontier(200000, big && major >= 5)
}

export function displayName(provider: ProviderId, modelId: string): string {
  const bare = bareId(modelId)
  return (
    LOCAL_MODELS.find((m) => m.id === modelId || m.files.some((f) => f.file === modelId))?.name ??
    HOSTED_MODELS.find((m) => m.id === bare)?.name ??
    modelId.replace(/^[a-z0-9-]+\//i, '').replace(/\.gguf$/i, '')
  )
}

export interface Hardware {
  machine: string
  /** Gigabytes. */
  memory: number
  /** Currently available system memory, in bytes. */
  availableBytes?: number
  gpu?: string
  /** Gigabytes of dedicated video memory; Apple Silicon shares memory. */
  vram?: number
  appleSilicon?: boolean
}

/** One tier to recommend for this machine, plus a quick model. */
export function recommend(hw: Hardware): { write: LocalModel; quick: LocalModel } {
  const usable = hw.appleSilicon ? hw.memory * 0.75 : Math.max(hw.memory * 0.6, hw.vram ?? 0)
  const by = (id: string) => LOCAL_MODELS.find((m) => m.id === id)!
  const write =
    usable >= 48
      ? by('gemma-4-31b')
      : usable >= 22
        ? by('gemma-4-26b-a4b')
        : usable >= 6
          ? by('gemma-4-e4b')
          : by('gemma-4-e2b')
  const quick = usable >= 6 ? by('gemma-4-e4b') : by('gemma-4-e2b')
  return { write, quick }
}

/** Whether a model fits this machine at all. */
export function fits(m: LocalModel, hw: Hardware): boolean {
  return m.ram <= hw.memory
}

// ---------------------------------------------------------------- search models

/**
 * Where vectors from one search model live (docs/search, section 2.1): vectors are only compared
 * within a space, and the index is kept per space. Every route to Qwen3 Embedding 0.6B (Shiro's
 * own server, Ollama, Shiro Cloud, OpenRouter) shares one space, so a book read on the desktop is
 * searchable on the phone.
 */
export interface EmbeddingSpace {
  id: string
  name: string
  /** Dimensions kept: the model's vectors are cut to this length and made unit length again. */
  keep: number
  /** Put before a query, never before a passage. */
  query?: string
}

export const EMBEDDING_SPACES: Record<string, EmbeddingSpace> = {
  'qwen3-embedding-0.6b': {
    id: 'qwen3-embedding-0.6b',
    name: 'Qwen3 Embedding 0.6B',
    keep: 512,
    query:
      'Instruct: Given a description of a moment, a scene or an idea, retrieve the passages of the book that match it\nQuery:',
  },
  // Shiro Cloud's and OpenRouter's: no host serves the 0.6B model there (checked live on
  // 2026-11-30), so the hosted routes read with its larger sibling. Its vectors are its own: a
  // book read on Cloud is not searched with the vectors a computer made, and the other way round.
  'qwen3-embedding-4b': {
    id: 'qwen3-embedding-4b',
    name: 'Qwen3 Embedding 4B',
    keep: 512,
    query:
      'Instruct: Given a description of a moment, a scene or an idea, retrieve the passages of the book that match it\nQuery:',
  },
  'text-embedding-3-small': {
    id: 'text-embedding-3-small',
    name: 'OpenAI Text Embedding 3 Small',
    keep: 512,
  },
  'gemini-embedding-001': { id: 'gemini-embedding-001', name: 'Gemini Embedding', keep: 768 },
  'mistral-embed': { id: 'mistral-embed', name: 'Mistral Embed', keep: 1024 },
}

/** A search model a provider serves, and its list price per million tokens. */
export interface HostedEmbedding {
  provider: ProviderId
  id: string
  space: string
  price: number
}

export const HOSTED_EMBEDDINGS: HostedEmbedding[] = [
  { provider: 'shiro', id: 'qwen3-embedding-4b', space: 'qwen3-embedding-4b', price: 0.02 },
  {
    provider: 'openrouter',
    id: 'qwen/qwen3-embedding-4b',
    space: 'qwen3-embedding-4b',
    price: 0.02,
  },
  {
    provider: 'openai',
    id: 'text-embedding-3-small',
    space: 'text-embedding-3-small',
    price: 0.02,
  },
  { provider: 'mistral', id: 'mistral-embed', space: 'mistral-embed', price: 0.1 },
  { provider: 'google', id: 'gemini-embedding-001', space: 'gemini-embedding-001', price: 0.15 },
]

/**
 * Hosted search models that are gone, and what took their place: a search model the writer chose
 * before moves with it instead of leaving search with no model.
 */
const RETIRED_SEARCH: Record<string, string> = {
  'shiro:qwen3-embedding-0.6b': 'qwen3-embedding-4b',
  'openrouter:qwen/qwen3-embedding-0.6b': 'qwen/qwen3-embedding-4b',
}
/** A saved search model as it is offered today. */
export function currentSearch<T extends { provider: ProviderId; modelId: string }>(r: T): T {
  const now = RETIRED_SEARCH[`${r.provider}:${r.modelId}`]
  return now ? { ...r, modelId: now } : r
}

/** Qwen3 Embedding 0.6B as Ollama, LM Studio or a GGUF file name it. */
const QWEN_SEARCH = /qwen3[-_ ]?embedding[-_:]?0\.6b/i

/** True for a model a local or custom server lists that looks like a search model. */
export function looksLikeEmbedding(id: string): boolean {
  return /embed/i.test(id)
}

/**
 * The space of a search model: a known one, or one of its own for any other model a server
 * lists (kept at no more than 1024 dimensions).
 */
export function spaceOf(provider: ProviderId, modelId: string): EmbeddingSpace {
  const hosted = HOSTED_EMBEDDINGS.find((m) => m.provider === provider && m.id === modelId)
  const local = LOCAL_MODELS.find((m) => m.files.some((f) => f.file === modelId))?.space
  const id = hosted?.space ?? local ?? (QWEN_SEARCH.test(modelId) ? 'qwen3-embedding-0.6b' : null)
  if (id && EMBEDDING_SPACES[id]) return EMBEDDING_SPACES[id]
  const slug = modelId
    .toLowerCase()
    .replace(/\.gguf$/, '')
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return { id: `${provider}-${slug}`.slice(0, 80), name: modelId, keep: 1024 }
}

/** List price per million tokens of a hosted search model, or 0 when it runs locally. */
export function embeddingPrice(provider: ProviderId, modelId: string): number {
  return HOSTED_EMBEDDINGS.find((m) => m.provider === provider && m.id === modelId)?.price ?? 0
}
