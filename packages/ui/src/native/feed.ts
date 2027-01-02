import { placeUrl, type Vault } from '@shiro/core'
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Router } from 'vue-router'
import { useBackend } from '../backend/types'
import { SHORTCUTS, type ShortcutCommand } from '../shortcuts'
import { useAccountStore } from '../stores/account'
import { useNotificationsStore } from '../stores/notifications'
import { useShortcutsStore } from '../stores/shortcuts'
import { useSprintStore } from '../stores/sprint'
import { useWorkspaceStore } from '../stores/workspace'
import { useWriterStore } from '../stores/writer'
import { haptic } from './haptics'
import type { NativeApp, NativeKey, SpotlightEntry } from './types'

// The iPhone and iPad app's own parts, fed from the client while it runs (native/types.ts). Each
// use… here draws nothing and does nothing without the native parts: App.vue calls them all.

/** Resolves once `ok` holds, or false after `ms`. */
function until(ok: () => boolean, ms = 15_000): Promise<boolean> {
  if (ok()) return Promise.resolve(true)
  return new Promise((done) => {
    const started = Date.now()
    const t = setInterval(() => {
      if (ok() || Date.now() - started > ms) {
        clearInterval(t)
        done(ok())
      }
    }, 100)
  })
}

/**
 * Links from outside the app (iPhone search, Handoff, a notification, Siri, a control): a place
 * opens where it is; a sprint starts in the book open, else the one written in last.
 */
export function useNativeLinks(router: Router) {
  const native = useBackend().native
  if (!native) return
  const workspace = useWorkspaceStore()
  const writer = useWriterStore()
  const sprint = useSprintStore()
  const stop = native.links.listen((link) => {
    if (link.kind === 'place') {
      void router.push(link.route).catch(() => undefined)
      return
    }
    void (async () => {
      if (!(await inBook()) || sprint.run) return
      await sprint.start(link.minutes ? { minutes: link.minutes } : {})
    })()
  })
  /** The book open, else the one written in last, opened: a sprint counts its words. */
  async function inBook() {
    if (!workspace.currentId) {
      await until(() => !writer.loading)
      const last = writer.items[0]?.summary.id
      if (!last) {
        void router.push('/')
        return false
      }
      await router.push({ name: 'lens', params: { projectId: last, lens: 'write' } })
      await until(() => !!workspace.currentId)
    }
    const id = workspace.currentId
    return until(() => !!workspace.vault && workspace.currentId === id)
  }

  // A sprint started from a widget while the app was away goes on here, with the time it has left.
  // Without one, and with none of the page's own, what a past launch left on the Lock Screen goes.
  async function takeSprint() {
    const s = (await native!.sprint.take?.().catch(() => null)) ?? null
    if (s && s.endsAt > Date.now() && !sprint.run && (await inBook()))
      await sprint.pickUp(s.at, s.endsAt)
    if (!sprint.run) native!.sprint.show(null)
  }
  const back = () => document.visibilityState === 'visible' && void takeSprint()
  document.addEventListener('visibilitychange', back)
  void takeSprint()
  onBeforeUnmount(() => {
    stop()
    document.removeEventListener('visibilitychange', back)
  })
}

/** The route's place, for Handoff: a book's lens, with its scene or entry. Null elsewhere. */
function placeOf(router: Router, vault: Vault | null, book: string): { title: string } | null {
  const r = router.currentRoute.value
  if (r.name !== 'lens' || !vault) return null
  const scene = typeof r.query.scene === 'string' ? vault.node(r.query.scene) : undefined
  return { title: scene?.title ? `${scene.title} · ${book}` : book }
}

/** Handoff: the book and scene open here, for the writer's Mac to pick up (and back). */
export function useHandoff(router: Router) {
  const backend = useBackend()
  const native = backend.native
  // The phone's app, or the Mac's (whose books on this computer alone are never handed off).
  const set = native ? native.handoff.set : backend.handoff?.bind(backend)
  if (!set) return
  const workspace = useWorkspaceStore()
  watch(
    () => [router.currentRoute.value.fullPath, workspace.currentId, workspace.version] as const,
    () => {
      const vault = workspace.vault
      const cloud =
        !!native ||
        workspace.projects.find((p) => p.id === workspace.currentId)?.storage === 'cloud'
      const place = cloud ? placeOf(router, vault, vault?.project.title ?? '') : null
      set(place ? { title: place.title, url: placeUrl(router.currentRoute.value.fullPath) } : null)
    },
    { immediate: true },
  )
  onBeforeUnmount(() => set(null))
}

const SPOTLIGHT_KEY = 'shiro.spotlight'
/** Whether scenes and characters show in iPhone search (Settings › Privacy). On until turned off. */
export function spotlightOn(): boolean {
  try {
    return globalThis.localStorage?.getItem(SPOTLIGHT_KEY) !== 'off'
  } catch {
    return true
  }
}
export function setSpotlight(on: boolean, native: NativeApp | undefined) {
  try {
    globalThis.localStorage?.setItem(SPOTLIGHT_KEY, on ? 'on' : 'off')
  } catch {
    // Storage off: the choice holds until the app closes.
  }
  if (!on) void native?.spotlight.clear().catch(() => undefined)
}

const LINE = 140
/** A text's first words, without its Markdown, for a line under a title. */
export function lineOf(text: string): string {
  const plain = text
    .replace(/^---\n[^]*?\n---\n/, '')
    .split('\n')
    .map((l) =>
      l
        .replace(/^#+\s*|^[-*>]\s+/, '')
        .replace(/[*_`~[\]]/g, '')
        .trim(),
    )
    .filter(Boolean)
    .join(' ')
  return plain.length > LINE ? `${plain.slice(0, LINE - 1).trimEnd()}…` : plain
}

/** The open book's scenes and characters, as iPhone search lists them. */
export function spotlightEntries(
  book: string,
  vault: Vault,
  characters: { id: string; name: string; data: Record<string, unknown> }[],
): SpotlightEntry[] {
  const scenes = vault.scenes().map((n) => ({
    id: `scene:${n.id}`,
    kind: 'scene' as const,
    title: n.title,
    text: lineOf(vault.bodyOf(n.id)),
    url: placeUrl(`/p/${book}/write?scene=${encodeURIComponent(n.id)}`),
  }))
  const people = characters.map((e) => ({
    id: `character:${e.id}`,
    kind: 'character' as const,
    title: e.name,
    text: typeof e.data.description === 'string' ? lineOf(e.data.description) : '',
    url: placeUrl(`/p/${book}/world?entry=${encodeURIComponent(e.id)}`),
  }))
  return [...scenes, ...people].filter((e) => e.title.trim())
}

/** How long the book rests before iPhone search hears of it again. */
export const SPOTLIGHT_SETTLE_MS = 5000

/** iPhone search: the open book's scenes and characters, on this phone only. */
export function useSpotlight() {
  const backend = useBackend()
  const native = backend.native
  if (!native) return
  const workspace = useWorkspaceStore()
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(
    () => [workspace.currentId, workspace.version, workspace.worldVersion] as const,
    ([id]) => {
      clearTimeout(timer)
      if (!id || !spotlightOn()) return
      timer = setTimeout(() => {
        const v = workspace.vault
        if (!v || workspace.currentId !== id) return
        const people = workspace.world?.list('character') ?? []
        void native.spotlight.set(id, spotlightEntries(id, v, people)).catch(() => undefined)
      }, SPOTLIGHT_SETTLE_MS)
    },
  )
  // Signed out, no book of the account is left in iPhone search.
  watch(
    () => backend.cloud?.signedIn,
    (on, was) => {
      if (was && !on) void native.spotlight.clear().catch(() => undefined)
    },
  )
  onBeforeUnmount(() => clearTimeout(timer))
}

/** The day's goal reached, felt in the hand. */
export function useGoalHaptic() {
  const workspace = useWorkspaceStore()
  watch(
    () => workspace.goalReached,
    (n, was) => {
      if (n > was) haptic('success')
    },
  )
}

/** The sprint on the Lock Screen and in the Dynamic Island, and a tap in the hand at its end. */
export function useSprintActivity() {
  const native = useBackend().native
  if (!native) return
  const { t } = useI18n()
  const sprint = useSprintStore()
  const workspace = useWorkspaceStore()
  let sentWords = -1
  let sentAt = 0
  const show = (force: boolean) => {
    const r = sprint.run
    if (!r) {
      sentWords = -1
      return native.sprint.show(null)
    }
    // Words change the Lock Screen only every few seconds: the system limits how often it may.
    if (!force && sprint.words === sentWords) return
    if (!force && Date.now() - sentAt < 10_000) return
    sentWords = sprint.words
    sentAt = Date.now()
    const scene = r.scene ? workspace.vault?.node(r.scene)?.title : undefined
    native.sprint.show({
      book: workspace.vault?.project.title ?? '',
      ...(scene ? { scene } : {}),
      phase: r.phase,
      endsAt: r.endsAt,
      left: r.left,
      length: r.length,
      words: sprint.words,
      ...(sprint.target ? { target: sprint.target } : {}),
      labels: {
        words: t('sprint.native.words'),
        paused: t('sprint.native.paused'),
        break: t('sprint.native.break'),
        done: t('sprint.native.done'),
      },
    })
  }
  watch(
    () => {
      const r = sprint.run
      return r ? `${r.project}:${r.phase}:${r.round}:${r.endsAt}` : ''
    },
    (now, was) => {
      // A sprint that ended, or gave way to its break: felt in the hand.
      if (was && was.includes(':sprint:') && !now.startsWith(`${was.split(':')[0]}:sprint:`))
        haptic('success')
      // Nothing at the start: a widget's sprint may be on the Lock Screen (useNativeLinks).
      if (now || was) show(true)
    },
    { immediate: true },
  )
  watch(
    () => sprint.words,
    () => show(false),
  )
}

/** Whether a command's keys work on the page the writer is on. */
function works(c: ShortcutCommand, at: { home: boolean; lens: string | null }): boolean {
  const where = c.scope ?? c.group
  if (where === 'everywhere') return true
  if (where === 'home') return at.home
  if (!at.lens) return false
  if (where === 'project' || where === 'tabs') return true
  return where === at.lens
}

/**
 * The keyboard's commands on iPad: holding ⌘ lists the ones that work where the writer is. The
 * system takes a listed command's keys before the page sees them, so a command pressed is
 * handed back here and played on the page as its keys, for the shortcut that already has them.
 */
export function useNativeKeys(router: Router) {
  const native = useBackend().native
  if (!native) return
  const { t } = useI18n()
  const shortcuts = useShortcutsStore()
  watch(
    () => {
      const r = router.currentRoute.value
      return {
        home: r.name === 'home',
        lens: r.name === 'lens' && typeof r.params.lens === 'string' ? r.params.lens : null,
        v: shortcuts.changed,
      }
    },
    (at) => {
      const keys: NativeKey[] = []
      for (const c of SHORTCUTS) {
        // Keys the text or the system owns stay theirs: bold, undo, select all.
        if (c.fixed || !works(c, at)) continue
        const k = shortcuts.keys(c.id)
        if (!k) continue
        keys.push({
          id: c.id,
          title: t(c.label),
          keys: k,
          group: t(`settings.shortcuts.groups.${c.group}`),
        })
      }
      native.keys.set(keys)
    },
    { immediate: true, deep: true },
  )
  const stop = native.keys.listen((id) => {
    const k = shortcuts.keys(id)
    if (k) playKeys(k)
  })
  onBeforeUnmount(stop)
}

const KEY_NAMES: Record<string, string> = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  enter: 'Enter',
  esc: 'Escape',
  escape: 'Escape',
  tab: 'Tab',
  space: ' ',
  backspace: 'Backspace',
  delete: 'Delete',
}

/** `mod+shift+k` as the keydown a Mac's keyboard would have sent, on what has the focus. */
export function playKeys(
  keys: string,
  target: EventTarget | null = globalThis.document?.activeElement ?? null,
) {
  const parts = keys.toLowerCase().split('+')
  const key = parts.pop() ?? ''
  const mods = new Set(parts)
  const name =
    KEY_NAMES[key] ??
    (/^arrow/.test(key)
      ? key.replace(/^arrow(.)/, (_, c: string) => `Arrow${c.toUpperCase()}`)
      : key)
  const e = new KeyboardEvent('keydown', {
    key: mods.has('shift') && name.length === 1 ? name.toUpperCase() : name,
    code:
      name.length === 1 && /[a-z]/.test(name)
        ? `Key${name.toUpperCase()}`
        : name.length === 1 && /\d/.test(name)
          ? `Digit${name}`
          : name,
    metaKey: mods.has('mod') || mods.has('cmd') || mods.has('meta'),
    ctrlKey: mods.has('ctrl'),
    altKey: mods.has('alt'),
    shiftKey: mods.has('shift'),
    bubbles: true,
    cancelable: true,
  })
  ;(target ?? globalThis.document?.body ?? globalThis).dispatchEvent(e)
}

/** Ticks when the writer answered the system's question, so push looks again. */
const answered = ref(0)
export function notificationsAnswered() {
  answered.value++
}

/** What push may bring, from You › Notifications' switches. */
function pushKinds(people: Record<string, boolean>): ('tags' | 'proposals' | 'readers')[] {
  return (['tags', 'proposals', 'readers'] as const).filter((k) => people[k])
}

/**
 * Push from Shiro Cloud (the iPhone app): once the writer allowed notifications and keeps system
 * notices on, this phone's token goes up with what it may bring, and again at each change. Off,
 * the phone is forgotten.
 */
export function usePush() {
  const backend = useBackend()
  const native = backend.native
  const cloud = backend.cloud
  if (!native || !cloud) return
  const notifications = useNotificationsStore()
  const account = useAccountStore()
  const { locale } = useI18n()
  let sent = ''
  watch(
    () =>
      JSON.stringify({
        answered: answered.value,
        in: !!account.account,
        on: notifications.prefs.system,
        kinds: pushKinds(notifications.prefs.people),
        lang: locale.value,
      }),
    async (now) => {
      const want = JSON.parse(now) as { in: boolean; on: boolean; kinds: string[]; lang: string }
      const stamp = now.replace(/"answered":\d+,/, '')
      if (!want.in) return void (sent = '')
      if ((await native.notifications.status()) !== 'granted') return
      const t = await native.notifications.pushToken().catch(() => null)
      if (!t) return
      const key = `${stamp}:${t.token}`
      if (key === sent) return
      try {
        if (!want.on || !want.kinds.length) await cloud.api.removePushDevice(t.token)
        else
          await cloud.api.setPushDevice({
            token: t.token,
            platform: 'ios',
            environment: t.environment,
            lang: want.lang,
            kinds: want.kinds as ('tags' | 'proposals' | 'readers')[],
          })
        sent = key
      } catch {
        // Offline or refused: tried again at the next change, or the next launch.
      }
    },
    { immediate: true },
  )
  // Signing out forgets this phone on Shiro Cloud's side: its token goes with the session.
}
