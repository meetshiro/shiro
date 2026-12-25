<script setup lang="ts">
import { beatPlaces, type BeatPlaces } from '@shiro/ai'
import { sceneBeatList, sceneSlots } from '@shiro/core'
import { CornerDownRight, MoreHorizontal, Plus } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuTrigger,
} from 'reka-ui'
import SubmenuTrigger from '../menu/SubmenuTrigger.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { beatChanges } from '../../composables/agentNews'
import { useBoardRights } from '../../composables/useBoardRights'
import { useBeatCounts } from '../../composables/useSceneNews'
import { useNotesFold } from '../../composables/useNotesFold'
import { useActionsStore } from '../../stores/actions'
import { useAiStore } from '../../stores/ai'
import { useAnalysisStore } from '../../stores/analysis'
import { useStructuresStore } from '../../stores/structures'
import { useWorkspaceStore } from '../../stores/workspace'
import FoldTitle from './FoldTitle.vue'
import AgentFieldMark from './AgentFieldMark.vue'
import { agentBrand } from './agentBrand'
import { useAgentNewsStore } from '../../stores/agentNews'

// The scene's beats, after its aim in the drawer's Notes panel (This scene): never in the text
// itself. They show as a timeline, a line joining them in order, each dot filled once the text
// carries its beat; the title folds them away.
// The writer's beats are the scene's `beats` in front matter, typed here as an outline (Enter adds,
// or goes on to the next of a structure's slots; Backspace on an empty beat removes, Alt with the
// arrows moves). Which of them the text already
// carries, and where each starts, is Shiro's reading (the `beat-places` analyzer, in the ledger):
// a written beat is ticked and can take the writer to its passage. A scene structure names the
// beats' places; Plan beats proposes them.
// Bare, on With AI's beats sheet under each scene's aim, it is the timeline alone: no title, fold or
// menu (the sheet's ensō plans a scene again), and no reading, as nothing is written yet.
const props = defineProps<{ scene: string; bare?: boolean }>()
const emit = defineEmits<{
  /** Shows where a beat starts: the first words of its passage. */
  passage: [quote: string]
}>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const structures = useStructuresStore()
const actions = useActionsStore()
const analysis = useAnalysisStore()
const ai = useAiStore()
const rights = useBoardRights()
const uid = useId()
const fold = useNotesFold('beats')
const folded = computed({
  get: () => !props.bare && fold.value,
  set: (x: boolean) => void (fold.value = x),
})

const node = computed(() => {
  void workspace.version
  const x = workspace.vault?.node(props.scene)
  return x?.kind === 'scene' ? x : null
})
const readOnly = computed(() => !node.value || !rights.value.scene(node.value.path))
/** The beats as saved; Shiro's places count over these. */
const saved = computed(() => {
  void workspace.version
  return node.value ? sceneBeatList(node.value) : []
})

// ---------------------------------------------------------------- the structure

/** The scene's own structure; '' follows the book's default. */
const ownStructure = computed(() => {
  void workspace.version
  const x = node.value?.meta.scene_structure
  return typeof x === 'string' ? x : ''
})
const shape = computed(() => (node.value ? structures.sceneStructureOf(node.value) : null))
const slotCount = computed(() => shape.value?.slots.length ?? 0)

// ---------------------------------------------------------------- the list being typed

const card = ref<HTMLElement>()
const list = ref<string[]>([])
/** The rows shown: a structure's slots, then the beats past them; one empty row to start with. */
const rows = computed(() => {
  const r = sceneSlots({ meta: { beats: list.value } }, shape.value)
  return r.length ? r : [{ name: null, text: '', value: '' }]
})
watch(
  () => `${props.scene}\u0000${JSON.stringify(saved.value)}`,
  (now, was) => {
    // What another device or Shiro changes shows at once, unless the writer is typing here.
    const moved = !was || now.split('\u0000')[0] !== was.split('\u0000')[0]
    if (moved || !card.value?.contains(document.activeElement)) list.value = [...saved.value]
  },
  { immediate: true },
)

let timer: ReturnType<typeof setTimeout> | undefined
let saving: Promise<void> = Promise.resolve()
/** Saves the list a moment after typing stops; empty beats at the end are not kept. */
function later() {
  clearTimeout(timer)
  timer = setTimeout(() => void save(), 600)
}
function save() {
  clearTimeout(timer)
  const scene = props.scene
  const clean = list.value.map((x) => x.trim())
  while (clean.length && !clean[clean.length - 1]) clean.pop()
  saving = saving.then(async () => {
    const v = workspace.vault
    const at = v?.node(scene)
    if (!v || !at || readOnly.value) return
    if (JSON.stringify(sceneBeatList(at)) === JSON.stringify(clean)) return
    const p: Record<string, unknown> = { beats: clean.length ? clean : undefined }
    // Beats Shiro planned become the writer's once edited (docs/analysis 6.4).
    const filled = at.meta.ai_filled
    if (Array.isArray(filled) && filled.includes('beats')) {
      const left = (filled as string[]).filter((k) => k !== 'beats')
      p.ai_filled = left.length ? left : undefined
    }
    await v.updateMeta(scene, p)
    workspace.touch()
  })
  return saving
}
onBeforeUnmount(() => {
  if (timer) void save()
})
watch(
  () => props.scene,
  (_, was) => {
    if (was && timer) void save()
  },
)

function field(i: number) {
  return card.value?.querySelector<HTMLTextAreaElement>(`[data-beat="${i}"]`) ?? null
}
async function focusAt(i: number, where: 'start' | 'end' | number) {
  await nextTick()
  const el = field(i)
  if (!el) return
  el.focus()
  const at = where === 'start' ? 0 : where === 'end' ? el.value.length : where
  el.setSelectionRange(at, at)
  grow(el)
}
function grow(el: HTMLTextAreaElement) {
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
/** The list long enough to hold row `i`. */
function filled(i: number) {
  const next = [...list.value]
  while (next.length <= i) next.push('')
  return next
}
function onInput(i: number, e: Event) {
  const el = e.target as HTMLTextAreaElement
  // A pasted line break makes beats of its own.
  const parts = el.value.split(/\r?\n/)
  const next = filled(i)
  next.splice(i, 1, ...parts)
  list.value = next
  if (parts.length > 1) void focusAt(i + parts.length - 1, 'end')
  else grow(el)
  later()
}
function onKey(i: number, e: KeyboardEvent) {
  if (readOnly.value || e.isComposing) return
  const el = e.target as HTMLTextAreaElement
  const caret = el.selectionStart
  const whole = el.selectionStart === el.selectionEnd
  const last = rows.value.length - 1
  if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
    e.preventDefault()
    // In a slot, Enter goes on to the next one: a split pushed every later beat into the wrong
    // slot. Past the last slot, it starts a beat after it.
    if (i < slotCount.value) {
      if (i + 1 >= rows.value.length) list.value = filled(i + 1)
      return void focusAt(i + 1, 'start')
    }
    // Splits the beat at the caret; the rest starts the next beat.
    const next = filled(i)
    const text = next[i]!
    next.splice(i, 1, text.slice(0, caret).trimEnd(), text.slice(el.selectionEnd).trimStart())
    list.value = next
    later()
    void focusAt(i + 1, 'start')
  } else if (e.key === 'Backspace' && whole && caret === 0 && i > 0) {
    // The beat joins the one before; a slot keeps its place and only the caret moves back.
    e.preventDefault()
    if (i - 1 < slotCount.value && el.value) return void focusAt(i - 1, 'end')
    if (i < slotCount.value) return void focusAt(i - 1, 'end')
    const next = filled(i)
    const before = next[i - 1]!
    const joined =
      before && el.value ? `${before.trimEnd()} ${el.value.trimStart()}` : before + el.value
    next.splice(i - 1, 2, joined)
    list.value = next
    later()
    void focusAt(i - 1, before.trimEnd().length + (before && el.value ? 1 : 0))
  } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault()
    const to = e.key === 'ArrowUp' ? i - 1 : i + 1
    if (to < 0 || to > last) return
    const next = filled(Math.max(i, to))
    ;[next[i], next[to]] = [next[to]!, next[i]!]
    list.value = next
    void save()
    void focusAt(to, caret)
  } else if (e.key === 'ArrowUp' && whole && caret === 0 && i > 0) {
    e.preventDefault()
    void focusAt(i - 1, 'end')
  } else if (e.key === 'ArrowDown' && whole && caret === el.value.length && i < last) {
    e.preventDefault()
    void focusAt(i + 1, 'start')
  } else if (e.key === 'Escape') {
    // Used here: the panel stays on its part (ScenePage.vue).
    e.preventDefault()
    el.blur()
  }
}
function onFocusOut() {
  setTimeout(() => {
    if (!card.value?.contains(document.activeElement)) void save()
  }, 0)
}
const growAll = () => card.value?.querySelectorAll<HTMLTextAreaElement>('[data-beat]').forEach(grow)
watch(
  () => [rows.value.length, folded.value],
  async () => {
    await nextTick()
    growAll()
  },
  { immediate: true, flush: 'post' },
)
// A beat grown before the drawer took its width, or its fonts arrived, would keep a line too few
// and cut its end off: each beat grows again whenever the card changes width.
let seen: ResizeObserver | undefined
let width = 0
onMounted(() => {
  seen = new ResizeObserver(([e]) => {
    const w = Math.round(e?.contentRect.width ?? 0)
    if (w === width) return
    width = w
    growAll()
  })
  if (card.value) seen.observe(card.value)
  void document.fonts?.ready.then(growAll)
})
onBeforeUnmount(() => seen?.disconnect())

// ---------------------------------------------------------------- what the text carries

const places = shallowRef<BeatPlaces | null>(null)
watch(
  () =>
    [
      props.scene,
      workspace.version,
      analysis.finished,
      JSON.stringify(saved.value),
      workspace.vault,
    ] as const,
  async ([scene, , , , v]) => {
    if (props.bare || !v || !saved.value.some((x) => x.trim())) return void (places.value = null)
    const f = await v.ledger.read(scene)
    if (scene !== props.scene) return
    places.value = beatPlaces(f, saved.value, v.bodyOf(scene))
  },
  { immediate: true },
)
/** Shiro's reading counts while the beats on screen are the ones it read. */
const read = computed(
  () =>
    !ai.toolsOff &&
    !!places.value?.current &&
    JSON.stringify(list.value.map((x) => x.trim())) ===
      JSON.stringify(saved.value.map((x) => x.trim())),
)
const written = (i: number) => (read.value ? (places.value?.places.get(i) ?? null) : null)
// Beats an outside agent added that the writer has not looked at yet: each washes in the agent's
// colour, and they arrive one by one (6A); the mark by the title says who and what was there before.
const agentNews = useAgentNewsStore()
const agentNote = computed(() => (props.bare ? null : agentNews.fieldNews(props.scene, 'beats')))
const agentTone = computed(() =>
  agentNote.value ? agentBrand(agentNote.value.by).tone : undefined,
)
/**
 * What the agent did to the list, told apart: the beats it added, those it reworded (with what
 * each said before, struck under it), those it moved, and those it took out, kept where they sat
 * until the writer has looked.
 */
const changes = computed(() =>
  agentNote.value ? beatChanges(agentNote.value.from, saved.value) : null,
)
/** Row index → what the agent did there, with its order among the changes for the stagger. */
const arrived = computed(() => changes.value?.rows ?? new Map())
/** The beats taken out before a row; past the last row, all those left. */
const goneAt = (i: number, rest = false) => {
  const gone = changes.value?.gone
  if (!gone?.size) return []
  if (!rest) return gone.get(i) ?? []
  return [...gone].filter(([at]) => at >= i).flatMap(([, list]) => list)
}
/** "Claude: 2 new, 1 changed, 1 removed", under the title. */
const beatCounts = useBeatCounts()
const agentSummary = computed(() => {
  const list = beatCounts(changes.value)
  return list ? t('beatsCard.agent.by', { by: agentNote.value!.by, changes: list }) : ''
})
const total = computed(() => saved.value.filter((x) => x.trim()).length)
const count = computed(() => (read.value ? (places.value?.places.size ?? 0) : null))

// ---------------------------------------------------------------- the menu

const setStructure = async (id: string) => {
  const v = workspace.vault
  if (!v || readOnly.value) return
  await v.updateMeta(props.scene, { scene_structure: id || undefined })
  workspace.touch()
}
const canPlan = computed(() => !readOnly.value && !ai.toolsOff && !!actions.find('beats'))
const planning = ref(false)
async function plan() {
  const a = actions.find('beats')
  if (!a || planning.value) return
  await save()
  planning.value = true
  try {
    await actions.runAndDeliver(a, { place: { scene: props.scene } })
  } finally {
    planning.value = false
  }
}

/** A new beat at the end, ready to type; an empty last beat is used rather than adding another. */
function addBeat() {
  if (readOnly.value) return
  const last = rows.value.length - 1
  if (!rows.value[last]?.value.trim()) return void focusAt(last, 'end')
  list.value = filled(last + 1)
  void focusAt(last + 1, 'start')
}
const hasBeats = computed(() => list.value.some((x) => x.trim()))

const label = (i: number, name: string | null) =>
  name ? t('beatsCard.slot', { n: i + 1, name }) : t('beatsCard.beat', { n: i + 1 })
const placeholder = (i: number, text: string) =>
  text ||
  (i === 0 && !list.value.some((x) => x.trim()) ? t('beatsCard.first') : t('beatsCard.next'))
</script>

<template>
  <article
    ref="card"
    class="beats-card"
    :aria-labelledby="bare ? undefined : `${uid}-title`"
    :aria-label="bare ? t('beatsCard.title') : undefined"
    :data-agent="agentTone"
    data-testid="beats-card"
    @focusout="onFocusOut"
  >
    <header v-if="!bare" class="head" :title="readOnly ? undefined : t('beatsCard.hint')">
      <FoldTitle
        :id="`${uid}-title`"
        :title="t('beatsCard.title')"
        :folded="folded"
        @toggle="folded = !folded"
      />
      <AgentFieldMark :scene="scene" field="beats" :hold="folded" :seen-after="8000" />
      <span v-if="count !== null && total" class="meta" data-testid="beats-count">{{
        t('beatsCard.count', { n: n(count), of: n(total) }, total)
      }}</span>
      <span v-else-if="folded && total" class="meta">{{
        t('scenePlan.beatsCount', { n: n(total) }, total)
      }}</span>
      <span v-else-if="shape" class="meta">{{ shape.name }}</span>
      <span class="spacer" />
      <button
        v-if="!readOnly && !folded"
        type="button"
        class="more"
        :aria-label="t('beatsCard.add')"
        :title="t('beatsCard.add')"
        data-testid="beats-add"
        @click="addBeat"
      >
        <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <DropdownMenuRoot v-if="!readOnly && !folded">
        <DropdownMenuTrigger
          class="more"
          :aria-label="t('beatsCard.options')"
          :title="t('beatsCard.options')"
          data-testid="beats-more"
        >
          <MoreHorizontal :size="14" :stroke-width="1.8" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
            <DropdownMenuItem
              v-if="canPlan"
              class="shiro-menu-item"
              :disabled="planning"
              data-testid="beats-plan"
              @select="plan"
              >{{ total ? t('beatsCard.replan') : t('beatsCard.plan') }}</DropdownMenuItem
            >
            <DropdownMenuSeparator v-if="canPlan" class="shiro-menu-sep" />
            <DropdownMenuSub>
              <SubmenuTrigger class="shiro-menu-item" data-testid="beats-structure">{{
                t('beatsCard.structure')
              }}</SubmenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent class="shiro-menu" :side-offset="4">
                  <DropdownMenuRadioGroup
                    :model-value="ownStructure"
                    @update:model-value="(id) => setStructure(String(id ?? ''))"
                  >
                    <DropdownMenuRadioItem value="" class="shiro-menu-item">{{
                      structures.defaultScene
                        ? t('beatsCard.bookDefault', { name: structures.defaultScene.name })
                        : t('beatsCard.noStructure')
                    }}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem
                      v-for="sc in structures.scenes"
                      :key="sc.id"
                      :value="sc.id"
                      class="shiro-menu-item"
                      >{{ sc.name }}</DropdownMenuRadioItem
                    >
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </header>
    <p v-if="agentSummary" class="agent-sum" data-testid="beats-agent-summary">
      {{ agentSummary }}
    </p>
    <ol
      v-if="!folded"
      class="list"
      :aria-labelledby="bare ? undefined : `${uid}-title`"
      :aria-label="bare ? t('beatsCard.title') : undefined"
    >
      <template v-for="(r, i) in rows" :key="i">
        <li v-for="(g, k) in goneAt(i)" :key="`gone-${k}`" class="gone" data-testid="beat-gone">
          <span class="sr-only">{{ t('beatsCard.agent.gone') }}</span
          ><s>{{ g }}</s>
        </li>
        <li
          class="beat"
          :class="{
            done: !!written(i),
            joined: !!written(i) && !!written(i + 1),
            arrived: arrived.has(i),
          }"
          :style="arrived.has(i) ? { '--arrive': arrived.get(i)!.order } : undefined"
          :data-change="arrived.get(i)?.kind"
          data-testid="beat-row"
        >
          <span
            class="mark"
            role="img"
            :aria-label="written(i) ? t('beatsCard.written') : t('beatsCard.notWritten')"
            :title="written(i) ? t('beatsCard.written') : undefined"
          />
          <span class="body">
            <span v-if="r.name" class="slot">{{ r.name }}</span>
            <textarea
              class="text"
              rows="1"
              :value="r.value"
              :data-beat="i"
              :readonly="readOnly"
              :aria-label="label(i, r.name)"
              :placeholder="readOnly ? '' : placeholder(i, r.text)"
              data-testid="beat-text"
              @input="onInput(i, $event)"
              @keydown="onKey(i, $event)"
            />
            <span v-if="arrived.get(i)?.was" class="was" data-testid="beat-was"
              ><span class="sr-only">{{ t('agentNews.field.before') }}</span
              ><s>{{ arrived.get(i)!.was }}</s></span
            >
          </span>
          <button
            v-if="written(i)"
            type="button"
            class="go"
            :aria-label="t('beatsCard.goTo', { n: i + 1 })"
            :title="t('beatsCard.goTo', { n: i + 1 })"
            data-testid="beat-go"
            @click="emit('passage', written(i)!.quote)"
          >
            <CornerDownRight :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </li>
      </template>
      <li
        v-for="(g, k) in goneAt(rows.length, true)"
        :key="`gone-end-${k}`"
        class="gone"
        data-testid="beat-gone"
      >
        <span class="sr-only">{{ t('beatsCard.agent.gone') }}</span
        ><s>{{ g }}</s>
      </li>
    </ol>
    <button
      v-if="!folded && !readOnly && hasBeats && rows[rows.length - 1]?.value.trim()"
      type="button"
      class="add-row"
      data-testid="beats-add-row"
      @click="addBeat"
    >
      <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('beatsCard.add') }}
    </button>
  </article>
</template>

<style scoped>
.beats-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
/* The same header as the Notes section: a small title, its count, then + and the menu. */
.head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 24px;
  margin: 0 0 2px;
  padding-left: 8px;
}
.meta {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.spacer {
  flex: 1;
}
.more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
  cursor: pointer;
}
.more:hover,
.more[data-state='open'] {
  color: var(--ink);
  background: var(--hover);
}
.list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.list {
  gap: 0;
}
/* The timeline: a line runs from each beat's dot to the next one's, through the gap between them. */
.beat {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  min-height: 32px;
  padding: 5px 4px 7px 8px;
  border-radius: var(--radius-md);
}
.beat:not(:last-child)::before {
  content: '';
  position: absolute;
  left: 14.25px;
  top: 19px;
  bottom: -7px;
  z-index: 1;
  width: 1.5px;
  background: var(--line-strong);
}
.beat.joined::before {
  background: var(--success);
}
.beat:hover,
.beat:focus-within {
  background: var(--hover);
}
.mark {
  position: relative;
  z-index: 1;
  flex: none;
  width: 9px;
  height: 9px;
  margin: 6px 2.5px 0;
  border: 1.5px solid var(--line-strong);
  border-radius: 50%;
  background: var(--paper);
}
.done .mark {
  border-color: var(--success);
  background: var(--success);
}
.body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.slot {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.text {
  width: 100%;
  min-height: 20px;
  padding: 0;
  border: 0;
  background: transparent;
  resize: none;
  overflow: hidden;
  font: var(--type-ui-body);
  color: var(--ink);
  outline: none;
}
.done .text {
  color: var(--ink-muted);
}
.text::placeholder {
  color: var(--ink-faint);
}
.go {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
  opacity: 0;
  cursor: pointer;
}
.beat:hover .go,
.beat:focus-within .go,
.go:focus-visible {
  opacity: 1;
}
.go:hover {
  color: var(--ink);
  background: var(--hover);
}
.more:focus-visible,
.go:focus-visible,
.add-row:focus-visible {
  outline: 2px solid var(--focus);
}
.add-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
  font: var(--type-ui-body);
  text-align: left;
  cursor: text;
}
.add-row:hover {
  background: var(--hover);
}
/* A beat an outside agent added, not looked at yet: it arrives after the one before it and keeps a
   quiet wash in the agent's colour. */
.beat.arrived {
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--agent) 9%, transparent);
  animation: beat-arrive 360ms var(--ease) both;
  animation-delay: calc(min(var(--arrive, 0), 12) * 160ms);
}
/* A beat it reworded keeps what it said before under it, struck; one it took out stays where it
   sat, struck and faint. Both go once the list has been on screen a moment (AgentFieldMark). */
.was,
.gone {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
  overflow-wrap: anywhere;
}
.was {
  margin-top: 2px;
}
.gone {
  position: relative;
  padding: 3px 4px 5px 30px;
}
.gone::before {
  content: '';
  position: absolute;
  left: 11px;
  top: 10px;
  width: 8px;
  height: 1.5px;
  border-radius: 1px;
  background: color-mix(in srgb, var(--agent) 70%, transparent);
}
.gone:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 14.25px;
  top: 0;
  bottom: -7px;
  width: 1.5px;
  background: var(--line-strong);
}
.agent-sum {
  margin: 0 0 4px;
  padding-left: 8px;
  font: var(--type-ui-caption);
  color: color-mix(in srgb, var(--agent) 62%, var(--ink));
}
@keyframes beat-arrive {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .beat.arrived {
    animation: none;
  }
}
</style>
