import {
  AI_CALL_DAYS,
  AI_CALLS_MAX_REPORT,
  newId,
  type AiCall,
  type AiCallDay,
  type AiCallReport,
} from '@shiro/core'
import {
  explainError,
  isCloudStop,
  mediaCredits,
  mediaUsd,
  sectionsOf,
  type Fallback,
  type MediaAsk,
  type MediaModel,
  type MediaRunner,
  type SentRequest,
} from '@shiro/ai'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useBackend } from '../backend/types'
import type { LocalDictation } from '../dictation'
import { useWorkspaceStore } from './workspace'

/** One call this device made, with its prompt and result while the text budget holds them. */
export interface LocalCall {
  call: AiCall
  /** Kept on this device only (Settings › Requests), never sent. */
  prompt?: string
  result?: string
  /**
   * What the call was for, as the writer knows it: the conversation, the scene, or the project.
   * Kept on this device only, like the text.
   */
  about?: string
  /** The model before this one in its chain stopped, and why (Settings › AI, pick 4A). */
  fellBack?: Fallback
  /** Why a call failed or was stopped, in the provider's own words. Kept on this device only. */
  why?: string
  /** Reported to Shiro Cloud, so the writer's other devices list it. */
  reported?: boolean
  /**
   * The account signed in when a call was made on a key: it is reported to that account only. A
   * call made signed out has none and is never reported, whoever signs in next on this device.
   */
  account?: string
  /**
   * Made in an end-to-end encrypted book: its text is never shared as a sample, whatever the
   * account's "Help improve Shiro" says, and it is forgotten when the device locks (Lock now,
   * sign-out). Decided when the call started, from the book open then (`CallOrigin`).
   */
  sealed?: boolean
  /** The book open when the call started. Older calls do not say. */
  project?: string
}

/**
 * The book a call was made from, taken when it starts and carried with it: a reply that streams
 * on after the writer left an encrypted book is still that book's call.
 */
export interface CallOrigin {
  project?: string
  /** The book's title, for a call that says nothing else of what it was for. */
  title?: string
  sealed?: boolean
}

const FILE = 'ai-history.json'
const KEY = 'shiro.aiHistory'
/** Calls kept on the device; the oldest drop off. */
const KEEP = 2000
/** Characters of prompts and results kept: older calls keep their line without the text. */
const TEXT_BUDGET = { file: 20_000_000, storage: 1_000_000 }

/** A request as plain text: each system layer, message and tool part under its own heading. */
export function promptText(req: SentRequest['request']): string {
  return sectionsOf(req)
    .map((s) => `## ${s.part}${s.label ? ` · ${s.label}` : ''}\n${s.text}`)
    .join('\n\n')
}

/**
 * The AI history (Settings › Requests): every AI request the writer made, on Shiro Cloud, their
 * own keys or a model of this computer, with what it cost. The prompt and result of each call stay
 * on the device that made it; signed in to Shiro Cloud, the device reports what ran and what it
 * cost, so every device lists the same calls. The text goes along only while the writer chose to
 * help improve Shiro.
 */
export const useAiHistoryStore = defineStore('aiHistory', () => {
  const backend = useBackend()
  const appData = backend.appData
  const calls = shallowRef<LocalCall[]>([])
  let loaded: Promise<void> | null = null

  /** The book open now, for a call starting now. */
  function origin(): CallOrigin {
    const book = useWorkspaceStore().current
    if (!book) return {}
    return {
      project: book.id,
      ...(book.title ? { title: book.title } : {}),
      ...(book.e2e ? { sealed: true } : {}),
    }
  }

  function load() {
    loaded ??= (async () => {
      try {
        const text = appData
          ? await appData.read(FILE)
          : (globalThis.localStorage?.getItem(KEY) ?? null)
        calls.value = text ? (JSON.parse(text) as LocalCall[]) : []
      } catch {
        calls.value = []
      }
    })()
    return loaded
  }

  let saving: ReturnType<typeof setTimeout> | null = null
  function save() {
    if (saving) return
    saving = setTimeout(() => void write(), 1000)
  }
  /** Writes the history now (a save waiting is done here). */
  async function write() {
    if (saving) clearTimeout(saving)
    saving = null
    // The newest calls keep their text first; past the budget only the line stays.
    let budget = appData ? TEXT_BUDGET.file : TEXT_BUDGET.storage
    const kept = calls.value.slice(0, KEEP).map((c) => {
      const n = (c.prompt?.length ?? 0) + (c.result?.length ?? 0)
      if (n <= budget) {
        budget -= n
        return c
      }
      return lineOf(c)
    })
    calls.value = kept
    const text = JSON.stringify(kept)
    if (appData) await appData.write(FILE, text).catch(() => undefined)
    else
      try {
        globalThis.localStorage?.setItem(KEY, text)
      } catch {
        // Storage full or blocked: the history holds for this session.
      }
  }

  /**
   * `from`: the book open when the call started (`origin`), else the one open now. Whether the
   * call is an encrypted book's is decided there, never from a book opened since.
   */
  async function add(c: LocalCall, from: CallOrigin = origin()) {
    await load()
    // Images and clips: the project they were made in.
    if (!c.about && from.title) c = { ...c, about: from.title }
    if (from.project) c = { ...c, project: from.project }
    if (from.sealed) c = { ...c, sealed: true }
    // An encrypted book's call that ends once the device locked keeps no text: Lock now forgot
    // the others already.
    if (c.sealed && backend.cloud?.e2e?.state.unlocked === false) c = lineOf(c)
    const account = accountId()
    if (c.call.source === 'key' && account) c = { ...c, account }
    calls.value = [c, ...calls.value]
    save()
    // Only calls made on the writer's own key are told to Cloud. Cloud knows its own, and a call
    // to a model on this computer stays on this computer: local AI never touches the network.
    if (c.call.source === 'key') queueReport()
  }

  /** Where each request still streaming started, by its id. */
  const started = new Map<string, CallOrigin>()

  /**
   * A chat request ended (from the context inspector's copy): one line, with its text. `from`:
   * the book its call was opened in. The book open as the request starts counts too, and a call
   * is an encrypted book's when either was one.
   */
  function chat(
    r: SentRequest,
    task: string,
    about?: string,
    fellBack?: Fallback,
    from?: CallOrigin,
  ) {
    if (r.state === 'sending') {
      started.set(r.id, origin())
      return
    }
    const at = started.get(r.id)
    started.delete(r.id)
    const where: CallOrigin | undefined =
      from || at
        ? { ...at, ...from, ...(from?.sealed || at?.sealed ? { sealed: true } : {}) }
        : undefined
    const route = r.to.route
    const cost = r.cost
    void add(
      {
        call: {
          id: r.id,
          at: r.at,
          // Shiro Cloud records its own calls; this device keeps their text under the run.
          source: route,
          provider: route === 'cloud' ? (r.to.upstream ?? 'shiro') : r.to.provider,
          kind: 'chat',
          model: r.model.id,
          task,
          ...(r.paid ? { route: r.paid } : {}),
          ...(r.usage ? { input: r.usage.inputTokens, output: r.usage.outputTokens } : {}),
          ...(cost?.unit === 'usd' ? { usd: cost.value } : {}),
          ...(r.usage?.webSearches ? { searches: r.usage.webSearches } : {}),
          ...(cost?.unit === 'credits' ? { credits: cost.value } : {}),
          status: r.state === 'done' ? 'ok' : r.state,
          ...(r.ms !== undefined ? { ms: r.ms } : {}),
          ref: r.run,
        },
        prompt: promptText(r.request),
        result: r.reply ?? '',
        ...(about ? { about } : {}),
        ...(fellBack ? { fellBack } : {}),
        ...(r.error && r.state !== 'done'
          ? { why: explainError(r.error).detail.slice(0, 500) }
          : {}),
      },
      where,
    )
  }

  /** Images or a clip made on a key or on Cloud. */
  function media(
    o: Pick<AiCall, 'source' | 'provider' | 'kind' | 'model' | 'status'> & {
      started: number
      count?: number
      usd?: number
      credits?: number
      prompt: string
      result: string
      about?: string
      /** The book it was asked from, when it started. */
      from?: CallOrigin
    },
  ) {
    const id = newId()
    void add(
      {
        call: {
          id,
          at: new Date(o.started).toISOString(),
          source: o.source,
          provider: o.provider,
          kind: o.kind,
          model: o.model,
          ...(o.count ? { output: o.count } : {}),
          ...(o.usd !== undefined ? { usd: o.usd } : {}),
          ...(o.credits !== undefined ? { credits: o.credits } : {}),
          status: o.status,
          ms: Date.now() - o.started,
          ref: id,
        },
        prompt: o.prompt,
        result: o.result,
        ...(o.about ? { about: o.about } : {}),
      },
      o.from,
    )
  }

  /**
   * A search call on the writer's own key (docs/search): reading a book's passages, or a question.
   * One line with its tokens and list price, never the passages. Shiro Cloud records its own, and
   * a search model on this computer costs nothing and is not listed.
   */
  function search(o: {
    provider: string
    model: string
    started: number
    status: AiCall['status']
    tokens: number
    usd?: number
    from?: CallOrigin
  }) {
    const id = newId()
    void add(
      {
        call: {
          id,
          at: new Date(o.started).toISOString(),
          source: 'key',
          provider: o.provider,
          kind: 'embeddings',
          model: o.model,
          task: 'embeddings',
          ...(o.status === 'ok' ? { input: o.tokens } : {}),
          ...(o.status === 'ok' && o.usd !== undefined ? { usd: o.usd } : {}),
          status: o.status,
          ms: Date.now() - o.started,
        },
      },
      o.from,
    )
  }

  /**
   * A dictation this device's own recogniser made (Whisper, the phone's), live or from a recording
   * (a voice memo, a voice note): its line, with how long it listened and never a word of what
   * was said. It stays on this device, as local AI does.
   */
  function speech(d: LocalDictation) {
    void add({
      call: {
        id: newId(),
        at: new Date(d.started).toISOString(),
        source: 'local',
        provider: d.kind,
        kind: 'speech',
        model: d.model ?? d.kind,
        task: 'dictation',
        output: Math.round(d.seconds ?? d.ms / 1000),
        status: d.status,
        ms: d.ms,
      },
    })
  }

  // ------------------------------------------------------------ reports to Cloud

  /** The account signed in now, when its session can be used. */
  const accountId = () => (backend.cloud?.token ? backend.cloud.state.account?.id : undefined)

  let reporting: ReturnType<typeof setTimeout> | null = null
  function queueReport(wait = 5000) {
    if (reporting || !accountId()) return
    reporting = setTimeout(() => void report(), wait)
  }
  async function report() {
    if (reporting) clearTimeout(reporting)
    reporting = null
    const cloud = backend.cloud
    const account = accountId()
    if (!cloud || !account) return
    await load()
    // Only this account's own calls: one made signed out, or under another account on this
    // device, is not this writer's to list.
    const todo = calls.value.filter(
      (c) => !c.reported && c.call.source === 'key' && c.account === account,
    )
    if (!todo.length) return
    const batch = todo.slice(0, AI_CALLS_MAX_REPORT)
    try {
      // The text goes along only while the writer helps improve Shiro (Settings › Requests).
      const improve = !!cloud.state.account?.improve
      await cloud.api.reportAiCalls(
        batch.map(({ call: { source: _, ...c }, prompt, result, sealed }): AiCallReport => ({
          ...c,
          source: 'key',
          ...(improve && !sealed && (prompt || result)
            ? { sample: { prompt: prompt ?? '', result: result ?? '' } }
            : {}),
        })),
      )
      for (const c of batch) c.reported = true
      save()
      if (todo.length > batch.length) queueReport()
    } catch {
      // Offline: tried again at the next call, when the network is back or at the next start.
    }
  }
  // What a device could not report when it was made (offline, the app closed within the five
  // seconds) goes up when the app starts signed in, when the writer signs in, and when Shiro
  // Cloud can be reached again: not only at the next call on a key.
  if (backend.cloud)
    watch(
      () => !!accountId() && backend.cloud!.reachable !== false,
      (on) => on && queueReport(2000),
      { immediate: true },
    )

  // ------------------------------------------------------------ the page

  /**
   * A page of the history, newest first: the account's (every device, and Cloud) when signed in,
   * otherwise this device's own.
   */
  const remote = computed(() => !!backend.cloud?.token)
  const page = ref<AiCall[]>([])
  /** The account's calls read so far, before this device's local ones are listed among them. */
  let theirs: AiCall[] = []
  const next = ref<string | null>(null)
  const busy = ref(false)
  async function open(more = false) {
    if (!more) void summarize()
    busy.value = true
    try {
      await load()
      if (remote.value) {
        await report()
        const r = await backend.cloud!.api.aiCalls(more ? (next.value ?? undefined) : undefined)
        theirs = more ? [...theirs, ...r.calls] : r.calls
        next.value = r.next
        // Calls on a model of this computer never leave it (local AI touches no network), so the
        // account does not know them: this device lists its own among the account's, down to
        // where the page read so far ends.
        const floor = r.next && theirs.length ? Date.parse(theirs[theirs.length - 1]!.at) : 0
        const here = calls.value
          .filter((c) => c.call.source === 'local' && Date.parse(c.call.at) >= floor)
          .map((c) => c.call)
        page.value = [...theirs, ...here].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      } else {
        page.value = calls.value.map((c) => c.call)
        next.value = null
      }
    } finally {
      busy.value = false
    }
  }

  /**
   * This device's own record of a call on the page: by id (a reported call's id is `key:<id>`),
   * or for a Cloud call, the one this device kept for the same run and model.
   */
  function localOf(c: AiCall): LocalCall | undefined {
    const id = c.id.replace(/^key:/, '')
    const own = calls.value.find((l) => l.call.id === id)
    if (own) return own
    if (c.source !== 'cloud' || !c.ref) return undefined
    // The closest in time of the run's calls, on the same model when one is: a call from before
    // the app read what Shiro Cloud ran (an older server's lighter model, say) is kept under the
    // model asked for.
    const at = Date.parse(c.at)
    const far = (l: LocalCall) => Math.abs(Date.parse(l.call.at) - at)
    let best: LocalCall | undefined
    let same = false
    for (const l of calls.value) {
      if (l.call.ref !== c.ref || l.call.source !== 'cloud') continue
      const model = l.call.model === c.model
      if (!best || (model && !same) || (model === same && far(l) < far(best))) {
        best = l
        same = model
      }
    }
    return best
  }

  /**
   * The last 30 days, a line per day and place: from Shiro Cloud when signed in (every device),
   * otherwise from this device's calls.
   */
  const days = ref<AiCallDay[]>([])
  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  async function summarize() {
    await load()
    if (remote.value)
      try {
        const account = (await backend.cloud!.api.aiCallDays(zone())).days
        // With this device's own local calls, which the account never hears of.
        const here = daysOf(calls.value.filter((c) => c.call.source === 'local').map((c) => c.call))
        days.value = [...account.filter((d) => d.source !== 'local'), ...here].sort((a, b) =>
          a.day.localeCompare(b.day),
        )
        return
      } catch {
        // An older server, or offline: this device's own calls.
      }
    days.value = daysOf(calls.value.map((c) => c.call))
  }

  /** Forgets the prompts and results kept on this device; the lines stay. */
  async function clearText() {
    await load()
    calls.value = calls.value.map(lineOf)
    save()
  }

  /**
   * The device locked its encrypted books (Lock now, sign-out): the prompts, results and what
   * they were about of the calls made in them are forgotten here, at once. Their lines stay, with
   * what ran and what it cost, and no word of the book; the writer's other calls keep their text.
   * `books`: the encrypted books this device knows. A call is theirs when it is marked so, or
   * names one of them.
   */
  async function forgetSealed(books: readonly string[]) {
    await load()
    const ids = new Set(books)
    let changed = false
    calls.value = calls.value.map((c) => {
      if (!c.sealed && !(c.project && ids.has(c.project))) return c
      const line = { ...lineOf(c), sealed: true as const }
      if (!c.sealed || c.prompt || c.result || c.about || c.fellBack || c.why) changed = true
      return line
    })
    if (changed) await write()
  }

  /**
   * An image or a short from the builder goes to the history once it ends, with what it cost:
   * credits on Cloud, list dollars on the writer's own key when the model's price is known.
   */
  function mediaRuns(r: MediaRunner, cloud: boolean, from?: CallOrigin): MediaRunner {
    const started = new Map<string, { m: MediaModel; a: MediaAsk; at: number; from: CallOrigin }>()
    const line = (s: { m: MediaModel; a: MediaAsk; at: number; from: CallOrigin }) => ({
      source: cloud ? ('cloud' as const) : ('key' as const),
      provider: cloud ? 'replicate' : s.m.provider,
      kind: s.m.kind,
      model: s.m.id,
      started: s.at,
      prompt: s.a.prompt,
      from: s.from,
    })
    /** A run that ended without its result: stopped by the writer, or failed. Written once. */
    const ended = (job: string, status: 'stopped' | 'failed', why: string) => {
      const s = started.get(job)
      if (!s) return
      started.delete(job)
      media({
        ...line(s),
        status,
        // Shiro Cloud takes a run's credits when it starts and gives them back only if it
        // fails: a run the writer stops is still paid, and its line says so.
        ...(cloud && status === 'stopped' ? { credits: mediaCredits(s.m, s.a) } : {}),
        result: why,
      })
    }
    return {
      async start(m, a, signal) {
        const where = from ?? origin()
        const at = Date.now()
        let job: Awaited<ReturnType<MediaRunner['start']>>
        try {
          job = await r.start(m, a, signal)
        } catch (e) {
          // Shiro Cloud's "no" past the credits is a question to the writer, not a call. Any
          // other refusal (a key turned down or out of funds, a model not there) is a failed one.
          if (!isCloudStop(e))
            media({
              ...line({ m, a, at, from: where }),
              status: signal?.aborted ? 'stopped' : 'failed',
              result: e instanceof Error ? e.message : String(e),
            })
          throw e
        }
        started.set(job.job, { m, a, at, from: where })
        // Stopped between two checks, nothing asks about the run again: its line is written now.
        signal?.addEventListener('abort', () => ended(job.job, 'stopped', ''), { once: true })
        if (signal?.aborted) ended(job.job, 'stopped', '')
        return job
      },
      async check(job, signal) {
        const out = await r.check(job, signal).catch((e: unknown) => {
          // One check that could not be made says nothing of the run: the next one may. The
          // writer's stop is the exception.
          if (signal?.aborted) ended(job.job, 'stopped', '')
          throw e
        })
        const s = started.get(job.job)
        if (s && out.state !== 'running') {
          started.delete(job.job)
          const ok = out.state === 'done'
          const usd = mediaUsd(s.m, s.a)
          media({
            ...line(s),
            status: ok ? 'ok' : 'failed',
            ...(ok ? { count: out.urls.length } : {}),
            ...(ok && cloud ? { credits: mediaCredits(s.m, s.a) } : {}),
            ...(ok && !cloud && usd !== undefined ? { usd } : {}),
            result: out.state === 'done' ? out.urls.join('\n') : (out.message ?? ''),
          })
        }
        return out
      },
    }
  }

  return {
    calls,
    chat,
    media,
    search,
    speech,
    mediaRuns,
    open,
    page,
    next,
    busy,
    remote,
    clearText,
    forgetSealed,
    origin,
    load,
    localOf,
    days,
    summarize,
  }
})

/** A call's line without its text: what ran, what it cost, whether it was reported. */
function lineOf(c: LocalCall): LocalCall {
  return {
    call: c.call,
    ...(c.reported ? { reported: true } : {}),
    ...(c.account ? { account: c.account } : {}),
    ...(c.sealed ? { sealed: true } : {}),
    ...(c.project ? { project: c.project } : {}),
  }
}

/** The calendar day of a time on this device, YYYY-MM-DD. */
export function dayKey(at: string | number | Date) {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Calls summed per day and place over the last 30 days, today included. */
export function daysOf(list: AiCall[], now = Date.now()): AiCallDay[] {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (AI_CALL_DAYS - 1))
  const by = new Map<string, AiCallDay>()
  for (const c of list) {
    if (Date.parse(c.at) < start.getTime()) continue
    const day = dayKey(c.at)
    const k = `${day} ${c.source}`
    let d = by.get(k)
    if (!d)
      by.set(k, (d = { day, source: c.source, calls: 0, input: 0, output: 0, usd: 0, credits: 0 }))
    d.calls++
    d.input += c.input ?? 0
    d.output += c.output ?? 0
    d.usd += c.usd ?? 0
    // As Shiro Cloud counts a day: a failed call took no credits.
    if (c.status !== 'failed') d.credits += c.credits ?? 0
  }
  return [...by.values()].sort((a, b) => a.day.localeCompare(b.day))
}

/** One part of a kept prompt: a system layer, a message, a tool call or result, the tools offered. */
export interface PromptPart {
  part: string
  label?: string
  text: string
}
const PARTS = 'system|user|assistant|tool_call|tool_result|tools'

/** A prompt kept as text (`promptText`) back in its parts; text with no headings is one message. */
export function promptParts(text: string): PromptPart[] {
  const head = new RegExp(`^## (${PARTS})(?: · (.*))?$`, 'gm')
  const out: PromptPart[] = []
  let m: RegExpExecArray | null
  let last: { part: string; label?: string; from: number } | null = null
  const close = (to: number) => {
    if (!last) return
    out.push({
      part: last.part,
      ...(last.label ? { label: last.label } : {}),
      text: text.slice(last.from, to).replace(/^\n/, '').replace(/\n+$/, ''),
    })
  }
  while ((m = head.exec(text))) {
    if (!last && m.index > 0 && text.slice(0, m.index).trim())
      out.push({ part: 'user', text: text.slice(0, m.index).trim() })
    close(m.index)
    last = { part: m[1]!, ...(m[2] ? { label: m[2] } : {}), from: m.index + m[0].length }
  }
  close(text.length)
  if (!out.length && text.trim()) out.push({ part: 'user', text })
  return out
}
