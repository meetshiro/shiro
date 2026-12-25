import { langOf } from '@shiro/core'
import { suggestStarters, type Focus } from '@shiro/ai'
import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Suggestion } from '../components/shell/ShiroPanel.vue'
import { useAiStore } from './ai'
import { useShiroStore } from './shiro'
import { useUiStore } from './ui'
import { useWorkspaceStore } from './workspace'

/** How long the view stays still before new starters are asked for. */
const SETTLE = 1_200
/** Starters remembered by view, so going back to a scene shows its own at once. */
const KEEP = 40
/** A scene is read again for starters after this many more words. */
const WORDS_STEP = 250

/**
 * The Shiro panel's conversation starters, written by the suggestions model (Settings › Models)
 * from what the writer is looking at, then, once Shiro has answered, as follow-ups to that answer.
 * There is no fixed list: with no model, offline, on a scene hidden from Shiro, or until the model
 * answers, the panel shows none, since general questions read as if they ignored the page and the
 * answer. Starters are only asked for while the panel is open and Shiro is idle.
 */
export function useStarters(pass: Ref<string | undefined>) {
  const ai = useAiStore()
  const shiro = useShiroStore()
  const ui = useUiStore()
  const workspace = useWorkspaceStore()
  const { locale } = useI18n()

  const cache = new Map<string, string[]>()
  const current = ref<string[] | null>(null)

  const language = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() => langOf(locale.value))

  /** What the starters depend on; the same key shows the same starters. */
  const key = computed(() => {
    // Before the chat starts, the new chat's opening suggests instead (docs/new-chat, section 7).
    if (!shiro.turns.length) return null
    const f: Focus = shiro.focus
    const where =
      f.view === 'write'
        ? `write:${f.scene}:${Math.floor((workspace.vault?.node(f.scene)?.words ?? 0) / WORDS_STEP)}:${pass.value ?? ''}`
        : f.view === 'world' && f.entry
          ? `world:${f.entry}`
          : f.view === 'board'
            ? `board:${workspace.vault?.scenes().length ?? 0}`
            : null
    if (!where) return null
    const turns = shiro.turns
    const last = turns.length ? turns[turns.length - 1]!.id : ''
    return `${workspace.currentId}:${language.value}:${where}:${last}`
  })

  let timer: ReturnType<typeof setTimeout> | null = null
  let abort: AbortController | null = null
  function stop() {
    if (timer) clearTimeout(timer)
    timer = null
    abort?.abort()
    abort = null
  }

  async function ask(k: string) {
    const b = shiro.book()
    const m = b ? await ai.handle('suggestions') : null
    if (!b || !m || key.value !== k) return
    const a = new AbortController()
    abort = a
    const list = await suggestStarters(
      m,
      b,
      {
        focus: shiro.focus,
        ...(pass.value ? { pass: pass.value } : {}),
        turns: shiro.turns,
        language: language.value,
      },
      a.signal,
    ).catch((e: unknown) => {
      // The writer keeps the lens's own starters; the failure goes to the log.
      if (!a.signal.aborted)
        console.error('Shiro: the suggestions model gave no conversation starters', e)
      return []
    })
    if (a.signal.aborted) return
    abort = null
    // Fewer than two is not a choice: the lens's own starters stay.
    if (list.length < 2) return
    cache.set(k, list)
    if (cache.size > KEEP) cache.delete(cache.keys().next().value!)
    if (key.value === k) current.value = list
  }

  watch(
    () => [key.value, ui.shiroOpen, shiro.busy, ai.disabled, ai.suggestions] as const,
    ([k, open, busy, off, on]) => {
      stop()
      current.value = k && on ? (cache.get(k) ?? null) : null
      if (!k || !on || !open || busy || off || current.value) return
      timer = setTimeout(() => {
        timer = null
        void ask(k)
      }, SETTLE)
    },
    { immediate: true },
  )
  onScopeDispose(stop)

  return computed<Suggestion[]>(() =>
    current.value ? current.value.map((s) => ({ label: s, text: s })) : [],
  )
}
