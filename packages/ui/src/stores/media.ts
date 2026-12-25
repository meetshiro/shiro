import {
  COVER_MODEL,
  MEDIA_PICKS,
  newSeed,
  pickOn,
  runMedia,
  sidecarPath,
  type Generated,
  type ImageService,
  type MediaAsk,
  type MediaKind,
  type MediaModel,
  type MediaProvider,
} from '@shiro/ai'
import { newId, type Entry, type VaultFs } from '@shiro/core'
import { defineStore } from 'pinia'
import { reactive, ref, watch } from 'vue'
import { useBackend } from '../backend/types'
import { useAiStore } from './ai'
import { useAiHistoryStore } from './aiHistory'
import { usePicturesStore } from './pictures'
import { useWorkspaceStore } from './workspace'

/**
 * Images and shorts made with Shiro (docs/world/create.md). Each of Shiro's five models runs on the
 * writer's own Replicate key when one is saved, else on their fal or Siray key where that provider
 * has it, else on Shiro Cloud. The models a writer adds run on the key they were added with only. Added models are
 * kept with the writer's settings on this device, not with the book.
 */

const KEY = 'shiro.media'

interface Saved {
  added?: MediaModel[]
  /** The model last used, per kind. */
  last?: Partial<Record<MediaKind, string>>
  /** Models switched off in Settings › Providers: a pick by its ID, an added one as `provider:id`. */
  off?: string[]
  /** The model the writer last made a cover with, when it was not the cover model. */
  cover?: string
}

function load(): Saved {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Saved
  } catch {
    return {}
  }
}

export type MediaRoute = 'shiro' | MediaProvider

export interface MediaChoice {
  model: MediaModel
  route: MediaRoute
}

/** One try on a draft: the picture or the short that came back, or why it did not. */
export interface MediaTry {
  id: string
  url: string
  ask: MediaAsk
  model: MediaModel
  route: MediaRoute
  seed: number
}

/** A builder page: what the writer is making, its tries, and the run in progress. */
export interface MediaDraft {
  id: string
  kind: MediaKind
  ask: MediaAsk
  /** World files the ask's pictures come from, for the sidecar and the chips. */
  referencePaths: string[]
  startPath?: string
  /** An image draft made to start a short: once kept, it becomes that short's first picture. */
  startFor?: string
  state: 'idle' | 'busy' | 'failed' | 'saving'
  error?: string
  elapsed: number
  tries: MediaTry[]
  /** The try on show. */
  shown?: string
  controller?: AbortController
}

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
}
const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
}

/** Draws an SVG on a canvas and returns it as a PNG: models take pixels, not drawings. */
async function svgToPng(bytes: Uint8Array): Promise<string | undefined> {
  if (typeof document === 'undefined') return undefined
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(4, 1536 / Math.max(img.naturalWidth || 512, img.naturalHeight || 512))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round((img.naturalWidth || 512) * scale)
    canvas.height = Math.round((img.naturalHeight || 512) * scale)
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } catch {
    return undefined
  } finally {
    URL.revokeObjectURL(url)
  }
}

export const useMediaStore = defineStore('media', () => {
  const ai = useAiStore()
  const backend = useBackend()
  const workspace = useWorkspaceStore()
  const saved = load()
  const added = ref<MediaModel[]>(saved.added ?? [])
  const last = ref<Partial<Record<MediaKind, string>>>(saved.last ?? {})
  const off = ref<string[]>(saved.off ?? [])
  const cover = ref<string | undefined>(saved.cover)

  watch(
    [added, last, off, cover],
    () => {
      try {
        globalThis.localStorage?.setItem(
          KEY,
          JSON.stringify({
            added: added.value,
            last: last.value,
            off: off.value,
            cover: cover.value,
          }),
        )
      } catch {
        // Storage can be unavailable; added models then last for the session only.
      }
    },
    { deep: true },
  )

  /**
   * A pick as it runs now: on the writer's Replicate key, else on fal, else on Siray, where each
   * has it, else on Cloud; or not at all. On Cloud a plan runs every pick, from the month's
   * credits then extra credits; the free allowance runs FLUX.2 klein only (2026-12-05).
   */
  function pickChoice(m: MediaModel): MediaChoice | null {
    for (const p of ['replicate', 'fal', 'siray'] as const) {
      const on = ai.keyed[p] ? pickOn(p, m.id) : undefined
      if (on) return { model: on, route: p }
    }
    return ai.paidAi || (ai.freeAi && m.id === COVER_MODEL) ? { model: m, route: 'shiro' } : null
  }

  /**
   * The key a model is switched on and off by: a pick by its Replicate ID wherever it runs (on fal
   * and Siray, `pick` names it), a model the writer added by its provider and ID.
   */
  function offKey(m: MediaModel): string {
    return m.picked === false ? `${m.provider}:${m.id}` : (m.pick ?? m.id)
  }
  const isOn = (m: MediaModel) => !off.value.includes(offKey(m))
  function setOn(m: MediaModel, on: boolean) {
    const k = offKey(m)
    off.value = on ? off.value.filter((x) => x !== k) : [...new Set([...off.value, k])]
  }

  /** What the model panel offers for a kind: Shiro's picks, then the writer's own models. */
  function choices(kind: MediaKind): MediaChoice[] {
    const out: MediaChoice[] = []
    for (const m of MEDIA_PICKS) {
      const c = m.kind === kind && isOn(m) ? pickChoice(m) : null
      if (c) out.push(c)
    }
    for (const m of added.value)
      if (m.kind === kind && ai.keyed[m.provider] && isOn(m))
        out.push({ model: m, route: m.provider })
    return out
  }

  /** The model to start a draft with: the one last used, else the kind's first pick. */
  function defaultChoice(kind: MediaKind, wantsPictures = false): MediaChoice | null {
    const list = choices(kind)
    const used = list.find((c) => c.model.id === last.value[kind])
    if (used && (!wantsPictures || used.model.controls.references)) return used
    if (wantsPictures) {
      const refs = list.find((c) => c.model.controls.references)
      if (refs) return refs
    }
    return used ?? list[0] ?? null
  }

  /**
   * The model covers are made with (Start with AI, Make a cover): the one the writer chose for a
   * cover last, else FLUX.2 klein where it runs (the writer's Replicate key, else Shiro Cloud), else
   * the image model a draft starts with. Who pays is the pick's route, as for every image.
   */
  function coverChoice(): MediaChoice | null {
    const list = choices('image')
    return (
      (cover.value ? list.find((c) => c.model.id === cover.value) : undefined) ??
      list.find((c) => c.model.id === COVER_MODEL) ??
      defaultChoice('image')
    )
  }
  /** The writer chose another model for covers: it stays theirs; klein again forgets it. */
  function setCoverModel(id: string) {
    cover.value = id === COVER_MODEL ? undefined : id
  }

  /**
   * How long a model usually takes, in seconds: the median of the writer's last 20 runs of it,
   * once there are 3, else what the model is known to take.
   */
  function typical(m: MediaModel): number | undefined {
    const runs = useAiHistoryStore()
      .calls.filter((c) => c.call.model === m.id && c.call.status === 'ok' && c.call.ms)
      .slice(0, 20)
      .map((c) => c.call.ms!)
      .sort((a, b) => a - b)
    if (runs.length >= 3) return Math.max(1, Math.round(runs[Math.floor(runs.length / 2)]! / 1000))
    return m.typical
  }

  function addModel(m: MediaModel) {
    const same = (x: MediaModel) => x.id === m.id && x.provider === m.provider
    added.value = [...added.value.filter((x) => !same(x)), { ...m, picked: false }]
  }
  function removeModel(m: Pick<MediaModel, 'id' | 'provider'>) {
    added.value = added.value.filter((x) => !(x.id === m.id && x.provider === m.provider))
  }

  // ---------------------------------------------------------------- drafts

  const drafts = reactive(new Map<string, MediaDraft>())

  function newDraft(kind: MediaKind, ask: Partial<MediaAsk> = {}): MediaDraft {
    const c = defaultChoice(kind)
    const d: MediaDraft = {
      id: newId(),
      kind,
      ask: {
        model: c?.model.id ?? '',
        prompt: '',
        shape: kind === 'video' ? '9:16' : '3:4',
        ...ask,
      },
      referencePaths: [],
      state: 'idle',
      elapsed: 0,
      tries: [],
    }
    drafts.set(d.id, d)
    return drafts.get(d.id)!
  }

  function dropDraft(id: string) {
    drafts.get(id)?.controller?.abort()
    drafts.delete(id)
  }

  /** A World file as a data URL, for a model that takes pictures. A drawing goes as a PNG. */
  async function dataUrl(path: string): Promise<string | undefined> {
    const fs = workspace.world?.fs
    if (!fs) return undefined
    const bytes = await fs.readBytes(path)
    if (/\.svg$/i.test(path)) return svgToPng(bytes)
    let bin = ''
    for (let i = 0; i < bytes.length; i += 0x8000)
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
    return `data:${MIME[ext] ?? 'image/png'};base64,${btoa(bin)}`
  }

  function choiceFor(d: MediaDraft): MediaChoice | null {
    return choices(d.kind).find((c) => c.model.id === d.ask.model) ?? defaultChoice(d.kind)
  }

  /** Makes one try. The run goes on if the writer leaves the page. */
  async function create(id: string, o: { prompt?: string } = {}) {
    const d = drafts.get(id)
    const c = d && choiceFor(d)
    const prompt = (o.prompt ?? d?.ask.prompt ?? '').trim()
    if (!d || !c || d.state === 'busy' || !prompt) return
    const runner = await ai.mediaRunner(c.route)
    if (!runner) return
    last.value = { ...last.value, [d.kind]: c.model.id }
    d.state = 'busy'
    d.error = undefined
    d.elapsed = 0
    const controller = new AbortController()
    d.controller = controller
    try {
      const references = c.model.controls.references
        ? (await Promise.all(d.referencePaths.map(dataUrl))).filter((x): x is string => !!x)
        : []
      const start = d.startPath && c.model.controls.start ? await dataUrl(d.startPath) : undefined
      const seed = newSeed()
      const ask: MediaAsk = {
        ...d.ask,
        prompt,
        model: c.model.id,
        seed,
        ...(references.length ? { references } : { references: undefined }),
        ...(start ? { start } : { start: undefined }),
      }
      const urls = await runMedia(runner, c.model, ask, {
        signal: controller.signal,
        onWait: (ms) => (d.elapsed = ms),
      })
      const t: MediaTry = {
        id: newId(),
        url: urls[0]!,
        ask: { ...ask, references: undefined, start: undefined },
        model: c.model,
        route: c.route,
        seed,
      }
      d.tries = [t, ...d.tries]
      d.shown = t.id
      d.state = 'idle'
    } catch (e) {
      if (controller.signal.aborted) d.state = 'idle'
      else if (ai.noteStop(e)) d.state = 'idle'
      else {
        d.state = 'failed'
        d.error = e instanceof Error ? e.message : String(e)
      }
    } finally {
      d.controller = undefined
    }
  }

  /**
   * One run outside the builder (an entry's Create with Shiro, Make a clip, the chat, plugins).
   * Returns the links, or null when the route is not connected; the stop card shows for Cloud.
   *
   * `pressed` false is a picture made without the writer pressing for it (With AI's covers): no
   * extra credits are agreed to, and its model does not become the one last used.
   */
  async function run(
    c: MediaChoice,
    ask: Omit<MediaAsk, 'model'>,
    o: { signal?: AbortSignal; onWait?: (ms: number) => void; pressed?: boolean } = {},
  ): Promise<{ urls: string[]; seed: number } | null> {
    const pressed = o.pressed !== false
    const runner = await ai.mediaRunner(c.route, pressed)
    if (!runner) return null
    if (pressed) last.value = { ...last.value, [c.model.kind]: c.model.id }
    const seed = ask.seed ?? newSeed()
    const urls = await runMedia(runner, c.model, { ...ask, model: c.model.id, seed }, o)
    return { urls, seed }
  }

  /**
   * The chat's image tool (Shiro's chat): one image with the model last used, else the first pick.
   * A reference only goes to a model that takes pictures.
   */
  function imageService(fs: () => VaultFs | null): ImageService {
    const pick = () => defaultChoice('image')
    return {
      model: () => pick()?.model.name ?? null,
      async generate(prompt, reference) {
        const c = reference ? (defaultChoice('image', true) ?? pick()) : pick()
        if (!c) throw new Error('No image model is set up.')
        const ref =
          reference && fs() && c.model.controls.references ? await dataUrl(reference) : undefined
        const r = await run(c, { prompt, shape: '3:4', ...(ref ? { references: [ref] } : {}) })
        if (!r?.urls[0]) throw new Error('The image model returned nothing.')
        const t: MediaTry = {
          id: newId(),
          url: r.urls[0],
          ask: { model: c.model.id, prompt },
          model: c.model,
          route: c.route,
          seed: r.seed,
        }
        const { data, ext, generated } = await fetchTry(t)
        const made = {
          provider: generated.provider,
          model: generated.model,
          prompt: generated.prompt,
          seed: generated.seed,
        }
        return { data, ext, made }
      },
    }
  }

  function stop(id: string) {
    drafts.get(id)?.controller?.abort()
  }

  /** Downloads a try: its bytes, its file extension and what the sidecar keeps. */
  async function fetchTry(t: MediaTry) {
    const res = await (backend.fetch ?? fetch)(t.url)
    if (!res.ok) throw new Error(`The file could not be fetched (${res.status}).`)
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim()
    const ext =
      EXT[type] ??
      /\.(png|jpe?g|webp|mp4|mov|webm)(\?|$)/i.exec(t.url)?.[1]?.toLowerCase() ??
      (t.model.kind === 'video' ? 'mp4' : 'png')
    const generated: Generated = {
      provider: t.route,
      model: t.model.id,
      prompt: t.ask.prompt,
      seed: t.seed,
      at: new Date().toISOString(),
    }
    return { data: new Uint8Array(await res.arrayBuffer()), ext, generated }
  }

  /**
   * Keeps the try on show: an image becomes a Picture page in Pictures, named by Shiro as a
   * dropped picture is; a short goes on the Shorts media board. Returns where it went.
   */
  async function keep(
    id: string,
    names: { picture: string; shorts: string },
  ): Promise<{ entry?: Entry; board?: string; path: string } | null> {
    const d = drafts.get(id)
    const t = d?.tries.find((x) => x.id === d.shown)
    const w = workspace.world
    if (!d || !t || !w) return null
    d.state = 'saving'
    try {
      const { data, ext, generated } = await fetchTry(t)
      const side = `${JSON.stringify({ generated }, null, 2)}\n`
      if (d.kind === 'image') {
        const e = await w.create('picture', names.picture, {})
        const kept = await w.addMedia(e.id, `${names.picture}.${ext}`, data)
        const path = kept.media[0]!
        await w.fs.write(sidecarPath(path), side)
        workspace.touchWorld()
        void usePicturesStore().see(kept.id)
        drafts.delete(id)
        return { entry: kept, path }
      }
      const board =
        w.boards.find((b) => b.name === names.shorts) ?? (await w.createBoard(names.shorts))
      const next = await w.addToBoard(board.id, `${names.shorts}.${ext}`, data)
      const item = next.items[next.items.length - 1]!
      await w.saveBoard({
        ...next,
        items: next.items.map((i) =>
          i.id === item.id
            ? { ...i, duration: t.ask.length ?? 5, caption: t.ask.prompt.slice(0, 80) }
            : i,
        ),
      })
      await w.fs.write(sidecarPath(item.file), side)
      workspace.touchWorld()
      drafts.delete(id)
      return { board: board.id, path: item.file }
    } catch (e) {
      d.state = 'failed'
      d.error = e instanceof Error ? e.message : String(e)
      return null
    }
  }

  return {
    added,
    choices,
    defaultChoice,
    coverChoice,
    setCoverModel,
    typical,
    addModel,
    removeModel,
    isOn,
    setOn,
    drafts,
    newDraft,
    dropDraft,
    choiceFor,
    create,
    stop,
    run,
    imageService,
    keep,
    fetchTry,
    dataUrl,
  }
})
