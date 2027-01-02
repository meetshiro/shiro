<script setup lang="ts">
import { useBesideAllowed } from '../../composables/phoneNav'
import CompareInDrawer from './CompareInDrawer.vue'
import { ALTERNATIVES_LIMIT, type Alternative } from '@shiro/core'
import {
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import {
  Check,
  Copy,
  FileText,
  MoreHorizontal,
  PanelRight,
  Pencil,
  StickyNote,
  Trash2,
} from 'lucide-vue-next'
import MenuRow from '../menu/MenuRow.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { proposeOps } from '@shiro/ai'
import { useAgentsStore } from '../../stores/agents'
import { useAlternativesStore } from '../../stores/alternatives'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'
import { useConfirm } from '../../composables/useConfirm'
import ConfirmDialog from '../base/ConfirmDialog.vue'

// The Alternatives tab of the scene panel (docs/alternatives/README.md): a scene's named takes,
// one in the book and the others beside it. Open one to write in it, put one in the book, compare
// two, or settle on one. For a chapter, a collection or the whole project: the scenes that have
// alternatives, and which one each has in the book.
const props = defineProps<{
  /** The scenes it covers: one scene, a chapter's, or all of them when left out. */
  docs?: string[]
  /** One scene: its alternatives. */
  scene: string | null
  canEdit: boolean
  /** Suggest mode (an editor): new alternatives go to the owner as proposals. */
  canSuggest?: boolean
}>()
const emit = defineEmits<{ open: [id: string]; say: [text: string] }>()
/** No pane beside the text on a phone. */
const paneOk = useBesideAllowed()
const { t, n, d } = useI18n()
const { asking, askOpen, ask, confirmAsk } = useConfirm()
const alts = useAlternativesStore()
const workspace = useWorkspaceStore()
const shiro = useShiroStore()
const agents = useAgentsStore()
const canMake = computed(() => props.canEdit || !!props.canSuggest)

const single = computed(() => !!props.scene && (props.docs?.length ?? 0) <= 1)
const list = computed(() => alts.listFor(props.scene))
const open = computed(() => alts.openFor(props.scene))
const sceneMeta = computed(() => {
  void workspace.version
  return props.scene ? (workspace.vault?.node(props.scene)?.meta ?? {}) : {}
})
const povOf = (a: Alternative) => {
  const p = a.inBook ? sceneMeta.value.pov : a.pov
  return typeof p === 'string' ? p.replace(/^\[\[|\]\]$/g, '') : ''
}
const originLine = (a: Alternative) =>
  a.origin === 'shiro'
    ? t('alternatives.fromShiro')
    : a.origin === 'agent'
      ? t('alternatives.fromAgent', { name: a.by ?? t('alternatives.anAgent') })
      : a.by
        ? t('alternatives.fromPerson', { name: a.by })
        : ''

/** The scenes with alternatives, in book order, for a chapter or the whole project. */
const scenes = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return []
  const ids = props.docs
  return v
    .scenes()
    .filter((s) => alts.listFor(s.id).length && (!ids || ids.includes(s.id)))
    .map((s) => ({
      id: s.id,
      title: s.title || t('write.untitled'),
      count: alts.listFor(s.id).length,
      inBook: alts.inBook(s.id)?.name ?? '',
    }))
})

// ---------------------------------------------------------------- making one

const making = ref(false)
const newName = ref('')
const newFrom = ref<string>('current')
const busy = ref(false)
function startNew() {
  making.value = true
  newName.value = ''
  newFrom.value = 'current'
}
/** The name a new one takes when left blank: "Take 2", the original being the first. */
const defaultName = computed(() => {
  const taken = new Set(list.value.map((a) => a.name.toLowerCase()))
  let i = Math.max(2, list.value.length + 1)
  while (taken.has(t('alternatives.defaultName', { n: i }).toLowerCase())) i++
  return t('alternatives.defaultName', { n: i })
})
const bookTake = computed(() => list.value.find((a) => a.inBook) ?? null)
const otherTakes = computed(() => list.value.filter((a) => !a.inBook))
const words = (n2: number) => t('count.scene', { n: n(n2) }, n2)
// New alternative, from the scene menu.
watch(
  () => alts.asked,
  () => canMake.value && props.scene && startNew(),
  { immediate: alts.asked > 0 },
)
async function create() {
  const name = newName.value.trim() || defaultName.value
  if (!props.scene) return
  busy.value = true
  try {
    if (!props.canEdit) {
      await propose(name)
      return
    }
    await alts.create(props.scene, {
      name,
      from: newFrom.value,
      currentName: t('alternatives.original'),
    })
    making.value = false
    emit('say', t('alternatives.made', { name }))
  } catch (e) {
    emit('say', errorText(e))
  } finally {
    busy.value = false
  }
}

/** An editor's new alternative: a proposal the owner or a co-author applies in Shiro. */
async function propose(name: string) {
  const b = shiro.book()
  const scene = props.scene
  if (!b || !scene) return
  const who = b.hooks?.writer?.() ?? 'me'
  const title = workspace.vault?.node(scene)?.title ?? ''
  await proposeOps(
    b,
    who,
    [
      {
        kind: 'alternative',
        action: 'create',
        scene,
        title,
        name,
        from: newFrom.value,
        origin: 'typed',
        by: who,
      },
    ],
    t('alternatives.review.create', { name, title }),
    'writer',
  )
  await agents.refresh()
  making.value = false
  emit('say', t('alternatives.proposed', { name }))
}

function errorText(e: unknown) {
  const m = e instanceof Error ? e.message : String(e)
  if (/already/.test(m)) return t('alternatives.taken')
  if (/at most/.test(m)) return t('alternatives.limit', { n: ALTERNATIVES_LIMIT })
  if (/role/.test(m)) return t('alternatives.notAllowed')
  return t('alternatives.failed')
}

// ---------------------------------------------------------------- one alternative

const renaming = ref<string | null>(null)
async function rename(a: Alternative, name: string) {
  renaming.value = null
  if (!props.scene || !name.trim() || name.trim() === a.name) return
  try {
    await alts.update(props.scene, a.id, { name: name.trim() })
  } catch (e) {
    emit('say', errorText(e))
  }
}
const noting = ref<string | null>(null)
async function note(a: Alternative, text: string) {
  noting.value = null
  if (!props.scene || text.trim() === (a.note ?? '')) return
  await alts.update(props.scene, a.id, { note: text.trim() })
}
async function use(a: Alternative) {
  if (!props.scene) return
  try {
    const used = await alts.use(props.scene, a.id)
    if (!used) return
    emit('say', t('alternatives.used', { name: a.name, words: n(used.words), was: n(used.was) }))
  } catch (e) {
    emit('say', errorText(e))
  }
}
async function remove(a: Alternative) {
  if (!props.scene) return
  try {
    await alts.remove(props.scene, a.id)
    emit('say', t('alternatives.deleted', { name: a.name }))
  } catch (e) {
    emit('say', errorText(e))
  }
}

// ---------------------------------------------------------------- settling

const settling = ref<Alternative | null>(null)
const keepOthers = ref(true)
async function settle() {
  const a = settling.value
  settling.value = null
  if (!props.scene || !a) return
  try {
    const r = await alts.settle(props.scene, a.id, {
      keep: keepOthers.value,
      snapshotName: (name) => t('alternatives.snapshotName', { name }),
    })
    emit('say', t('alternatives.settled', { name: a.name, n: r.kept }, r.kept))
  } catch (e) {
    emit('say', errorText(e))
  }
}
const when = (at: string) => d(new Date(at), 'short')
</script>

<template>
  <section
    class="alternatives"
    :aria-label="t('alternatives.title')"
    data-testid="alternatives-panel"
  >
    <CompareInDrawer part="alternative" />
    <template v-if="single">
      <p class="hint">{{ list.length ? t('alternatives.hint') : t('alternatives.empty') }}</p>
      <ul v-if="list.length">
        <li
          v-for="a in list"
          :key="a.id"
          class="alt"
          :class="{ current: open ? open.id === a.id : a.inBook }"
          data-testid="alternative"
        >
          <div class="head">
            <input
              v-if="renaming === a.id"
              class="shiro-input name-input"
              :value="a.name"
              :aria-label="t('alternatives.renameLabel', { name: a.name })"
              autofocus
              @keydown.enter="($event.target as HTMLInputElement).blur()"
              @keydown.esc="renaming = null"
              @blur="rename(a, ($event.target as HTMLInputElement).value)"
            />
            <button
              v-else
              type="button"
              class="name"
              :aria-current="(open ? open.id === a.id : a.inBook) ? 'true' : undefined"
              :title="t('alternatives.openHint')"
              data-testid="alternative-open"
              @click="alts.open(scene!, a.inBook ? null : a.id)"
              @dblclick="canEdit && (renaming = a.id)"
            >
              {{ a.name }}
            </button>
            <span v-if="a.inBook" class="tag book">{{ t('alternatives.inBook') }}</span>
            <span v-else-if="a.origin === 'shiro' || a.origin === 'agent'" class="tag ai">{{
              originLine(a)
            }}</span>
          </div>
          <input
            v-if="noting === a.id"
            class="shiro-input note-input"
            :value="a.note ?? ''"
            :placeholder="t('alternatives.notePlaceholder')"
            :aria-label="t('alternatives.noteLabel', { name: a.name })"
            autofocus
            @keydown.enter="($event.target as HTMLInputElement).blur()"
            @keydown.esc="noting = null"
            @blur="note(a, ($event.target as HTMLInputElement).value)"
          />
          <p v-else-if="a.note" class="note">{{ a.note }}</p>
          <small class="meta">
            {{ t('count.scene', { n: n(a.words) }, a.words) }}
            <template v-if="povOf(a)"> · {{ t('alternatives.pov', { pov: povOf(a) }) }}</template>
            · {{ when(a.at) }}
          </small>
          <div class="actions">
            <button
              v-if="!a.inBook && canEdit"
              type="button"
              class="shiro-button small primary"
              data-testid="alternative-use"
              @click="use(a)"
            >
              {{ t('alternatives.use') }}
            </button>
            <button
              v-if="list.length > 1"
              type="button"
              class="link"
              data-testid="alternative-compare"
              @click="alts.ask('compare', scene!, a.id)"
            >
              {{ t('alternatives.compare') }}
            </button>
            <DropdownMenuRoot>
              <DropdownMenuTrigger
                class="more"
                :aria-label="t('alternatives.more', { name: a.name })"
                data-testid="alternative-more"
              >
                <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
                  <MenuRow
                    v-if="!a.inBook && paneOk"
                    :icon="PanelRight"
                    :label="t('alternatives.openBeside')"
                    data-testid="alternative-beside"
                    @select="alts.ask('beside', scene!, a.id)"
                  />
                  <template v-if="canEdit">
                    <MenuRow
                      :icon="Pencil"
                      :label="t('alternatives.rename')"
                      @select="renaming = a.id"
                    />
                    <MenuRow
                      :icon="StickyNote"
                      :label="t('alternatives.editNote')"
                      @select="noting = a.id"
                    />
                    <MenuRow
                      :icon="Check"
                      :label="t('alternatives.settle')"
                      data-testid="alternative-settle"
                      @select="((settling = a), (keepOthers = true))"
                    />
                    <template v-if="!a.inBook">
                      <DropdownMenuSeparator class="shiro-menu-sep" />
                      <MenuRow
                        :icon="Trash2"
                        :label="t('alternatives.delete')"
                        danger
                        data-testid="alternative-delete"
                        @select="
                          ask({
                            title: t('confirm.deleteTitle', { name: a.name }),
                            message: t('confirm.alternative'),
                            action: t('confirm.delete'),
                            run: () => remove(a),
                          })
                        "
                      />
                    </template>
                  </template>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
          </div>
        </li>
      </ul>
      <template v-if="canMake && scene">
        <form
          v-if="making"
          class="new"
          :aria-label="t('alternatives.new')"
          data-testid="alternative-new-form"
          @submit.prevent="create"
          @keydown.esc="making = false"
        >
          <p class="new-title">{{ t('alternatives.new') }}</p>
          <label class="shiro-field">
            <span
              >{{ t('alternatives.nameLabel') }}
              <span class="opt">· {{ t('alternatives.optional') }}</span></span
            >
            <input
              v-model="newName"
              class="shiro-input"
              :placeholder="defaultName"
              autofocus
              data-testid="alternative-name"
            />
          </label>
          <p v-if="!canEdit" class="hint">{{ t('alternatives.proposeHint') }}</p>
          <fieldset class="from" data-testid="alternative-from">
            <legend class="t-ui-label">{{ t('alternatives.fromLabel') }}</legend>
            <label class="choice" :class="{ on: newFrom === 'current' }">
              <Copy :size="14" :stroke-width="1.8" aria-hidden="true" />
              <span class="what">
                <span class="label">{{ t('alternatives.fromBook') }}</span>
                <small>{{
                  t('alternatives.fromBookSub', {
                    name: bookTake?.name ?? t('alternatives.original'),
                    words: words(bookTake?.words ?? 0),
                  })
                }}</small>
              </span>
              <input v-model="newFrom" type="radio" name="alt-from" value="current" />
            </label>
            <label
              v-for="o in otherTakes"
              :key="o.id"
              class="choice"
              :class="{ on: newFrom === o.id }"
            >
              <Copy :size="14" :stroke-width="1.8" aria-hidden="true" />
              <span class="what">
                <span class="label">{{ t('alternatives.fromOtherCopy', { name: o.name }) }}</span>
                <small>{{ words(o.words) }}</small>
              </span>
              <input v-model="newFrom" type="radio" name="alt-from" :value="o.id" />
            </label>
            <label class="choice" :class="{ on: newFrom === 'empty' }">
              <FileText :size="14" :stroke-width="1.8" aria-hidden="true" />
              <span class="what">
                <span class="label">{{ t('alternatives.fromEmptyPage') }}</span>
                <small>{{ t('alternatives.fromEmptySub') }}</small>
              </span>
              <input v-model="newFrom" type="radio" name="alt-from" value="empty" />
            </label>
          </fieldset>
          <div class="buttons">
            <button type="button" class="shiro-button quiet" @click="making = false">
              {{ t('alternatives.cancel') }}
            </button>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="busy"
              data-testid="alternative-create"
            >
              {{ canEdit ? t('alternatives.create') : t('alternatives.propose') }}
            </button>
          </div>
        </form>
        <button
          v-else-if="list.length < ALTERNATIVES_LIMIT"
          type="button"
          class="shiro-button"
          data-testid="alternative-new"
          @click="startNew"
        >
          {{ t('alternatives.new') }}
        </button>
        <p v-else class="hint">{{ t('alternatives.limit', { n: ALTERNATIVES_LIMIT }) }}</p>
      </template>
    </template>

    <template v-else>
      <p class="hint">
        {{ scenes.length ? t('alternatives.overview') : t('alternatives.noneHere') }}
      </p>
      <ul>
        <li v-for="s in scenes" :key="s.id">
          <button
            type="button"
            class="row"
            data-testid="alternatives-scene"
            @click="emit('open', s.id)"
          >
            <span class="name">{{ s.title }}</span>
            <small>{{
              t('alternatives.sceneLine', { n: s.count, name: s.inBook }, s.count)
            }}</small>
          </button>
        </li>
      </ul>
    </template>

    <DialogRoot :open="!!settling" @update:open="(o: boolean) => !o && (settling = null)">
      <DialogPortal>
        <DialogOverlay class="shiro-overlay" />
        <DialogContent class="shiro-dialog" data-testid="settle-dialog">
          <DialogTitle class="shiro-dialog-title">{{
            t('alternatives.settleTitle', { name: settling?.name ?? '' })
          }}</DialogTitle>
          <p class="shiro-dialog-text">{{ t('alternatives.settleText') }}</p>
          <label class="keep">
            <input v-model="keepOthers" type="checkbox" data-testid="settle-keep" />
            {{ t('alternatives.settleKeep') }}
          </label>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button" @click="settling = null">
              {{ t('alternatives.cancel') }}
            </button>
            <button
              type="button"
              class="shiro-button primary"
              data-testid="settle-confirm"
              @click="settle"
            >
              {{ t('alternatives.settleAction') }}
            </button>
          </div>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
    <ConfirmDialog
      v-model:open="askOpen"
      :title="asking?.title ?? ''"
      :message="asking?.message"
      :action="asking?.action ?? ''"
      :cancel="asking?.cancel"
      danger
      @confirm="confirmAsk"
    />
  </section>
</template>

<style scoped>
.alternatives {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 14px 24px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.hint {
  margin: 0 0 8px;
  color: var(--ink-muted);
}
ul {
  margin: 0 0 12px;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.alt {
  padding: 10px 11px;
  border: 1px solid transparent;
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
}
.alt.current {
  border-color: var(--line-control);
}
.head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.name {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body-strong);
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.name:focus-visible,
.link:focus-visible,
.row:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.name-input,
.note-input {
  width: 100%;
  height: 28px;
}
.tag {
  flex: none;
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  font: var(--type-ui-caption);
  font-weight: 600;
}
.tag.book {
  background: var(--vermilion-soft);
  color: var(--vermilion-text);
}
.tag.ai {
  background: var(--ai-soft);
  color: var(--ai);
}
.note {
  margin: 4px 0 0;
  font: italic 14px/19px var(--font-serif);
  color: var(--ink-muted);
}
.meta {
  display: block;
  margin-top: 4px;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin-top: 6px;
}
.link.strong {
  color: var(--ink);
  font-weight: 600;
}
.link.danger {
  color: var(--danger);
}
.actions .shiro-button.small {
  margin-right: 4px;
}
.more {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-left: auto;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.more:hover,
.more[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.more:focus-visible,
.choice:has(input:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
/* The new one is a card like the others, its fields on the sheet's own ground. */
.new {
  display: grid;
  gap: var(--space-3);
  padding: 12px;
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
}
.new .shiro-field {
  margin: 0;
}
.new .shiro-input {
  background: var(--sheet);
}
.new-title {
  margin: 0;
  font: var(--type-ui-body-strong);
}
.opt {
  color: var(--ink-muted);
  font-weight: 400;
}
.from {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}
.from legend {
  margin-bottom: 6px;
  padding: 0;
}
.choice {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  cursor: pointer;
}
.choice > svg {
  flex: none;
  margin-top: 3px;
  color: var(--ink-muted);
}
.choice.on {
  border-color: var(--ink);
  box-shadow: 0 0 0 1px var(--ink);
}
.choice .what {
  display: grid;
  flex: 1;
  min-width: 0;
}
.choice .label {
  font: var(--type-ui-body-strong);
}
.choice small {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.choice input {
  flex: none;
  margin: 3px 0 0;
  accent-color: var(--ink);
}
.buttons {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
.row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: 100%;
  padding: 8px 4px;
  border: 0;
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.row small {
  color: var(--ink-muted);
}
.keep {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: var(--space-4);
  font: var(--type-ui-body);
}
</style>
