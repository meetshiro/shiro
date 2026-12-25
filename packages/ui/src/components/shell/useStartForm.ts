import type { Attachment, StartInput, StartRecord } from '@shiro/ai'
import { readPublish } from '@shiro/core'
import { computed, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStarts } from '../../composables/useStarts'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'

/**
 * A start (docs/ai, "Guided starts") as the chat's composer shows it (picked 2026-11-23): the
 * composer itself becomes the start's form. Its text box is the start's first text input ("What
 * it is about"), so dictation, `@` and the box's other tools fill it; the other inputs sit under
 * it, and the form sends the start instead of a message. Closing it gives the plain composer back
 * with what was typed kept.
 */
export function useStartForm(draft: Ref<string>) {
  const { t } = useI18n()
  const shiro = useShiroStore()
  const workspace = useWorkspaceStore()
  const starts = useStarts()

  const record = computed(() => {
    void shiro.tick
    return shiro.conv.start ?? null
  })
  const spec = computed(() => (record.value ? starts.spec(record.value.id) : null))
  /** The input the composer's own text box holds: the start's first text input. */
  const box = computed(() => spec.value?.inputs.find((i) => i.type === 'text') ?? null)
  /** The inputs under the text box. */
  const rest = computed(() => spec.value?.inputs.filter((i) => i !== box.value) ?? [])
  const values = ref<StartRecord['values']>({})

  // A start opening fills the box with its value (the book's description, when it has one), or
  // keeps what was already typed as the start's text.
  watch(
    record,
    (r, was) => {
      values.value = r ? { ...r.values } : {}
      if (!r || r === was) return
      const id = box.value?.id
      if (!id) return
      const v = String(r.values[id] ?? '')
      if (v.trim()) draft.value = v
      else if (draft.value.trim()) set(id, draft.value)
    },
    { immediate: true },
  )
  watch(draft, (v) => {
    const id = box.value?.id
    if (shiro.conv.start && record.value && id && values.value[id] !== v) set(id, v)
  })

  const missing = computed(() =>
    spec.value && record.value
      ? starts.missing(spec.value, { ...record.value, values: values.value })
      : [],
  )

  /** Where a prefilled value came from, while it still says what the book says. */
  function source(i: StartInput): string | null {
    const v = values.value[i.id]
    const project = workspace.vault?.project
    if (!i.prefill || typeof v !== 'string' || !v.trim() || !project) return null
    const book =
      i.prefill === 'book.description' ? (readPublish(project).description ?? '') : project.title
    if (book.trim() !== v.trim()) return null
    return t(i.prefill === 'book.description' ? 'starts.fromDescription' : 'starts.fromTitle')
  }

  function set(id: string, v: string | string[]) {
    values.value = { ...values.value, [id]: v }
    if (record.value) record.value.values = values.value
  }
  function toggle(i: StartInput, value: string) {
    const now = values.value[i.id]
    const list = Array.isArray(now) ? now : []
    set(i.id, list.includes(value) ? list.filter((x) => x !== value) : [...list, value])
  }
  const picked = (i: StartInput, value: string) => {
    const v = values.value[i.id]
    return Array.isArray(v) ? v.includes(value) : v === value
  }

  /** The box empties as the start goes; a start that comes back (no model) fills it again. */
  async function send(files: Attachment[] = []) {
    const r = record.value
    if (!r || missing.value.length || shiro.busy) return
    // The start leaves the conversation before the box empties, so it keeps its words.
    const going = starts.send(r, files)
    draft.value = ''
    await going
  }
  async function askMe(files: Attachment[] = []) {
    const r = record.value
    if (!r || shiro.busy) return
    const going = starts.askMe(r, files)
    draft.value = ''
    await going
  }
  /** Closes the form; the words typed stay in the box as a message. */
  function close() {
    shiro.dropStart()
  }

  return {
    record,
    spec,
    box,
    rest,
    values,
    missing,
    source,
    set,
    toggle,
    picked,
    send,
    askMe,
    close,
  }
}

export type StartForm = ReturnType<typeof useStartForm>
