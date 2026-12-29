import {
  adapterFor,
  localWindow,
  requestWindow,
  measureLocal,
  type Profile,
  AiError,
  isCloudStop,
  cloudMedia,
  falMedia,
  readFalModel,
  readReplicateModel,
  readSirayModel,
  replicateMedia,
  SIRAY_SPECS,
  sirayMedia,
  CLOUD_MODELS,
  CLOUD_SETUPS,
  applyCloudLineup,
  cloudHeaders,
  DEFAULT_GUARDS,
  displayName,
  isLocalUrl,
  listModels,
  noteListed,
  noteChecked,
  checkModel,
  isMeasured,
  verifyKey,
  knownModels,
  recommendedModels,
  LOCAL_MODELS,
  PROVIDERS,
  profileOf,
  savedChain,
  BUILT_IN,
  isSmallModel,
  meterOf,
  buildChain,
  dedupeChain,
  explainError,
  readsFiles,
  MAX_CHAIN,
  sameRef,
  migrateModelSettings,
  loadSetups,
  insertShiro,
  SETUP_KINDS,
  setupSettings,
  setupAllows,
  useUnder,
  findSetup,
  firstKind,
  isShiroSetup,
  newSetupId,
  CATEGORIES,
  type Setup,
  type SetupKind,
  cloudUpstream,
  creditsFor,
  withFitEffort,
  isFreeCloudModel,
  FREE_RUNS_MAX,
  priceOf,
  recordRequests,
  embedder as makeEmbedder,
  embeddingPrice,
  embedTokens,
  HOSTED_EMBEDDINGS,
  LOCAL_SEARCH_URL,
  looksLikeEmbedding,
  refKey,
  spaceOf,
  type Embedder,
  type Connection,
  type Adapter,
  type MediaModel,
  type MediaRunner,
  type CloudTask,
  type GuardSettings,
  type ListedModel,
  type ModelHandle,
  type ModelRef,
  type ModelCheck,
  type Harness,
  type ModelSettings,
  type Category,
  type Fallback,
  type FallbackWhy,
  type ProviderConfig,
  type ProviderId,
  type ModelUse,
  type BuiltInId,
} from '@shiro/ai'
import {
  hasHostedAi,
  newId,
  SETUP_KIND_ICON,
  type AccountAiSetups,
  type AiStop,
  type AiStopReason,
  type SetupIcon,
  type Billing,
  type VaultFs,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef, watch } from 'vue'
import { keepConsents, readConsents, type AiConsent } from '../ai-consent'
import { useOfflineStore } from './offline'
import { useBackend, type SecretsStatus } from '../backend/types'
import { isSecretLocked, onSecretsUnlocked } from '../secrets/gate'
import { localDownloads } from './localDownloads'
import { localServer } from './localServer'
import { useAiHistoryStore, type CallOrigin } from './aiHistory'
import { useInspectorStore, type RunKind } from './inspector'
import { useEncryptionStore } from './encryption'
import { useWorkspaceStore } from './workspace'

const KEY = 'shiro.ai'
/** fal's API for reading a model to add; its queue, where runs go, is the provider's address. */
const FAL_API = 'https://api.fal.ai/v1'

/** What the inspector calls a request: its action's kind, or other for what runs by itself. */
const runKind = (u: ModelUse): RunKind => (u.quiet ? 'other' : u.kind)

/** An action that runs on a model: one of Shiro's built-ins by id, or an action's own use. */
export type UseOf = ModelUse | BuiltInId
const useOf = (u: UseOf): ModelUse => (typeof u === 'string' ? BUILT_IN[u] : u)

/** The test of a model Shiro does not know (`checkModel`), as the AI history names it. */
const CHECK_USE: ModelUse = {
  key: 'shiro/model-check',
  category: 'behind',
  kind: 'chat',
  size: 'fast',
  quiet: true,
}

/** What Shiro builds a category's chain for, when Settings shows it. */
const CATEGORY_USE: Record<Category, ModelUse> = {
  write: BUILT_IN['chat-edits'],
  ask: BUILT_IN.chat,
  behind: BUILT_IN.reading,
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/** How far AI reaches: nowhere, the chat only, or everywhere. */
export type AiReach = 'off' | 'chat' | 'all'

export type AnalysisPolicy = 'off' | 'local' | 'any'

/** Project AI settings, in `.shiro/settings.json` under `ai`. */
export interface ProjectAi {
  off?: boolean
  /** The book's AI Setup, by id (the writer's own setups are random ids). */
  setup?: string
  /**
   * The setup's kind, kept beside its id: on a device or for a co-author without that setup, the
   * book runs on theirs of the same kind, and `local` stays a lock for everyone.
   */
  kind?: SetupKind
  analysis?: AnalysisPolicy
  /** When the book may be read for search by meaning in the background (docs/search). */
  meaning?: AnalysisPolicy
}

interface Saved {
  off?: boolean
  /** AI on in the chat only: every other AI place is hidden. */
  chatOnly?: boolean
  models?: ModelSettings
  /** The AI Setups, Shiro's three first. */
  setups?: Setup[]
  /** Shiro's own setups the list was already offered (`AccountAiSetups.known`). */
  known?: string[]
  /** The setup picked last for a new book or changed on a book: the next new book starts on it. */
  lastSetup?: string
  /** Which setup each book runs on, by project id, as last seen here: "Used by 3 books". */
  books?: Record<string, string>
  /** The model each setup was last seen leading with, and picks already offered: new model notices. */
  seen?: Record<string, string>
  providers?: Partial<Record<ProviderId, ProviderConfig>>
  guards?: GuardSettings
  mode?: 'manual' | 'auto' | 'max'
  /** False: the Shiro panel suggests nothing, and the suggestions model is never called. */
  suggestions?: boolean
  /**
   * The new chat's opening (Settings › Models › Opening a project): false is Off, true is on even
   * with a local model, absent is on unless the opening would run on a local model.
   */
  opening?: boolean
  /** What Shiro Cloud last said it runs (`applyCloudLineup`), for the next start offline. */
  lineup?: unknown
  /**
   * Models Shiro does not know, as it tested them, and what the writer chose for any model, by
   * `provider:model` (`ModelCheck`): whether Shiro drives it with its tools or it answers only.
   */
  checks?: Record<string, ModelCheck>
}

function load(): Saved {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Saved
  } catch {
    return {}
  }
}

const LOCAL: ProviderId[] = ['llamacpp', 'ollama', 'lmstudio']

/** Providers whose key is a secret: the names You › Keys shows, with their last four. */
export function keyProviders(): ProviderId[] {
  return (Object.keys(PROVIDERS) as ProviderId[]).filter((id) => PROVIDERS[id].needsKey)
}
const SETTINGS = '.shiro/settings.json'

/** The catalogue entry for a downloaded GGUF file, when Shiro offers it. */
function catalogued(file: string) {
  return LOCAL_MODELS.find((m) => m.files.some((f) => f.file === file))
}

/**
 * Which models Shiro uses and how to reach them (handoff section 8). Settings live on this device;
 * keys live in the keychain (desktop) or this tab (web), never in settings.
 */
export interface WaitingFor {
  what: 'question' | 'action'
  /** The action's name, for the line that says it waits. */
  label?: string
  /** The chat reply that was stopped, marked "Waiting for credits" while it waits. */
  turn?: string
  resume: () => unknown
  /**
   * The same request on Shiro's lighter model (`FALLBACK_MODEL`), for a call too heavy for what is
   * left of the free credits: at a fraction of the price, it often fits. `model` is its name.
   */
  lighter?: { model: string; run: () => unknown }
}

export const useAiStore = defineStore('ai', () => {
  const backend = useBackend()
  const saved = load()
  // Shiro Cloud's models as the server last published them, before any chain is built.
  if (saved.lineup) applyCloudLineup(saved.lineup)
  /** Counts the lineups taken from the server: chains and model lists are built again on each. */
  const lineupVersion = ref(0)
  let lineup: unknown = saved.lineup
  const off = ref(saved.off ?? false)
  const chatOnly = ref(saved.chatOnly ?? false)
  /** Each account's answer to the consent a phone app from a store asks for (ai-consent.ts). */
  const consents = ref(readConsents())
  const consent = computed(() => consents.value[backend.cloud?.state.account?.id ?? ''] ?? null)
  /** No yes yet where one is needed: AI is off on this device, whatever the account chose. */
  const unallowed = computed(() => !!backend.store && consent.value !== 'yes')
  /** AI is on for the account and this device has not been asked: the app asks (AiConsent.vue). */
  const asksConsent = computed(
    () => !!backend.store && !!backend.cloud?.state.account && !off.value && !consent.value,
  )
  /** The writer's answer; null asks again. */
  function setConsent(answer: AiConsent | null) {
    const id = backend.cloud?.state.account?.id
    if (!backend.store || !id) return
    const next = { ...consents.value }
    if (answer) next[id] = answer
    else delete next[id]
    consents.value = next
    keepConsents(next)
  }
  /** The writer turned AI on here after a no: asked again rather than taken for a yes. */
  function reconsider() {
    if (consent.value === 'no') setConsent(null)
  }
  const before = migrateModelSettings(saved.models)
  /** The AI Setups (docs/ai/setups.md). */
  const setups = ref<Setup[]>(loadSetups(saved.setups, saved.known))
  /** Actions set apart and the search model: shared by every setup (pick 4A). */
  const shared = ref<Pick<ModelSettings, 'actions' | 'search'>>({
    ...(before.actions ? { actions: before.actions } : {}),
    ...(before.search ? { search: before.search } : {}),
  })
  const lastSetup = ref<string | undefined>(saved.lastSetup)
  const bookSetups = ref<Record<string, string>>(saved.books ?? {})
  const seenPicks = ref<Record<string, string>>(saved.seen ?? {})
  const providers = ref<Partial<Record<ProviderId, ProviderConfig>>>(saved.providers ?? {})
  const guards = ref<GuardSettings>({ ...DEFAULT_GUARDS, ...saved.guards })
  const defaultMode = ref<'manual' | 'auto' | 'max'>(saved.mode ?? 'manual')
  /** Suggested follow-ups above the message box (Settings › Models › Suggestions: Off). */
  const suggestions = ref(saved.suggestions ?? true)
  /** The opening's switch as the writer set it; undefined until they do (docs/new-chat). */
  const opening = ref<boolean | undefined>(saved.opening)
  /** Models Shiro tested or the writer set (`ModelCheck`); every profile reads them. */
  const checks = ref<Record<string, ModelCheck>>(saved.checks ?? {})
  noteChecked(checks.value)
  // At once: a profile read right after the writer chooses must see the choice.
  watch(checks, (c) => noteChecked(c), { flush: 'sync' })

  watch(
    [
      off,
      chatOnly,
      setups,
      shared,
      lastSetup,
      bookSetups,
      seenPicks,
      providers,
      guards,
      defaultMode,
      suggestions,
      opening,
      lineupVersion,
      checks,
    ],
    () => {
      try {
        globalThis.localStorage?.setItem(
          KEY,
          JSON.stringify({
            off: off.value,
            ...(chatOnly.value ? { chatOnly: true } : {}),
            models: { chains: {}, ...shared.value },
            setups: setups.value,
            known: SETUP_KINDS,
            ...(lastSetup.value ? { lastSetup: lastSetup.value } : {}),
            books: bookSetups.value,
            seen: seenPicks.value,
            providers: providers.value,
            guards: guards.value,
            mode: defaultMode.value,
            ...(suggestions.value ? {} : { suggestions: false }),
            ...(opening.value === undefined ? {} : { opening: opening.value }),
            ...(lineup ? { lineup } : {}),
            ...(Object.keys(checks.value).length ? { checks: checks.value } : {}),
          }),
        )
      } catch {
        // Storage can be unavailable; settings then last for the session only.
      }
    },
    { deep: true },
  )

  // ---------------------------------------------------------------- keys

  /** Which providers have a key, without holding the keys themselves in memory longer than needed. */
  const keyed = ref<Partial<Record<ProviderId, boolean>>>({})
  /**
   * Where keys are kept and whether they can be read now, from the backend's status: saved marks
   * and tails without reading a single key, so opening the app never opens the keychain.
   */
  const keyStatus = ref<SecretsStatus | null>(null)
  /** The last writer's action stopped because the keychain stayed locked. */
  const locked = ref(false)
  /** The keychain stayed locked and this model needs it. A model on this computer never does. */
  function lockedFor(r: ModelRef | null | undefined) {
    return locked.value && !!r && r.route !== 'local'
  }
  async function loadKeys() {
    const secrets = backend.secrets
    if (!secrets) return
    const ids = keyProviders()
    if (secrets.status) {
      try {
        const st = await secrets.status(ids, ids)
        keyStatus.value = st
        keyed.value = Object.fromEntries(ids.map((id) => [id, !!st.items[id]?.saved]))
        return
      } catch {
        // Fall back to reading each key.
      }
    }
    const out: Partial<Record<ProviderId, boolean>> = {}
    for (const id of ids)
      // Locked is not missing: a key that cannot be read now still counts as saved.
      out[id] = await secrets.get(id).then(
        (k) => !!k,
        (e) => isSecretLocked(e),
      )
    keyed.value = out
  }
  const initialKeys = loadKeys()
  onSecretsUnlocked(() => {
    locked.value = false
    void loadKeys()
    // The key can answer now: what it really offers takes over from what it is known to offer.
    if (assumed.size) void discover([...assumed])
  })

  async function setKey(id: ProviderId, key: string, config: ProviderConfig = {}) {
    await backend.secrets?.set(id, key.trim(), { tail: true })
    if (backend.secrets?.status) void loadKeys()
    providers.value = { ...providers.value, [id]: { ...providers.value[id], ...config } }
    keyed.value = { ...keyed.value, [id]: true }
    found.value = { ...found.value, [id]: undefined }
  }
  /**
   * Deletes a provider's key. The writer's choices for it (which models are on) are kept, so adding
   * a key again brings them back; only the custom provider, whose address is what connects it, is
   * forgotten whole.
   */
  async function removeKey(id: ProviderId) {
    await backend.secrets?.remove(id)
    keyed.value = { ...keyed.value, [id]: false }
    if (id === 'custom') {
      const { [id]: _drop, ...rest } = providers.value
      void _drop
      providers.value = rest
    }
    found.value = { ...found.value, [id]: undefined }
  }

  /**
   * Asks the provider whether a key works before it is saved. A key the provider turns down is
   * `refused`; if the check is `unreachable`, the writer may save the key anyway.
   */
  async function checkKey(
    id: ProviderId,
    key: string,
    url?: string,
  ): Promise<{ ok: true } | { ok: false; why: 'refused' | 'unreachable' }> {
    try {
      await verifyKey({
        provider: id,
        baseURL: url || baseURL(id),
        apiKey: key.trim() || undefined,
        ...(backend.fetch ? { fetch: backend.fetch } : {}),
      })
      return { ok: true }
    } catch (e) {
      const status = Number(/: (\d{3})$/.exec((e as Error).message)?.[1])
      return { ok: false, why: status === 401 || status === 403 ? 'refused' : 'unreachable' }
    }
  }

  /**
   * The models a key provider offers to the rest of the app: the writer's own choice once they
   * changed it, else the catalogue's picks among what the provider lists plus models added by ID.
   */
  function enabledModels(id: ProviderId): string[] {
    const config = providers.value[id]
    return (
      config?.models ?? [
        ...new Set([
          ...recommendedModels(id, found.value[id] ?? []),
          ...(config?.manualModels ?? []),
        ]),
      ]
    )
  }
  function listedModels(id: ProviderId): ListedModel[] {
    const discovered = found.value[id] ?? []
    const manual = providers.value[id]?.manualModels
    if (!manual?.length) return discovered
    const ids = new Set(discovered.map((m) => m.id))
    return [...discovered, ...manual.filter((m) => !ids.has(m)).map((m) => ({ id: m, name: m }))]
  }
  function addModelById(id: ProviderId, input: string) {
    const modelId = input.trim()
    if (!modelId) return
    const config = providers.value[id]
    if (!config?.manualModels?.includes(modelId)) {
      providers.value = {
        ...providers.value,
        [id]: { ...config, manualModels: [...(config?.manualModels ?? []), modelId] },
      }
    }
    if (!enabledModels(id).includes(modelId)) setModelOn(id, modelId, true)
    else checkUnknown([id], modelId)
  }
  function removeManualModel(id: ProviderId, modelId: string) {
    const config = providers.value[id]
    if (!config?.manualModels?.includes(modelId)) return
    const manualModels = config.manualModels.filter((m) => m !== modelId)
    const { manualModels: _previous, ...rest } = config
    void _previous
    providers.value = {
      ...providers.value,
      [id]: {
        ...rest,
        ...(manualModels.length ? { manualModels } : {}),
        ...(config.models ? { models: config.models.filter((m) => m !== modelId) } : {}),
      },
    }
    if (!enabledModels(id).includes(modelId))
      return moveMainOff({ route: PROVIDERS[id].route, provider: id, modelId })
  }
  function setModelOn(id: ProviderId, modelId: string, on: boolean) {
    const now = enabledModels(id).filter((m) => m !== modelId)
    if (on) now.push(modelId)
    // Kept in the provider's listed order, so the list does not jump as models are switched.
    const order = listedModels(id).map((m) => m.id)
    now.sort((a, b) => order.indexOf(a) - order.indexOf(b))
    providers.value = { ...providers.value, [id]: { ...providers.value[id], models: now } }
    if (on) checkUnknown([id], modelId)
  }
  /** Whether a local model is offered in the model menus: every one is until switched off. */
  function localShown(id: ProviderId, modelId: string): boolean {
    return !providers.value[id]?.hidden?.includes(modelId)
  }
  function setLocalShown(id: ProviderId, modelId: string, on: boolean) {
    const now = (providers.value[id]?.hidden ?? []).filter((m) => m !== modelId)
    if (!on) now.push(modelId)
    const { hidden: _drop, ...rest } = providers.value[id] ?? {}
    void _drop
    providers.value = { ...providers.value, [id]: now.length ? { ...rest, hidden: now } : rest }
  }
  function resetModels(id: ProviderId) {
    const { models: _drop, ...rest } = providers.value[id] ?? {}
    void _drop
    providers.value = { ...providers.value, [id]: rest }
  }

  // ---------------------------------------------------------------- Shiro Cloud

  /**
   * A paid Cloud plan, online: review links, Send to Kindle and billing. Not every plan includes
   * hosted AI (`paidAi`).
   */
  const cloud = backend.cloud ?? null

  /**
   * The setups follow the writer's account (pick 11B): what the account holds replaces this
   * device's, and a change here goes up a moment later. An account that has none yet takes this
   * device's once the writer changes one, so signing in never wipes a device's setups.
   */
  let applyingSetups = false
  let pushingSetups = 0
  let setupsTimer: ReturnType<typeof setTimeout> | undefined
  const forAccount = (): AccountAiSetups => ({
    setups: JSON.parse(JSON.stringify(setups.value)) as AccountAiSetups['setups'],
    known: [...SETUP_KINDS],
    ...(lastSetup.value ? { last: lastSetup.value } : {}),
  })
  if (cloud) {
    watch(
      () => cloud.state.account?.aiSetups,
      (theirs) => {
        if (pushingSetups || !theirs?.setups.length) return
        applyingSetups = true
        setups.value = loadSetups(theirs.setups, theirs.known)
        if (theirs.last) lastSetup.value = theirs.last
        void Promise.resolve().then(() => (applyingSetups = false))
      },
      { immediate: true },
    )
    watch(
      [setups, lastSetup],
      () => {
        if (applyingSetups || !cloud.signedIn) return
        clearTimeout(setupsTimer)
        setupsTimer = setTimeout(() => {
          pushingSetups++
          void cloud
            .updateAccount({ aiSetups: forAccount() })
            .catch(() => {})
            .finally(() => pushingSetups--)
        }, 800)
      },
      { deep: true },
    )
  }
  const hasCloud = computed(() => {
    const a = cloud?.state.account
    return !!a && a.plan !== 'free' && !cloud?.state.offlineMode && !cloud?.state.locked
  })
  /**
   * The open book is end-to-end encrypted and the writer has not allowed Shiro's hosted AI in it
   * (docs/sync/e2e.md): no request leaves the device readable for Shiro's models. Keys and
   * models on this computer work as ever.
   */
  const sealedOff = computed(() => useEncryptionStore().hostedOff)
  /**
   * What goes with each hosted call made from an encrypted book: Shiro Cloud keeps no sample.
   * `sealed`: whether the book the call started in was one, taken once at its start and carried
   * with it (`CallOrigin`); without it, the book open now.
   */
  const sealedHeaders = (sealed?: boolean): Record<string, string> =>
    (sealed ?? useEncryptionStore().inSealedBook) ? { 'x-shiro-e2e': 'yes' } : {}
  /**
   * The account's hosted AI is the free monthly allowance (`FREE_ALLOWANCE`): its plan has none of
   * its own and Shiro Cloud gives it the allowance. An older server says nothing, which is no.
   * True with the keychain locked too.
   */
  const freeOnly = computed(() => {
    const a = cloud?.state.account
    return !!a && !cloud?.state.offlineMode && a.freeAi === true && !hasHostedAi(a.plan)
  })
  /**
   * Hosted AI the writer has, while the keychain holding the session is locked: its models stay
   * listed, and using one asks to open the keychain first.
   */
  const lockedHosted = computed(() => {
    const a = cloud?.state.account
    return (
      !!a &&
      !!cloud?.state.locked &&
      !cloud.state.offlineMode &&
      !sealedOff.value &&
      (hasHostedAi(a.plan) || freeOnly.value)
    )
  })
  /** A plan with hosted AI: every model, Max, images and shorts, credits past the allowance. */
  const paidAi = computed(
    () => hasCloud.value && hasHostedAi(cloud?.state.account?.plan) && !sealedOff.value,
  )
  /**
   * Shiro's models are the account's to use and only this encrypted book keeps them off: model
   * menus say so, with the switch.
   */
  const offInThisBook = computed(() => {
    const a = cloud?.state.account
    return (
      sealedOff.value &&
      !!a &&
      !cloud?.state.offlineMode &&
      (hasHostedAi(a.plan) || a.freeAi === true)
    )
  })
  /**
   * The free allowance, online: text on Shiro's models (`FREE_CLOUD_MODELS`), Max included. No
   * images or shorts, no credits past it.
   */
  const freeAi = computed(() => freeOnly.value && !cloud?.state.locked && !sealedOff.value)
  /** Shiro's models can write: on a plan that includes them or on the free allowance; no key. */
  const hostedAi = computed(() => paidAi.value || freeAi.value)
  /** Why the last Cloud call stopped, until the writer answers. */
  const stop = ref<AiStop | null>(null)
  /**
   * The `plan` stop is the app's own: what was asked for (Max, the most capable model, images)
   * comes with a plan, whatever is left of the free allowance. The card says so.
   */
  const stopNeedsPlan = ref(false)
  /**
   * The stop came from a picture, a short or a clip: paid from this month's credits while they
   * cover it, else from extra credits, so the card says what is left does not cover this one.
   */
  const stopMedia = ref(false)
  /**
   * Which "no" the stop is, as Shiro Cloud said it (`AiStopReason`): the free allowance's `plan`
   * covers a month used, too little left, today's budget spent for everyone, and no allowance at
   * all. Null from an older server, and the card then goes by the billing count.
   */
  const stopReason = ref<AiStopReason | null>(null)
  watch(stop, (s) => {
    if (!s) {
      stopNeedsPlan.value = stopMedia.value = false
      stopReason.value = null
    }
  })
  /**
   * Something only a plan with hosted AI runs was asked for without one (a Shiro Cloud model
   * chosen before a switch to Core, Max or images on the free allowance): the stop card says so
   * and offers a plan, instead of nothing happening.
   */
  function noHostedAi() {
    // A writer whose plan has Shiro's models, in an encrypted book that keeps them off, lacks no
    // plan: the model menus say so with the switch, and no card offers one.
    if (offInThisBook.value) return null
    if ((hasCloud.value || freeAi.value) && !paidAi.value) {
      stopNeedsPlan.value = true
      stop.value = 'plan'
    }
    return null
  }
  /** The writer agreed to use credits past the allowance, for this session. */
  const creditsOk = ref(false)
  /**
   * Whether this app spends the extra credits a writer bought. The iPhone and iPad app does not:
   * it sells none, so there Shiro runs on the month's credits only, and the balance waits on the
   * account for the other apps. Shiro Cloud holds to it too (apps/server ai.ts `mayUseCredits`).
   */
  const spendsExtra = !backend.appStore
  /** The extra credits this app can use, as the last billing read knows them. */
  const extraCredits = computed(() => (spendsExtra ? (billing.value?.credits ?? 0) : 0))

  /**
   * What the writer asked for when Shiro Cloud stopped it (pick 1A): the question in the chat, an
   * action on the text. It waits, marked "Waiting for credits", and runs by itself once the way
   * on is taken: a payment, credits allowed, a confirmed address.
   */
  const waiting = ref<WaitingFor | null>(null)
  function waitFor(w: WaitingFor) {
    waiting.value = markRaw(w)
  }
  /** The way on was taken: what waited runs now. */
  function resume() {
    const w = waiting.value
    waiting.value = null
    folded.value = null
    stop.value = null
    w?.resume()
  }
  /** What waited runs now on Shiro's lighter model, which what is left may cover. */
  function resumeLighter() {
    const w = waiting.value
    waiting.value = null
    folded.value = null
    stop.value = null
    w?.lighter?.run()
  }
  /** The card folded away with Not now: a small pill in its corner opens it again. */
  const folded = ref<AiStop | null>(null)
  function notNow() {
    if (stop.value && waiting.value) folded.value = stop.value
    stop.value = null
  }
  function unfold() {
    if (folded.value) stop.value = folded.value
    folded.value = null
  }
  watch(waiting, (w) => {
    if (!w) folded.value = null
  })
  /**
   * The place in the chat for the credit card: the reply that waits sets it while it is on screen
   * (ShiroTurn). The card stands there, under the question, rather than in the window's corner.
   */
  const creditSlot = shallowRef<HTMLElement | null>(null)
  const billing = ref<Billing | null>(null)
  /**
   * What Shiro Cloud runs now (docs/ai/setups.md): on the day a new model ships, the server says so
   * and untouched setups move to it without an app update. Read once the writer is signed in and
   * Shiro may be reached (at start, when they sign in, or when Offline mode ends or the network
   * comes back), then every six hours. Signed out, the app asks no Shiro host
   * anything (privacy.spec.ts): the lineup kept from the last time, or the one shipped, stands.
   */
  async function loadLineup() {
    if (!cloud?.signedIn || !cloud.reachable) return
    let next: unknown
    try {
      next = await cloud.api.aiLineup()
    } catch {
      return
    }
    if (!next || !applyCloudLineup(next)) return
    lineup = next
    lineupVersion.value++
  }
  if (cloud) {
    watch(
      () => cloud.signedIn && cloud.reachable,
      (on) => void (on && loadLineup()),
      { immediate: true },
    )
    setInterval(() => void loadLineup(), 6 * 3600_000)
  }

  async function loadBilling() {
    if (!(hasCloud.value || freeAi.value) || !cloud) return (billing.value = null)
    billing.value = await cloud.api.billing().catch(() => billing.value)
    // The account this device holds says it may have the free allowance; Shiro Cloud decides at
    // the first call, and billing with no allowance means it gave none. The account is read
    // again, so Shiro's models stop being offered and nothing speaks of credits that "come back".
    if (freeOnly.value && billing.value && !billing.value.allowance) await rereadAccount()
    return billing.value
  }
  /** The account as Shiro Cloud has it now, at most once a minute. */
  let reread = 0
  async function rereadAccount() {
    if (!cloud || Date.now() - reread < 60_000) return
    reread = Date.now()
    try {
      await cloud.refreshAccount()
    } catch {
      // Offline: the account this device holds stands until it can be read.
    }
  }
  /**
   * Shows the card for a stop Shiro Cloud sent. On the free allowance the card tells "used" from
   * "not enough left for this" by the count, so it waits for the count to be read again.
   */
  function showStop(kind: AiStop, media = false, reason: AiStopReason | null = null) {
    const read = loadBilling()
    const show = () => {
      stopNeedsPlan.value = false
      folded.value = null
      stop.value = kind
      stopMedia.value = media
      stopReason.value = reason
    }
    // No allowance for this account, or an address to confirm: the account this device holds
    // is out of date, and is read again so Shiro's models stop being offered.
    if (reason === 'none' || reason === 'unconfirmed') void rereadAccount()
    if (freeAi.value) void read.then(show)
    else show()
  }
  function useCredits() {
    creditsOk.value = true
    resume()
  }

  const isStop = isCloudStop

  /** Billing read again after Cloud calls, at most once every two minutes. */
  let counted = 0
  function countLater() {
    const now = Date.now()
    if (now - counted < 120_000) return
    counted = now
    setTimeout(() => void loadBilling().catch(() => {}), 1500)
  }

  /**
   * Notes a Cloud stop for the card that asks the writer, and rethrows. `more`: the chain goes on
   * to its next model instead (`chained`), which shows the card if none can run.
   */
  function watchStops(a: Adapter, more = false): Adapter {
    return {
      async *stream(req, signal) {
        try {
          yield* a.stream(req, signal)
          // The month's count read again now and then, for the words left (picks 4A, 5A).
          countLater()
        } catch (e) {
          if (isStop(e)) {
            if (more) void loadBilling()
            else showStop(e.kind, false, e.reason ?? null)
          }
          throw e
        }
      },
    }
  }

  /** A provider is ready when it needs no key (local, custom) or has one. */
  function connected(id: ProviderId): boolean {
    if (id === 'shiro') return hostedAi.value
    if (id === 'custom') return !!providers.value.custom?.baseURL
    if (!PROVIDERS[id].needsKey) return !!found.value[id]?.length
    return !!keyed.value[id]
  }

  function baseURL(id: ProviderId) {
    return providers.value[id]?.baseURL || PROVIDERS[id].baseURL
  }

  /**
   * A provider's address and key. `ask`: the writer acted, so a locked keychain may be explained
   * and opened; otherwise a locked key throws (SecretLockedError) and nothing asks.
   */
  async function connection(
    id: ProviderId,
    webSearch = false,
    task: CloudTask = 'chat',
    run?: string,
    ask = false,
    /** A key can take this call past the allowance: Shiro Cloud stops instead of spending credits. */
    spill = false,
    /** The call started in an encrypted book (`sealedHeaders`). */
    sealed?: boolean,
    /**
     * Work the writer did not ask for this time (titles, suggestions, reading): past the
     * allowance Shiro Cloud lets it wait, or spends the credits the writer agreed to, and never
     * asks.
     */
    background = false,
  ) {
    if (id === 'shiro' && cloud)
      return {
        provider: id,
        baseURL: `${cloud.api.base}/v1/ai`,
        apiKey: cloud.token ?? undefined,
        headers: {
          ...cloudHeaders(task, spendsExtra && creditsOk.value, run),
          ...(spill ? { 'x-shiro-spill': 'yes' } : {}),
          ...(background ? { 'x-shiro-background': 'yes' } : {}),
          ...sealedHeaders(sealed),
        },
        ...(backend.fetch ? { fetch: backend.fetch } : {}),
        webSearch,
      }
    return {
      provider: id,
      baseURL: baseURL(id),
      // A server on this computer has no key, so it has no reason to open the keychain.
      apiKey:
        PROVIDERS[id].route === 'local'
          ? undefined
          : ((await backend.secrets?.get(id, { ask }).catch((e) => {
              if (isSecretLocked(e)) throw e
              return null
            })) ?? undefined),
      ...(backend.fetch ? { fetch: backend.fetch } : {}),
      webSearch,
    }
  }

  // ---------------------------------------------------------------- models

  /** Models each provider offers, from its models endpoint; local servers are found this way. */
  const found = ref<Partial<Record<ProviderId, ListedModel[]>>>({})
  /** Providers whose list is what they are known to offer, because their key is locked. */
  const assumed = new Set<ProviderId>()
  /** Models downloaded in Settings, Local models: the bundled server starts one when it is used. */
  const installed = ref<string[]>([])
  /** Search models downloaded in Settings, Local models (docs/search). */
  const installedSearch = ref<string[]>([])
  const localFiles = ref<{ file: string; size: number }[]>([])
  let scan = 0
  let lastScan = 0
  async function refreshLocal() {
    if (!backend.local) return
    const id = ++scan
    const files = await backend.local.installed()
    if (id < lastScan) return
    lastScan = id
    localFiles.value = files
    const names = files.map((f) => f.file)
    const removed = installed.value.filter((f) => !names.includes(f))
    if (removed.length && found.value.llamacpp)
      found.value.llamacpp = found.value.llamacpp.filter((m) => !removed.includes(m.id))
    installed.value = names.filter((file) => catalogued(file)?.tier !== 'embeddings')
    installedSearch.value = names.filter((file) => catalogued(file)?.tier === 'embeddings')
  }
  const checking = ref(false)
  async function discover(ids?: ProviderId[]) {
    if (!ids) {
      await initialKeys
      ids = [...LOCAL, ...connectedKeys()]
    }
    checking.value = true
    await Promise.all(
      ids.map(async (id) => {
        if (id === 'llamacpp' && backend.local) await refreshLocal().catch(() => {})
        if (!PROVIDERS[id].listsModels || id === 'shiro') return
        // The browser build has no local models: localhost there is the writer's own server.
        try {
          const list = await listModels(await connection(id))
          // What it says about tools and context sets how Shiro drives the models it does not know.
          noteListed(id, list)
          found.value = { ...found.value, [id]: list }
          assumed.delete(id)
        } catch (e) {
          // A locked key is not a missing one: it keeps the models listed before, or else offers
          // what the provider is known to, so its models do not vanish from the menu.
          if (isSecretLocked(e)) {
            if (!found.value[id]?.length) {
              const known = knownModels(id)
              const on = (providers.value[id]?.models ?? []).filter(
                (m) => !known.some((k) => k.id === m),
              )
              assumed.add(id)
              found.value = {
                ...found.value,
                [id]: [...known, ...on.map((m) => ({ id: m, name: m }))],
              }
            }
            return
          }
          found.value = { ...found.value, [id]: [] }
        }
      }),
    )
    checking.value = false
    checkUnknown(ids)
  }

  // ---------------------------------------------------------------- models Shiro does not know

  /** The models being tested now, by `provider:model`. */
  const testing = ref<string[]>([])
  /** Tested this session after a test that could not run: once, until the app starts again. */
  const retried = new Set<string>()
  let queue = Promise.resolve()

  /**
   * Tests a model Shiro does not know (`checkModel`): two short calls that carry nothing of the
   * writer's books, on the writer's own key or server. A choice the writer made meanwhile stays.
   */
  async function testModel(id: ProviderId, modelId: string, ask = false) {
    const key = `${id}:${modelId}`
    if (disabled.value || testing.value.includes(key)) return checks.value[key] ?? null
    testing.value = [...testing.value, key]
    try {
      // Through the AI history and the inspector, as every call on the writer's key is.
      const ref: ModelRef = { route: PROVIDERS[id].route, provider: id, modelId }
      const origin = useAiHistoryStore().origin()
      const h = await open(CHECK_USE, ref, undefined, newId(), !ask, false, origin)
      if (!h) return null
      const found = await checkModel(h.adapter, modelId)
      const now = checks.value[key]
      // A writer's choice stays; a test that could not run keeps what an earlier one found.
      if (now?.by === 'writer') {
        if (!found.error)
          checks.value = {
            ...checks.value,
            [key]: { ...now, tools: found.tools, schema: found.schema },
          }
        return checks.value[key]!
      }
      if (found.error && now && !now.error) return now
      checks.value = { ...checks.value, [key]: found }
      return found
    } catch (e) {
      // A locked key is not an answer: the test waits for the keychain.
      if (!isSecretLocked(e)) throw e
      return null
    } finally {
      testing.value = testing.value.filter((k) => k !== key)
    }
  }

  /**
   * Tests, one at a time, the models the writer chose that Shiro does not know and has not tested
   * (or could not, once per session): the one just turned on (`only`), or else those added by ID
   * and those on beyond the provider's defaults. A provider whose listed models are all on by
   * default (a custom server) is never tested model by model: each test of a local server loads
   * the model.
   */
  function checkUnknown(ids: ProviderId[], only?: string) {
    if (disabled.value) return
    for (const id of ids) {
      if (PROVIDERS[id].route !== 'key' || id === 'shiro' || !connected(id)) continue
      const config = providers.value[id]
      const defaults = new Set(recommendedModels(id, found.value[id] ?? []))
      const chosen = only
        ? [only]
        : [
            ...(config?.manualModels ?? []),
            ...(config?.models ?? []).filter((m) => !defaults.has(m)),
          ]
      for (const modelId of new Set(chosen)) {
        const key = `${id}:${modelId}`
        const c = checks.value[key]
        if (isMeasured(id, modelId) || c?.by === 'writer' || (c && !c.error)) continue
        if (c?.error && retried.has(key)) continue
        retried.add(key)
        queue = queue.then(() => testModel(id, modelId).then(() => undefined)).catch(() => {})
      }
    }
  }

  /**
   * The writer's choice for a model: with Shiro's tools (`agent`), answering only (`guided`), or
   * null to let Shiro decide again, which tests it once more when the catalogue does not know it.
   */
  function setModelMode(id: ProviderId, modelId: string, harness: Harness | null) {
    const key = `${id}:${modelId}`
    const { [key]: was, ...rest } = checks.value
    if (harness === null) {
      const test = was && (was.tools !== undefined || was.error)
      checks.value = test
        ? { ...rest, [key]: { ...was!, by: 'test', harness: was!.tools ? 'agent' : 'guided' } }
        : rest
      if (!isMeasured(id, modelId) && !test) void testModel(id, modelId).catch(() => {})
      return
    }
    checks.value = {
      ...rest,
      [key]: { ...(was ?? {}), at: new Date().toISOString(), by: 'writer', harness },
    }
  }
  function connectedKeys(): ProviderId[] {
    return (Object.keys(PROVIDERS) as ProviderId[]).filter(
      (id) => PROVIDERS[id].group === 'writing' && PROVIDERS[id].route === 'key' && connected(id),
    )
  }

  /** Every model the writer can pick right now, local first. */
  const choices = computed(() => {
    const out: { ref: ModelRef; name: string; provider: string; local: boolean }[] = []
    void lineupVersion.value
    if (hostedAi.value || lockedHosted.value)
      for (const m of CLOUD_MODELS) {
        // The free allowance runs the models Shiro Cloud says it runs (every text model today).
        if (freeOnly.value && !isFreeCloudModel(m.id)) continue
        out.push({
          ref: { route: 'cloud', provider: 'shiro', modelId: m.id },
          name: m.name,
          provider: PROVIDERS.shiro.name,
          local: false,
        })
      }
    for (const id of [...LOCAL, ...connectedKeys()]) {
      const listed = [...listedModels(id)]
      // Downloaded models are there before the server runs them.
      if (id === 'llamacpp')
        for (const file of installed.value)
          if (!listed.some((m) => m.id === file)) listed.push({ id: file, name: file })
      // Key providers offer only the models switched on in Hosted models, local ones all
      // but those switched off in Local models.
      const on = PROVIDERS[id].route === 'key' ? new Set(enabledModels(id)) : null
      for (const m of listed) {
        if (on && !on.has(m.id)) continue
        if (!on && !localShown(id, m.id)) continue
        if ((id === 'ollama' || id === 'lmstudio') && looksLikeEmbedding(m.id)) continue
        out.push({
          ref: { route: PROVIDERS[id].route, provider: id, modelId: m.id },
          name: displayName(id, m.name || m.id),
          provider: PROVIDERS[id].name,
          local: PROVIDERS[id].route === 'local',
        })
      }
    }
    return out
  })

  /**
   * The models the model menu offers under a setup, in order (`CLOUD_SETUPS`, from the server's
   * lineup): Shiro's own Balanced and Best only. A Local setup and the writer's own setups list
   * every model they may run.
   */
  function menuLineup(s: Setup | null | undefined): string[] | null {
    void lineupVersion.value
    if (!s || !isShiroSetup(s) || s.kind === 'local') return null
    return CLOUD_SETUPS[s.kind]
  }

  // Only the bundled server accepts Shiro's cache and thinking options. An external
  // llama.cpp server on the same port still uses ordinary Chat Completions.
  function bundledEndpoint(r: ModelRef, url = baseURL(r.provider)) {
    return r.provider === 'llamacpp' && !!backend.local && url === PROVIDERS.llamacpp.baseURL
  }
  let machine: ReturnType<NonNullable<typeof backend.hardware>> | undefined
  let inventory: Promise<void> | undefined
  async function ensureInventory() {
    if (!lastScan) {
      inventory ??= refreshLocal().finally(() => {
        inventory = undefined
      })
      await inventory
    }
  }
  async function managedProfile(file: string, profile: Profile) {
    await ensureInventory()
    const model = localFiles.value.find((f) => f.file === file)
    if (!model || !installed.value.includes(file)) return null
    machine ??= backend.hardware?.()
    const hw = await machine?.catch(() => {
      machine = undefined
    })
    return { ...profile, context: localWindow(profile, model.size, hw || null) }
  }

  const runningLocal = ref<string | null>(null)
  const runningContext = ref(0)
  const loadingLocal = ref<string | null>(null)
  type Load = { file: string; context: number; generation: number }
  let generation = 0
  const chatServer = localServer<Load | null>(
    async (load) => {
      const local = backend.local!
      if (!load) {
        await local.stop()
        runningLocal.value = null
        runningContext.value = 0
        return
      }
      const { file, context } = load
      if (runningLocal.value !== file || context > runningContext.value) loadingLocal.value = file
      try {
        const capacity = await local.start(file, context)
        runningLocal.value = file
        runningContext.value = capacity ?? context
      } catch (e) {
        runningLocal.value = null
        runningContext.value = 0
        throw new AiError(String(e instanceof Error ? e.message : e), 'model')
      } finally {
        loadingLocal.value = null
      }
    },
    (active, next) =>
      active === next ||
      !!(
        active &&
        next &&
        active.file === next.file &&
        active.generation === next.generation &&
        active.context >= next.context
      ),
  )

  /** Retry a dead process once, before any text or tool event has escaped. A new
   * generation waits for every reader of the dead one to release its reservation. */
  function serveFirst(a: Adapter, file: string, ceiling: number, fast: boolean): Adapter {
    return {
      async *stream(req, signal) {
        let context = requestWindow(req, ceiling, fast)
        for (let attempt = 0; ; attempt++) {
          const load = { file, context, generation }
          const release = await chatServer.acquire(load, signal)
          let emitted = false
          try {
            for await (const event of a.stream(req, signal)) {
              emitted = true
              yield event
            }
            return
          } catch (e) {
            if (signal?.aborted || !(e instanceof AiError)) throw e
            // Estimation can miss unusual tokenizers. Give the exact same prompt one
            // chance at the model's full budget when llama.cpp rejects its length.
            if (
              !attempt &&
              !emitted &&
              e.kind === 'other' &&
              runningContext.value < ceiling &&
              /exceeds? (?:the )?(?:available |maximum )?context|context_length_exceeded|prompt is too long/i.test(
                e.message,
              )
            ) {
              context = ceiling
              continue
            }
            if (e.kind !== 'network') throw e
            const dead = await backend.local!.running().then(
              (f) => f === null,
              () => false,
            )
            if (!dead) throw e
            if (generation === load.generation) generation++
            runningLocal.value = null
            runningContext.value = 0
            if (attempt || emitted || signal?.aborted) throw e
          } finally {
            release()
          }
        }
      },
    }
  }
  const searchServer = localServer((file) => backend.local!.startSearch(file))
  /** Settings uses the same queue as writing. The first longer request grows the window. */
  async function loadLocal(file: string | null) {
    if (!backend.local) return
    const release = await chatServer.acquire(
      file === null ? null : { file, context: 8192, generation },
    )
    release()
  }

  async function benchmarkLocal(file: string, signal: AbortSignal) {
    if (!backend.local || !installed.value.includes(file))
      throw new AiError('Model unavailable', 'model')
    const adapter = adapterFor({
      provider: 'llamacpp',
      baseURL: PROVIDERS.llamacpp.baseURL,
      bundled: 'fast',
      fetch: backend.fetch,
    })
    const release = await chatServer.acquire({ file, context: 4096, generation }, signal)
    try {
      return await measureLocal(adapter, file, signal)
    } finally {
      release()
    }
  }
  async function refreshRunning() {
    if (!backend.local) return
    const before = runningLocal.value
    const current = await backend.local.running()
    if (!chatServer.busy.value && runningLocal.value === before && current !== before) {
      runningLocal.value = current
      runningContext.value = 0
    }
  }

  /** Project settings for the open project. */
  const project = ref<ProjectAi>({})
  let projectFs: VaultFs | null = null
  async function openProject(fs: VaultFs | null) {
    projectFs = fs
    project.value = {}
    if (!fs) return
    try {
      const all = JSON.parse(await fs.read(SETTINGS)) as { ai?: ProjectAi }
      // Books chose models per task before chains: that is gone, the rest is kept.
      const p = { ...(all.ai ?? {}) } as ProjectAi & { models?: unknown }
      delete p.models
      project.value = p
    } catch {
      project.value = {}
    }
    await stampNew()
    // "Used by N books" counts the books seen on each setup.
    const id = workspace.currentId
    const setup = activeSetup.value
    if (id && setup && bookSetups.value[id] !== setup.id)
      bookSetups.value = { ...bookSetups.value, [id]: setup.id }
  }
  /** Books just made in the new book page, with the setup chosen there, until they are first opened. */
  const pending: Record<string, string> = {}
  async function stampNew() {
    const id = workspace.currentId
    const setup = id ? pending[id] : undefined
    if (!id || !setup || !projectFs) return
    delete pending[id]
    const s = setups.value.find((x) => x.id === setup)
    if (s) await setProject({ setup: s.id, kind: s.kind })
  }
  async function setProject(patch: ProjectAi) {
    project.value = { ...project.value, ...patch }
    if (!projectFs) return
    let all: Record<string, unknown>
    try {
      all = JSON.parse(await projectFs.read(SETTINGS)) as Record<string, unknown>
    } catch {
      all = {}
    }
    await projectFs.write(SETTINGS, `${JSON.stringify({ ...all, ai: project.value }, null, 2)}\n`)
  }

  const workspace = useWorkspaceStore()
  watch(
    () => workspace.currentId,
    () => void openProject(workspace.vault?.fs ?? null),
    { immediate: true },
  )

  /** AI is off on this device: the writer's switch, or no consent yet in a store's phone app. */
  const offHere = computed({
    get: () => off.value || unallowed.value,
    set: (v: boolean) => void (off.value = v),
  })
  /** AI is off app-wide or for this project: no AI code path runs. */
  const disabled = computed(() => offHere.value || !!project.value.off)
  /**
   * Nothing but the chat may run: AI is off, or on in the chat only. Every AI place outside the
   * Ask Shiro panel (buttons, slash and selection rewrites, With AI, background reading, Shiro's
   * comments, the opening) is hidden on this, the chat on `disabled` alone.
   */
  const toolsOff = computed(() => disabled.value || chatOnly.value)
  /** What the writer chose for the account, whether or not this device may run it yet. */
  const chosenReach = computed<AiReach>(() => (off.value ? 'off' : chatOnly.value ? 'chat' : 'all'))
  /** How far AI reaches, as the first run and Settings ask it: from nowhere to everywhere. */
  const reach = computed<AiReach>({
    get: () => (offHere.value ? 'off' : chosenReach.value),
    set: (r) => {
      off.value = r === 'off'
      chatOnly.value = r === 'chat'
    },
  })

  // ---------------------------------------------------------------- setups

  /** The kind the open book promises. */
  const bookKind = computed<SetupKind | null>(() => project.value.kind ?? null)
  /** The writer's sources now, for the setup a first book starts on. */
  const sources = computed(() => ({
    hosted: hostedAi.value,
    keys: connectedKeys().length > 0,
    local: choices.value.some((c) => c.ref.route === 'local'),
  }))
  /**
   * The setup a new book starts on (pick 8A): the last one chosen, unless it can't run here (Local
   * on the web), else the one the writer's sources suggest.
   */
  const newBookSetup = computed<Setup | null>(() => {
    const last = lastSetup.value ? setups.value.find((s) => s.id === lastSetup.value) : null
    if (last && (last.kind !== 'local' || backend.local)) return last
    const kind = firstKind(sources.value)
    return findSetup(setups.value, null, kind === 'local' && !backend.local ? 'balanced' : kind)
  })
  /**
   * The setup the open book runs on: its own, else the writer's setup of the same kind (another
   * device, a co-author), else Balanced. With no book open, the one a new book would start on.
   */
  const activeSetup = computed<Setup | null>(() => {
    if (!workspace.currentId) return newBookSetup.value
    const p = project.value
    if (!p.setup && !bookKind.value) return findSetup(setups.value, lastSetup.value ?? 'balanced')
    return findSetup(setups.value, p.setup, bookKind.value)
  })
  /** What the open book is locked to: only models on this computer when its kind is Local. */
  const activeKind = computed<SetupKind>(
    () => bookKind.value ?? activeSetup.value?.kind ?? 'balanced',
  )
  /** The routing's settings: the open book's setup with the parts every setup shares. */
  const models = computed<ModelSettings>(() =>
    activeSetup.value
      ? setupSettings(activeSetup.value, shared.value)
      : { chains: {}, ...shared.value },
  )
  function setupOf(id?: string | null): Setup | null {
    return id ? (setups.value.find((s) => s.id === id) ?? null) : activeSetup.value
  }
  /** Replaces one setup with a changed copy. */
  function putSetup(next: Setup) {
    setups.value = setups.value.map((s) => (s.id === next.id ? next : s))
  }
  /** Which books run on a setup, as last seen on this device. */
  function booksOn(id: string): number {
    return Object.values(bookSetups.value).filter((s) => s === id).length
  }
  /** Puts the open book on a setup; the next new book starts on it too (pick 8A). */
  async function useSetup(id: string) {
    const s = setups.value.find((x) => x.id === id)
    if (!s) return
    lastSetup.value = id
    const projectId = workspace.currentId
    if (projectId) bookSetups.value = { ...bookSetups.value, [projectId]: id }
    await setProject({ setup: id, kind: s.kind })
  }
  /**
   * A book made in the new book page on a setup (pick 8A: the next one starts on it too). Its own
   * settings say so once it is open. A series' next book takes the setup of the book it follows,
   * and is not a choice of the writer's: it leaves the next new book's setup as it was.
   */
  async function notedNewBook(projectId: string, id: string, chosen = true) {
    if (!setups.value.some((s) => s.id === id)) return
    if (chosen) lastSetup.value = id
    bookSetups.value = { ...bookSetups.value, [projectId]: id }
    pending[projectId] = id
    await stampNew()
  }
  /** A new setup of the writer's, copied from one (Duplicate, New setup). Returns its id. */
  function addSetup(from: string, name: string): string {
    const src = setupOf(from) ?? setups.value[0]!
    const id = newSetupId(setups.value.map((s) => s.id))
    setups.value = [
      ...setups.value,
      { ...(JSON.parse(JSON.stringify(src)) as Setup), id, name: name.trim() },
    ]
    return id
  }
  function renameSetup(id: string, name: string) {
    const s = setupOf(id)
    if (!s) return
    const { name: _old, ...rest } = s
    void _old
    putSetup(name.trim() ? { ...rest, name: name.trim() } : rest)
  }
  /** A setup's icon, or its kind's again when `icon` is null. */
  function setSetupIcon(id: string, icon: SetupIcon | null) {
    const s = setupOf(id)
    if (!s) return
    const { icon: _old, ...rest } = s
    void _old
    putSetup(icon && icon !== SETUP_KIND_ICON[s.kind] ? { ...rest, icon } : rest)
  }
  /**
   * Deletes a setup; the books on it move to `to` (pick: ask which, Balanced by default). The last
   * setup stays.
   */
  async function removeSetup(id: string, to: string) {
    if (setups.value.length < 2 || id === to) return
    const target = setups.value.find((s) => s.id === to)
    if (!target) return
    setups.value = setups.value.filter((s) => s.id !== id)
    bookSetups.value = Object.fromEntries(
      Object.entries(bookSetups.value).map(([p, s]) => [p, s === id ? to : s]),
    )
    if (lastSetup.value === id) lastSetup.value = to
    if (project.value.setup === id) await setProject({ setup: to, kind: target.kind })
  }
  /** Shiro's own setups back, each in its place beside the writer's own (rule 1 of the study). */
  function restoreShiroSetups() {
    const next = [...setups.value]
    for (const kind of SETUP_KINDS)
      if (!next.some((s) => s.id === kind)) insertShiro(next, { id: kind, kind, chains: {} })
    setups.value = next
  }
  /**
   * The model Shiro would lead a setup's writing with if it were left alone: what a new catalogue
   * pick or a new download changes (SetupNotices).
   */
  function builtLead(id: string): ModelRef | null {
    const s = setupOf(id)
    if (!s) return null
    return builtChain(CATEGORY_USE.write, null, { ...s, chains: {}, leads: {} })[0] ?? null
  }
  /** Back to how Shiro builds it: no edited chain, no lead. */
  function resetSetup(id?: string) {
    const s = setupOf(id)
    if (!s) return
    const { leads: _l, ...rest } = s
    void _l
    putSetup({ ...rest, chains: {} })
  }

  /** A model the action can use at all: a picture must be seen. */
  function fits(u: UseOf, r: ModelRef): boolean {
    if (useOf(u).sees) return readsFiles(profileOf(r.provider, r.modelId)).includes('image')
    return true
  }
  /** What an action may run on: a book on a Local setup, a picture that must be seen. */
  function canRun(u: UseOf, r: ModelRef): boolean {
    return setupAllows(activeKind.value, r) && fits(u, r)
  }

  /**
   * A model whose source is there now: Shiro with hosted AI (on the free allowance, a model of
   * its list), a key, a server on this computer.
   */
  function ready(r: ModelRef): boolean {
    if (r.provider === 'shiro')
      return (hostedAi.value || lockedHosted.value) && !needsPlan(r, undefined)
    if (bundledEndpoint(r) && installed.value.includes(r.modelId)) return true
    return connected(r.provider)
  }

  /**
   * On the free allowance Shiro Cloud runs only the models of its list, and Max only when
   * `FREE_RUNS_MAX` (docs/ai/payers.md): the app does not send the rest, it moves on or says a
   * plan has them.
   */
  function needsPlan(r: ModelRef, task: CloudTask | undefined): boolean {
    return (
      r.provider === 'shiro' &&
      freeOnly.value &&
      ((task === 'max' && !FREE_RUNS_MAX) || !isFreeCloudModel(r.modelId))
    )
  }

  /**
   * The fallbacks Shiro builds for an action from the sources (pick 5A): the same model by another
   * payer, then the closest one on this computer. Small jobs start with the payer the writer leads
   * Write with, so a writer on their own key never spends Shiro credits on them.
   */
  function builtChain(u: ModelUse, lead?: ModelRef | null, setup?: Setup | null): ModelRef[] {
    const s = setup ?? activeSetup.value
    const kind = setup ? setup.kind : activeKind.value
    const c = u.category
    const writeLead = s?.chains.write?.[0] ?? s?.leads?.write ?? null
    const payer = lead?.route ?? (c === 'behind' ? writeLead?.route : null)
    void lineupVersion.value
    return buildChain(
      useUnder(kind, u),
      choices.value.map((x) => x.ref),
      { lead, payer, can: (r) => setupAllows(kind, r) && fits(u, r) },
    )
  }

  /** Whether a category runs on a chain Shiro built, shown as "Built from your sources". */
  function isBuilt(c: Category, setupId?: string): boolean {
    return !setupOf(setupId)?.chains[c]
  }

  /**
   * The models an action tries in turn, at most four (Settings › Models): this run's pick, the
   * action's own model, then its category's chain. An action set apart keeps the category's
   * fallbacks (pick 8A). A strong action passes over small models on this computer first.
   */
  function chainFor(use: UseOf, override?: ModelRef | null): ModelRef[] {
    const u = useOf(use)
    const saved = savedChain(u, models.value)
    const c = u.category
    const lead = override ?? saved[0] ?? null
    const rest = models.value.chains[c] ? saved : [...saved, ...builtChain(u, lead)]
    let chain = dedupeChain([override, ...rest]).filter((r) => canRun(u, r))
    if (u.strong && !override) {
      const big = chain.filter((r) => !isSmallModel(r))
      if (big.length) chain = [...big, ...chain.filter((r) => isSmallModel(r))]
    }
    if (chain.length) return chain
    const built = builtChain(u)
    if (built.length || c !== 'behind') return built
    // Small jobs with nothing of their own to run on take the writer's first model.
    const first = models.value.chains.write?.[0] ?? models.value.leads?.write
    return first && canRun(u, first) ? [first] : []
  }

  /** The chain a category shows in Settings, for a setup: its saved models, or the one Shiro builds. */
  function categoryChain(c: Category, setupId?: string): ModelRef[] {
    const s = setupOf(setupId)
    if (s?.chains[c]) return s.chains[c]!
    const lead = s?.leads?.[c] ?? null
    return dedupeChain([lead, ...builtChain(CATEGORY_USE[c], lead, s)])
  }

  /**
   * The model an action runs on now: the first in its chain whose source is there, else the first.
   * The new chat's opening takes Claude Haiku 5.5 when nothing was picked for it (docs/new-chat):
   * that is Shiro's own pick for it, first in the chain it builds.
   */
  function refFor(use: UseOf, override?: ModelRef | null): ModelRef | null {
    const chain = chainFor(use, override)
    return chain.find(ready) ?? chain[0] ?? null
  }

  /**
   * Offline, and this action would run on a model that is not on this device: it waits (the
   * chat) or says "Needs a connection" in place (every other AI button). A local model runs
   * offline as ever.
   */
  function needsConnection(use: UseOf = 'chat', override?: ModelRef | null) {
    if (useOfflineStore().online) return false
    const r = refFor(use, override)
    return !r || r.route !== 'local'
  }

  /**
   * The allowance is used this month, as far as the last billing read knows. A read from before
   * the allowance renewed says nothing: Shiro is asked again, and its answer is the new count.
   */
  function allowanceIsUsed(now = Date.now()) {
    const b = billing.value
    if (!b || b.allowance <= 0 || b.used < b.allowance) return false
    return !b.renewsAt || now < Date.parse(b.renewsAt)
  }

  /** The writer agreed, this session, to Shiro's credits past the allowance. */
  const pastOk = () => spendsExtra && paidAi.value && creditsOk.value

  /** Whether the new chat's opening may run: Off, or on a local model unless switched on. */
  const openingOn = computed(() => {
    if (opening.value !== undefined) return opening.value
    const r = refFor('opening')
    return !!r && r.route !== 'local'
  })

  /** What a run was for in the AI history: its conversation or scene, or the open project. */
  function aboutOf(run: string, book = workspace.current?.title): string | undefined {
    return useInspectorStore().get(run)?.about || book || undefined
  }

  /**
   * Why a run moved to the next model in its chain, by run: the quiet line under a reply and in
   * the AI history ("Ran on Claude Sonnet 5.5 · Shiro. Your Anthropic key hit its limit.").
   */
  const fellBack = ref<Record<string, Fallback>>({})
  function noteFallback(run: string, from: ModelRef, to: ModelRef, why: FallbackWhy) {
    fellBack.value = { ...fellBack.value, [run]: { from, to, why } }
  }

  /**
   * What to call for an action, or null when no model is set or none of its chain can run. The
   * chain moves on to the next model on anything that stops a reply before it starts, never
   * mid-reply (pick 3A). `cloudTask` tells Shiro Cloud what the call is for when it is not the
   * action's own: Max turns meter as `max`. Every request is copied to the context inspector under
   * `run`, or under a run of its own. Search has its own model and protocol: `embedder()`.
   */
  async function handle(
    use: UseOf,
    override?: ModelRef | null,
    cloudTask?: CloudTask,
    run?: string,
    /** `quiet`: the writer did not ask for this model, so a locked keychain just means no. */
    opts?: { quiet?: boolean },
  ): Promise<ModelHandle | null> {
    if (disabled.value) return null
    const u = useOf(use)
    const steps = chainFor(u, override)
    // The book this call is made from, as it starts: it stays the call's, for the header Shiro
    // Cloud reads and the AI history alike, if the writer leaves the book while the reply streams
    // or the chain moves on to its next model.
    const book = useAiHistoryStore().origin()
    return openFrom(u, steps, 0, cloudTask, run ?? newId(), !!opts?.quiet, null, book)
  }

  /**
   * The chat and the edits it writes: on a chain Shiro built, once a model is asked, a failure is
   * the writer's to see (and retry, or pick another model), never handed to a fallback the writer
   * did not choose. A chain the writer set in Settings › Models keeps its fallbacks. Either way the
   * chain decides which model runs before anything is sent: a source not there, Shiro past the
   * allowance.
   */
  const CHAT_KEYS: ReadonlySet<string> = new Set([BUILT_IN.chat.key, BUILT_IN['chat-edits'].key])
  /**
   * Asked for without a press: a "no" from Shiro Cloud is said where the call's result shows, never
   * with the corner's credit card (the new chat's opening; With AI's cover ideas, said on the cover
   * step as its pictures are).
   */
  const UNPRESSED: ReadonlySet<string> = new Set([
    BUILT_IN.opening.key,
    BUILT_IN['cover-ideas'].key,
  ])

  /** Opens the first model of `steps` from `i` on that can run, chained to the ones after it. */
  async function openFrom(
    u: ModelUse,
    steps: ModelRef[],
    i: number,
    cloudTask: CloudTask | undefined,
    runId: string,
    quiet: boolean,
    from: { ref: ModelRef; why: FallbackWhy } | null,
    book: CallOrigin,
  ): Promise<ModelHandle | null> {
    for (let j = i; j < steps.length; j++) {
      const r = steps[j]!
      const more = j < steps.length - 1
      // What the free allowance does not run goes to the next model, or to the card that says a
      // plan has it. Work the writer did not ask for just does not run.
      if (needsPlan(r, cloudTask)) {
        if (more) {
          from ??= { ref: r, why: 'plan' }
          continue
        }
        return quiet || u.quiet || cloudTask === 'background' ? null : noHostedAi()
      }
      // A source that is not there, or Shiro past the allowance, hands over to the next model
      // before anything is sent (docs/ai/payers.md).
      if (more && bundledEndpoint(r)) {
        try {
          await ensureInventory()
        } catch {
          from ??= { ref: r, why: 'unready' }
          continue
        }
      }
      if (more && !ready(r)) {
        from ??= { ref: r, why: 'unready' }
        continue
      }
      // Unless the writer already said yes, this session, to Shiro's credits past the
      // allowance: their answer comes before the next model of the chain.
      if (more && r.provider === 'shiro' && allowanceIsUsed() && !pastOk()) {
        from ??= { ref: r, why: 'credits' }
        continue
      }
      const alone = CHAT_KEYS.has(u.key) && isBuilt(u.category)
      const h = await open(u, r, cloudTask, runId, quiet, more && !alone, book)
      if (!h) {
        if (!more || alone) return null
        from ??= { ref: r, why: locked.value ? 'locked' : 'unready' }
        continue
      }
      if (from) {
        noteFallback(runId, from.ref, r, from.why)
        if (from.why === 'locked') locked.value = false
      }
      if (more && !alone && u.key !== BUILT_IN.opening.key) {
        const next = (why: FallbackWhy) =>
          openFrom(u, steps, j + 1, cloudTask, runId, quiet, { ref: r, why }, book)
        h.adapter = markRaw(chained(h.adapter, next, !UNPRESSED.has(u.key)))
      }
      return h
    }
    return null
  }

  /** One model of a chain, ready to call. `more`: a later model takes over if this one stops. */
  async function open(
    u: ModelUse,
    r: ModelRef,
    cloudTask: CloudTask | undefined,
    runId: string,
    quiet: boolean,
    more: boolean,
    /** The book the call started in (`handle`). */
    book: CallOrigin,
  ): Promise<ModelHandle | null> {
    // Suggestions, titles and background reading are not the writer's action: they never ask to
    // open the keychain, and skip when it is locked.
    const ask = !quiet && !u.quiet && cloudTask !== 'background'
    if (ask) locked.value = false
    if (r.provider === 'shiro' && !(await cloudOpen(ask))) return null
    if (r.route !== 'local' && !connected(r.provider))
      return r.provider === 'shiro' && !more ? noHostedAi() : null
    let c: Connection
    try {
      c = await connection(
        r.provider,
        // Claude's own web search on the writer's key, billed per search: for what the writer
        // asks (a chat turn, an analysis), never for the quiet jobs around it.
        ask && (u.kind === 'chat' || u.kind === 'analyze'),
        // Shiro Cloud meters suggestions, titles and reading as the background jobs they are.
        cloudTask ?? meterOf(u),
        runId,
        ask,
        // Past the allowance, Shiro stops instead of spending credits when the chain goes on,
        // unless the writer chose its credits already.
        more && !pastOk(),
        !!book.sealed,
        !ask,
      )
    } catch (e) {
      if (!isSecretLocked(e)) throw e
      if (ask) locked.value = true
      return null
    }
    // Local means local: never let a "local" model reach the network.
    if (r.route === 'local' && !isLocalUrl(c.baseURL)) return null
    const base = profileOf(r.provider, r.modelId)
    const local = bundledEndpoint(r, c.baseURL) ? await managedProfile(r.modelId, base) : null
    const profile = local ?? base
    const fast = u.size === 'fast'
    if (local) c.bundled = fast ? 'fast' : 'standard'
    // Each call is sent the effort its model takes, or none: `low` is asked for by every small
    // job, and a model that knows no effort answers 400.
    const adapter = withFitEffort(adapterFor({ ...c, model: r.modelId }), profile)
    const h: ModelHandle = {
      adapter:
        // The new chat's opening is asked for unprompted: a "no" from Shiro Cloud leaves the basic
        // state, never the card that asks to use credits (docs/new-chat, section 6.5). The same
        // for the other calls made without a press (UNPRESSED).
        r.provider === 'shiro' && !UNPRESSED.has(u.key)
          ? watchStops(adapter, more)
          : local
            ? serveFirst(adapter, r.modelId, profile.context, fast)
            : adapter,
      id: r.modelId,
      name: displayName(r.provider, r.modelId),
      profile,
      route: r.route === 'local' ? 'local' : r.provider === 'shiro' ? 'cloud' : 'key',
    }
    const price = priceOf(h)
    const upstream = r.provider === 'shiro' ? cloudUpstream(r.modelId) : undefined
    const inspector = useInspectorStore()
    const history = useAiHistoryStore()
    h.adapter = markRaw(
      recordRequests(
        h.adapter,
        {
          run: runId,
          model: { id: h.id, name: h.name },
          to: {
            provider: r.provider,
            name:
              (r.provider === 'custom' && providers.value.custom?.label) ||
              PROVIDERS[r.provider].name,
            route: h.route ?? 'key',
            host: hostOf(c.baseURL),
            ...(upstream ? { upstream } : {}),
          },
          // Shiro Cloud may run another model than the one asked for (its lighter model, an
          // older server's default) and says which: the call is priced as what ran.
          price: (u, ran) =>
            !price.unit
              ? null
              : r.provider === 'shiro' && ran !== h.id
                ? {
                    unit: 'credits',
                    value: creditsFor(
                      ran,
                      u.inputTokens,
                      u.outputTokens,
                      u.cachedTokens,
                      u.cacheWriteTokens,
                      u.cacheWriteLongTokens,
                    ),
                  }
                : { unit: price.unit, value: price.of(u) },
          nameOf: (id) => displayName('shiro', id),
          upstreamOf: (id) => (r.provider === 'shiro' ? cloudUpstream(id) : undefined),
        },
        (req) => {
          inspector.record(req, runKind(u))
          // What it was for: the run's conversation or scene, otherwise the project.
          const about = req.state === 'sending' ? undefined : aboutOf(req.run, book.title)
          const fell = fellBack.value[req.run]
          history.chat(
            req,
            cloudTask ?? meterOf(u),
            about,
            fell && sameRef(fell.to, r) ? fell : undefined,
            book,
          )
        },
      ),
    )
    return h
  }

  /**
   * Moves a call to the next model of its chain when it stops before writing anything: a key
   * refused or out of funds, Shiro's credits used, a rate limit, no network, a model not there.
   * A reply that fails halfway stops, and the writer can retry. Each call keeps its own line in
   * the AI history, under its payer.
   */
  function chained(
    a: Adapter,
    next: (why: FallbackWhy) => Promise<ModelHandle | null>,
    /** A stop no later model takes raises the credit card (not for a call made without a press). */
    card = true,
  ): Adapter {
    // Once Shiro Cloud said no past the allowance, the rest of the run stays on the next model:
    // a tool loop of thirty steps asks Shiro once, not thirty times with a refused line each.
    let over: ModelHandle | null = null
    return {
      async *stream(req, signal) {
        if (over) {
          yield* over.adapter.stream({ ...req, model: over.id }, signal)
          return
        }
        let wrote = false
        try {
          for await (const part of a.stream(req, signal)) {
            // What ran and the prompt's count come before the reply: neither is the reply.
            if (part.type !== 'usage' && part.type !== 'served') wrote = true
            yield part
          }
        } catch (e) {
          if (wrote || signal?.aborted || (e instanceof Error && e.name === 'AbortError')) throw e
          const n = await next(whyOf(e))
          if (!n) {
            if (isStop(e) && card) showStop(e.kind, false, e.reason ?? null)
            throw e
          }
          if (isStop(e)) over = n
          // The request was built for the model that stopped: the next one is asked by its own
          // id, never the first one's (Luna's on an Anthropic key, Sonnet's for Opus).
          yield* n.adapter.stream({ ...req, model: n.id }, signal)
        }
      },
    }
  }

  /** Why a model stopped before it started, in the words of the line under the reply. */
  function whyOf(e: unknown): FallbackWhy {
    if (e instanceof AiError) {
      if (isStop(e)) return 'credits'
      if (e.kind === 'auth') return 'key'
      if (e.kind === 'network') return 'offline'
      if (e.kind === 'model') return 'missing'
      if (e.kind === 'rate') return 'rate'
    }
    const kind = explainError(e instanceof Error ? e.message : String(e)).kind
    if (kind === 'key') return 'key'
    if (kind === 'credit') return 'credits'
    if (kind === 'rate') return 'rate'
    if (kind === 'busy') return 'busy'
    if (kind === 'model') return 'missing'
    if (kind === 'network') return 'offline'
    return 'other'
  }

  /**
   * Shiro Cloud with the session token locked: a writer's action explains and opens the keychain,
   * anything else skips. Nothing reaches Shiro's servers while it stays locked.
   */
  async function cloudOpen(ask: boolean): Promise<boolean> {
    if (!cloud?.state.locked) return true
    if (!ask) return false
    if (await cloud.reconnect()) return true
    locked.value = true
    return false
  }

  // ---------------------------------------------------------------- search

  /**
   * Search models the writer can use now, in the order Automatic tries them (docs/search,
   * section 3.1): Shiro's own, the writer's local servers, Shiro Cloud, then each key.
   */
  const searchChoices = computed(() => {
    const out: { ref: ModelRef; name: string; provider: string; space: string }[] = []
    const add = (r: ModelRef, name: string) =>
      out.push({
        ref: r,
        name,
        provider:
          (r.provider === 'custom' && providers.value.custom?.label) || PROVIDERS[r.provider].name,
        space: spaceOf(r.provider, r.modelId).id,
      })
    for (const file of installedSearch.value)
      add({ route: 'local', provider: 'llamacpp', modelId: file }, catalogued(file)?.name ?? file)
    for (const id of ['ollama', 'lmstudio'] as const)
      for (const m of found.value[id] ?? [])
        if (looksLikeEmbedding(m.id)) add({ route: 'local', provider: id, modelId: m.id }, m.id)
    for (const m of HOSTED_EMBEDDINGS)
      if (connected(m.provider))
        add(
          { route: m.provider === 'shiro' ? 'cloud' : 'key', provider: m.provider, modelId: m.id },
          spaceOf(m.provider, m.id).name,
        )
    if (connected('custom'))
      for (const m of found.value.custom ?? [])
        if (looksLikeEmbedding(m.id)) add({ route: 'key', provider: 'custom', modelId: m.id }, m.id)
    return out
  })

  /** The search model: the one chosen for the project or in Settings, else the first ready. */
  function searchRef(): ModelRef | null {
    // A book on a Local setup is read on this computer only: search by meaning too, whatever
    // search model the other books use.
    const allowed = searchChoices.value.filter((c) => setupAllows(activeKind.value, c.ref))
    const chosen = models.value.search ?? null
    if (chosen && setupAllows(activeKind.value, chosen))
      return allowed.some((c) => refKey(c.ref) === refKey(chosen)) ? chosen : null
    return allowed[0]?.ref ?? null
  }

  /**
   * What reads the book for search, or null when there is no search model or AI is off. Shiro's
   * own search model starts its server first; a local model never reaches the network.
   * `background` marks reading the writer did not ask for this time, which Cloud pauses past
   * the allowance instead of asking.
   */
  async function embedder(background = false): Promise<Embedder | null> {
    if (disabled.value) return null
    const r = searchRef()
    if (!r) return null
    const space = spaceOf(r.provider, r.modelId)
    if (r.provider === 'llamacpp') {
      const local = backend.local
      const e = makeEmbedder(
        {
          provider: 'llamacpp',
          baseURL: LOCAL_SEARCH_URL,
          ...(backend.fetch ? { fetch: backend.fetch } : {}),
        },
        r.modelId,
        space,
      )
      return {
        ...e,
        async embed(texts, as, signal) {
          if (!local) return e.embed(texts, as, signal)
          const release = await searchServer.acquire(r.modelId, signal)
          try {
            return await e.embed(texts, as, signal)
          } finally {
            release()
          }
        },
      }
    }
    if (r.provider === 'shiro' && !(await cloudOpen(!background))) return null
    let c: Connection
    try {
      c = await connection(
        r.provider,
        false,
        'embeddings',
        undefined,
        !background,
        false,
        undefined,
        background,
      )
    } catch (e) {
      if (isSecretLocked(e)) return null
      throw e
    }
    if (r.route === 'local' && !isLocalUrl(c.baseURL)) return null
    const e = makeEmbedder(c, r.modelId, space)
    // On the writer's own key, each search call has its line in the AI history, with its tokens
    // and list price: Shiro Cloud writes its own, a model on this computer costs nothing.
    if (r.route === 'key') {
      const history = useAiHistoryStore()
      const from = history.origin()
      const price = embeddingPrice(r.provider, r.modelId)
      return {
        ...e,
        async embed(texts, as, signal) {
          const started = Date.now()
          const tokens = embedTokens(texts)
          const line = { provider: r.provider, model: r.modelId, started, tokens, from }
          try {
            const out = await e.embed(texts, as, signal)
            history.search({
              ...line,
              status: 'ok',
              ...(price ? { usd: (tokens * price) / 1e6 } : {}),
            })
            return out
          } catch (err) {
            history.search({ ...line, status: signal?.aborted ? 'stopped' : 'failed' })
            throw err
          }
        },
      }
    }
    if (r.provider !== 'shiro' || background) return e
    return {
      ...e,
      async embed(texts, as, signal) {
        try {
          return await e.embed(texts, as, signal)
        } catch (err) {
          noteStop(err, false)
          throw err
        }
      },
    }
  }

  // ---------------------------------------------------------------- images

  /**
   * What runs the builder's images and shorts (docs/world/create.md): Shiro Cloud on credits, or
   * the writer's own Replicate key. Null when AI is off, the route is not connected, or the
   * keychain stays locked. No price is shown: pressing Create is the writer's ask.
   *
   * `pressed` false is a picture nobody pressed for (With AI's covers): it is asked without the
   * writer's agreement to use extra credits, so Shiro Cloud stops it once the month's are used.
   */
  async function mediaRunner(
    route: 'shiro' | 'replicate' | 'fal' | 'siray',
    pressed = true,
  ): Promise<MediaRunner | null> {
    if (disabled.value) return null
    // The book the writer asks from, as they ask: the runs carry it (`CallOrigin`).
    const history = useAiHistoryStore()
    const from = history.origin()
    if (route === 'shiro') {
      if (!(await cloudOpen(true))) return null
      // Images and shorts come with a plan; the free allowance makes FLUX.2 klein pictures only,
      // the one pick the media store offers it, and Shiro Cloud refuses any other.
      if (!hostedAi.value || !cloud?.token) return noHostedAi()
      return history.mediaRuns(
        cloudMedia({
          baseURL: `${cloud.api.base}/v1/ai`,
          apiKey: cloud.token,
          headers: { ...cloudHeaders('max', pressed), ...sealedHeaders(!!from.sealed) },
          ...(backend.fetch ? { fetch: backend.fetch } : {}),
        }),
        true,
        from,
      )
    }
    if (!keyed.value[route]) return null
    const c = await keyConnection(route)
    if (!c) return null
    const conn = {
      baseURL: c.baseURL,
      apiKey: c.apiKey,
      ...(backend.fetch ? { fetch: backend.fetch } : {}),
    }
    return history.mediaRuns(
      route === 'fal'
        ? falMedia(conn)
        : route === 'siray'
          ? sirayMedia(conn)
          : replicateMedia(conn),
      false,
      from,
    )
  }

  /** Reads a model with the writer's key, to add it (Settings › Keys › Replicate, fal, Siray). */
  async function readMediaModel(
    provider: 'replicate' | 'fal' | 'siray',
    text: string,
  ): Promise<MediaModel | null> {
    if (!keyed.value[provider]) return null
    const c = await keyConnection(provider)
    if (!c) return null
    const conn = { apiKey: c.apiKey, ...(backend.fetch ? { fetch: backend.fetch } : {}) }
    if (provider === 'fal') return readFalModel({ ...conn, baseURL: FAL_API }, text)
    // Siray's specs are public pages, read without the key.
    if (provider === 'siray')
      return readSirayModel(
        { baseURL: SIRAY_SPECS, ...(backend.fetch ? { fetch: backend.fetch } : {}) },
        text,
      )
    return readReplicateModel({ ...conn, baseURL: c.baseURL }, text)
  }

  /** A key provider's connection for a writer's action; null when the keychain stays locked. */
  async function keyConnection(provider: ProviderId) {
    locked.value = false
    try {
      return await connection(provider, false, 'chat', undefined, true)
    } catch (e) {
      if (!isSecretLocked(e)) throw e
      locked.value = true
      return null
    }
  }

  /** Notes a Cloud stop from an image, short or clip, for the card that asks the writer. */
  function noteStop(e: unknown, media = true) {
    if (isStop(e)) {
      showStop(e.kind, media, e.reason ?? null)
      return true
    }
    return false
  }

  /**
   * A model's name as the menus show it: the catalogue's, else what the provider lists for a key
   * ("Gemini 4 Neon", never "gemini-4-neon"), else the bare id.
   */
  function nameOf(r: ModelRef | null): string {
    if (!r) return ''
    const known = displayName(r.provider, r.modelId)
    if (known !== r.modelId.replace(/^[a-z-]+\//, '').replace(/\.gguf$/i, '')) return known
    const listed = listedModels(r.provider).find((m) => m.id === r.modelId)?.name
    return listed ? displayName(r.provider, listed) : known
  }

  /**
   * A category's chain in a setup (the open book's by default) as the writer edits it, up to four;
   * null goes back to the built one. A Local setup keeps models on this computer only.
   */
  function setChain(c: Category, refs: ModelRef[] | null, setupId?: string) {
    const s = setupOf(setupId)
    if (!s) return
    const chains = { ...s.chains }
    const leads = { ...s.leads }
    delete leads[c]
    const kept = refs?.filter((r) => setupAllows(s.kind, r))
    if (kept?.length) chains[c] = dedupeChain(kept).slice(0, MAX_CHAIN)
    else delete chains[c]
    putSetup({ ...s, chains, leads })
  }
  /**
   * A category's first model in a setup (the chat's pick, Hosted and Local models): an edited
   * chain keeps its fallbacks behind it, a built one is built again around it.
   */
  function setLead(c: Category, r: ModelRef | null, setupId?: string) {
    const s = setupOf(setupId)
    if (!s || (r && !setupAllows(s.kind, r))) return
    const saved = s.chains[c]
    if (saved) {
      setChain(c, r ? [r, ...saved.filter((x) => !sameRef(x, r))] : saved.slice(1), s.id)
      return
    }
    const leads = { ...s.leads }
    if (r) leads[c] = r
    else delete leads[c]
    putSetup({ ...s, leads })
  }
  /** Shiro writes with: the first model of Write and Ask, in a setup. */
  function setMain(r: ModelRef | null, setupId?: string) {
    setLead('write', r, setupId)
    setLead('ask', r, setupId)
  }
  /**
   * The chat's pick becomes the book's setup's (2026-11-16): the first model of When you
   * write and When you ask. Returns what to undo it with.
   */
  function chatPick(r: ModelRef): (() => void) | null {
    const s = activeSetup.value
    if (!s || !setupAllows(s.kind, r) || !canRun('chat', r)) return null
    const was = JSON.parse(JSON.stringify(s)) as Setup
    setMain(r, s.id)
    return () => putSetup(was)
  }
  /** The model the writer leads Write with, as chosen or as built. */
  const main = computed(() => categoryChain('write')[0] ?? null)
  /**
   * After a model is switched off: each setup's chains drop it (pick 8A: its rows move to the next
   * model), and a lead on it moves to the first model still offered. Returns that model's name for
   * the page to say so, or null when nothing moved.
   */
  function moveMainOff(r: ModelRef): string | null {
    let moved: string | null = null
    for (const s of setups.value)
      for (const c of CATEGORIES) {
        const saved = setupOf(s.id)?.chains[c]
        if (saved?.some((x) => sameRef(x, r))) {
          const rest = saved.filter((x) => !sameRef(x, r))
          setChain(c, rest.length ? rest : null, s.id)
          moved ??= rest[0] ? nameOf(rest[0]) : null
        }
        if (sameRef(setupOf(s.id)?.leads?.[c], r)) {
          setLead(c, null, s.id)
          moved ??= nameOf(categoryChain(c, s.id)[0] ?? null) || null
        }
      }
    return moved
  }
  /** The search model, or back to Automatic (null). Shared by every setup. */
  function setSearch(r: ModelRef | null) {
    const next = { ...shared.value }
    if (r) next.search = r
    else delete next.search
    shared.value = next
  }
  /** Sets an action apart on a model of its own, or back with its category. Shared by every setup. */
  function pinAction(key: string, r: ModelRef | null) {
    const actions = { ...shared.value.actions }
    if (r) actions[key] = r
    else delete actions[key]
    shared.value = { ...shared.value, actions }
  }

  return {
    checks,
    testing,
    testModel,
    setModelMode,
    off: offHere,
    chatOnly,
    reach,
    chosenReach,
    asksConsent,
    setConsent,
    reconsider,
    disabled,
    toolsOff,
    hasCloud,
    hostedAi,
    offInThisBook,
    paidAi,
    freeAi,
    lockedHosted,
    keyStatus,
    locked,
    lockedFor,
    stop,
    stopNeedsPlan,
    stopMedia,
    stopReason,
    creditsOk,
    spendsExtra,
    extraCredits,
    billing,
    loadBilling,
    useCredits,
    waiting,
    waitFor,
    resumeLighter,
    resume,
    folded,
    notNow,
    unfold,
    creditSlot,
    mediaRunner,
    readMediaModel,
    noteStop,
    models,
    providers,
    guards,
    defaultMode,
    suggestions,
    opening,
    openingOn,
    keyed,
    found,
    installed,
    installedSearch,
    ...localDownloads(backend.local, refreshLocal),
    localFiles,
    refreshLocal,
    refreshRunning,
    runningLocal,
    runningContext,
    benchmarkLocal,
    loadingLocal,
    localBusy: chatServer.busy,
    searchBusy: searchServer.busy,
    loadLocal,
    checking,
    choices,
    menuLineup,
    searchChoices,
    searchRef,
    embedder,
    project,
    loadKeys,
    setKey,
    removeKey,
    checkKey,
    enabledModels,
    listedModels,
    addModelById,
    removeManualModel,
    setModelOn,
    resetModels,
    localShown,
    setLocalShown,
    connected,
    connectedKeys,
    baseURL,
    discover,
    openProject,
    setProject,
    refFor,
    needsConnection,
    chainFor,
    categoryChain,
    isBuilt,
    ready,
    canRun,
    fellBack,
    handle,
    nameOf,
    main,
    setChain,
    setLead,
    setMain,
    chatPick,
    moveMainOff,
    setups,
    activeSetup,
    activeKind,
    newBookSetup,
    lastSetup,
    sources,
    setupOf,
    booksOn,
    useSetup,
    notedNewBook,
    addSetup,
    renameSetup,
    setSetupIcon,
    removeSetup,
    restoreShiroSetups,
    resetSetup,
    isShiroSetup,
    builtLead,
    seenPicks,
    lineupVersion,
    setSearch,
    pinAction,
  }
})
