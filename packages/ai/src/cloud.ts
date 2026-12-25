import { clientHeaders, CREDIT_USD } from '@shiro/core'
import { callUsd, HOSTED_EMBEDDINGS, HOSTED_MODELS, routerId, type HostedModel } from './catalogue'
import { isCloudClaude, PROVIDERS } from './providers'

/**
 * Shiro Cloud's hosted models (handoff decision B4) and how a call is priced in credits. The
 * client and the closed proxy share this table, so the cost shown is the cost charged.
 */

/** What a call through the proxy is for. Max tasks and images always ask before using credits. */
/**
 * What Shiro Cloud meters a call as and picks its default model by (`x-shiro-task`): a word of the
 * protocol between the app and Shiro Cloud, not a setting. The app derives it from the action
 * that runs (`meterOf`).
 */
export type CloudTask =
  'write' | 'long' | 'rewrite' | 'analyze' | 'chat' | 'background' | 'embeddings' | 'max'

/**
 * What Shiro Cloud has a default model for: each task it meters, and the two quiet jobs whose
 * pick is their own (`ModelUse.own`). `open` and `picture` are never sent as a task: both meter as
 * `background`.
 */
export type CloudUse = Exclude<CloudTask, 'embeddings'> | 'open' | 'picture'

/** Meter names before the kinds, as older clients still send them. */
export const OLD_TASKS: Record<string, CloudTask> = {
  edit: 'rewrite',
  review: 'analyze',
  quick: 'background',
}

/** Hosted models on Cloud: the catalogue's models with a list price. */
export const CLOUD_MODELS: HostedModel[] = HOSTED_MODELS.filter((m) => !!m.price)

/** The chat model per task when the writer has not picked one; search has `CLOUD_EMBEDDING`. */
export const CLOUD_DEFAULTS: Record<CloudUse, string> = {
  chat: 'claude-sonnet-5-5',
  write: 'claude-sonnet-5-5',
  long: 'claude-sonnet-5-5',
  rewrite: 'claude-sonnet-5-5',
  analyze: 'claude-sonnet-5-5',
  // The new chat's opening (docs/new-chat).
  open: 'claude-haiku-5-5',
  // Pictures need a model that sees images.
  picture: 'claude-haiku-5-5',
  background: 'gpt-6-luna',
  max: 'claude-opus-5-5',
}

/**
 * Shiro's lighter model: the Light setup's model on Cloud, and what a request too heavy for what
 * is left of the free allowance may try instead. Never a way on past the credits: there, the
 * writer adds credits, moves to a bigger plan or uses their own key (docs/ai/payers.md).
 * Part of the lineup the server publishes (`applyCloudLineup`), so the app names the model the server runs, not the one it shipped with.
 */
export let FALLBACK_MODEL = 'claude-haiku-5-5'

/**
 * The hosted models the free allowance runs (`FREE_ALLOWANCE` in @shiro/core): every text model
 * on Cloud, Max included (2026-11-29), and FLUX.2 klein pictures (`COVER_MODEL`, 2026-12-05).
 * Every other picture model, shorts and clips come with a plan. The
 * allowance is counted in credits at each model's list price, so a costly model spends it sooner
 * and the month's cost stays the same. The app and the proxy share this list.
 */
export const FREE_CLOUD_MODELS: string[] = CLOUD_MODELS.map((m) => m.id)
export const isFreeCloudModel = (id: string) => FREE_CLOUD_MODELS.includes(id)
/** Whether the free allowance runs Max: the app and the proxy both ask. */
export const FREE_RUNS_MAX = true

/**
 * The models each of Shiro's own setups offers in the model menu, in order (2026-11-29):
 * the ones a writer switches between there. A model the writer cannot reach (no key, signed out)
 * is passed over; search finds every other. The first is not the setup's default: that is
 * `CLOUD_DEFAULTS` (`chat` for Balanced, `max` for Best, `FALLBACK_MODEL` for Light, `useUnder`
 * in setups.ts).
 */
export const CLOUD_SETUPS: Record<'light' | 'balanced' | 'best', string[]> = {
  // The cheapest of each maker (2026-12-02).
  light: ['claude-haiku-5-5', 'gpt-6-luna'],
  balanced: ['gpt-6.2-sol', 'claude-opus-5-5', 'claude-sonnet-5-5', 'kimi-k3.1-pro', 'grok-4.7'],
  best: ['gpt-6.3-astra', 'claude-fable-5-2', 'claude-opus-5-5', 'gemini-4-neon', 'grok-4.7'],
}

export function cloudModel(id: string): HostedModel | undefined {
  return CLOUD_MODELS.find((m) => m.id === id)
}

/**
 * Credits for a call: list price per million tokens, in units of $0.001, rounded up. `cached` and
 * `written` are the parts of `input` the provider reported as read from and written to its cache
 * (see `callUsd`); `long` is the part of `written` kept for an hour.
 */
export function creditsFor(
  model: string,
  input: number,
  output: number,
  cached?: number,
  written?: number,
  long?: number,
): number {
  const m = cloudModel(model)
  if (!m?.price) return 0
  return Math.ceil(callUsd(m.price, input, output, cached, written, long) / CREDIT_USD - 1e-9)
}

/**
 * A typical chat reply, for the estimate Settings shows beside a model: a scene's worth of context
 * and Shiro's tools in (the tools alone are some 18,000 tokens), a few paragraphs out.
 */
const TYPICAL = { context: 8000, tools: 18_000, turn: 2000, output: 800 }

/**
 * About what a chat reply costs on a hosted model, in credits: the first of a conversation and
 * those after it. Claude keeps a conversation's prompt for an hour, so the first reply pays for
 * writing it (twice the input price) and the next ones read it back at the cache price; only what
 * the turn adds is written. Other models are counted at the input price each time, as they are
 * charged unless their provider reports a cache read.
 */
export function replyCredits(model: string): { first: number; next: number } {
  const prompt = TYPICAL.context + TYPICAL.tools
  if (!isCloudClaude(model)) {
    const each = creditsFor(model, prompt, TYPICAL.output)
    return { first: each, next: each }
  }
  return {
    first: creditsFor(model, prompt, TYPICAL.output, 0, prompt, prompt),
    next: creditsFor(
      model,
      prompt + TYPICAL.turn,
      TYPICAL.output,
      prompt,
      TYPICAL.turn,
      TYPICAL.turn,
    ),
  }
}

/**
 * What Shiro Cloud runs, as the server publishes it (`GET /v1/public/ai/lineup`, docs/ai/setups.md):
 * each task's model, the hosted models and which of them the free allowance runs. The server sends
 * the tables above as it runs them, so on the day a new model ships, an app that has not been
 * updated builds its untouched setups' chains on it too (SetupNotices says so, with Undo).
 */
export interface CloudLineup {
  defaults: Record<CloudUse, string>
  models: HostedModel[]
  free: string[]
  /** The models each of Shiro's setups offers (`CLOUD_SETUPS`); missing from an older server. */
  setups?: Record<'light' | 'balanced' | 'best', string[]>
  /** Shiro's lighter model (`FALLBACK_MODEL`); missing from an older server. */
  fallback?: string
}

export function cloudLineup(): CloudLineup {
  return {
    defaults: { ...CLOUD_DEFAULTS },
    models: [...CLOUD_MODELS],
    free: [...FREE_CLOUD_MODELS],
    setups: {
      light: [...CLOUD_SETUPS.light],
      balanced: [...CLOUD_SETUPS.balanced],
      best: [...CLOUD_SETUPS.best],
    },
    fallback: FALLBACK_MODEL,
  }
}

const isObject = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x)

/** A hosted model as the server sent it, or null when it is not one. */
function lineupModel(x: unknown): HostedModel | null {
  if (!isObject(x) || typeof x.id !== 'string' || typeof x.name !== 'string') return null
  if (typeof x.provider !== 'string' || !(x.provider in PROVIDERS)) return null
  const p = x.profile
  if (!isObject(p) || typeof p.context !== 'number' || !isObject(p.prose)) return null
  const price = x.price
  if (!isObject(price) || typeof price.input !== 'number' || typeof price.output !== 'number')
    return null
  return x as unknown as HostedModel
}

/**
 * Takes the lineup the server published in place of the one this app shipped with. Anything that
 * does not hold together is left as it was. True when something changed.
 */
export function applyCloudLineup(raw: unknown): boolean {
  if (!isObject(raw) || !Array.isArray(raw.models) || !isObject(raw.defaults)) return false
  const models = raw.models.map(lineupModel)
  if (!models.length || models.some((m) => !m)) return false
  const ids = new Set(models.map((m) => m!.id))
  const defaults = { ...CLOUD_DEFAULTS }
  for (const task of Object.keys(CLOUD_DEFAULTS) as (keyof typeof CLOUD_DEFAULTS)[]) {
    const id = raw.defaults[task]
    if (typeof id === 'string' && ids.has(id)) defaults[task] = id
  }
  const free = Array.isArray(raw.free)
    ? raw.free.filter((id): id is string => typeof id === 'string' && ids.has(id))
    : FREE_CLOUD_MODELS
  // A model a setup offers may come by a writer's key only, so any id is kept, in its order.
  const setups = {
    light: [...CLOUD_SETUPS.light],
    balanced: [...CLOUD_SETUPS.balanced],
    best: [...CLOUD_SETUPS.best],
  }
  if (isObject(raw.setups))
    for (const kind of ['light', 'balanced', 'best'] as const) {
      const list = raw.setups[kind]
      if (Array.isArray(list))
        setups[kind] = [
          ...new Set(list.filter((id): id is string => typeof id === 'string' && !!id)),
        ].slice(0, 12)
    }
  const before = JSON.stringify(cloudLineup())
  CLOUD_MODELS.splice(0, CLOUD_MODELS.length, ...(models as HostedModel[]))
  Object.assign(CLOUD_DEFAULTS, defaults)
  FREE_CLOUD_MODELS.splice(0, FREE_CLOUD_MODELS.length, ...free)
  Object.assign(CLOUD_SETUPS, setups)
  if (typeof raw.fallback === 'string' && ids.has(raw.fallback)) FALLBACK_MODEL = raw.fallback
  // The catalogue knows the new models too: their profile, and their pick for a writer's key.
  for (const m of models as HostedModel[]) {
    const at = HOSTED_MODELS.findIndex((h) => h.id === m.id && h.provider === m.provider)
    if (at >= 0) HOSTED_MODELS[at] = m
    else HOSTED_MODELS.push(m)
  }
  return JSON.stringify(cloudLineup()) !== before
}

/**
 * Cloud's search model (docs/search): Qwen3 Embedding 4B. It was the 0.6B model Shiro runs on a
 * computer, so that both shared one index, until no host served that one through the router.
 */
export const CLOUD_EMBEDDING = HOSTED_EMBEDDINGS.find((m) => m.provider === 'shiro')!

/**
 * Credits for a search call. A call is usually worth a fraction of a credit, so it is rounded up
 * or down at random in proportion: over a book, the writer pays the list price in whole credits.
 */
export function embeddingCredits(tokens: number, random: () => number = Math.random): number {
  const credits = (tokens * CLOUD_EMBEDDING.price) / 1e6 / CREDIT_USD
  const whole = Math.floor(credits)
  return whole + (random() < credits - whole ? 1 : 0)
}

/** The search model's id at the upstream router. */
export const CLOUD_EMBEDDING_UPSTREAM = 'qwen/qwen3-embedding-4b'

/** The model's id at the upstream router: OpenRouter's own name for it (`routerId`). */
export function upstreamId(model: string): string {
  const m = cloudModel(model)
  return m ? routerId(m) : model
}

/**
 * Headers the client sends with each call through the proxy. `run` names the chat turn or action
 * run, so the AI history can show the prompt and result this device kept for it.
 */
export function cloudHeaders(
  task: CloudTask,
  useCredits: boolean,
  run?: string,
): Record<string, string> {
  return {
    'x-shiro-task': task,
    ...(useCredits ? { 'x-shiro-credits': 'yes' } : {}),
    ...(run ? { 'x-shiro-run': run } : {}),
    // Which app is asking (core, sync/client.ts): Shiro Cloud tells one too old to update.
    ...clientHeaders(),
  }
}
