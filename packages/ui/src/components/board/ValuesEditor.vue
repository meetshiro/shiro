<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  keywordsFor,
  keywordUse,
  LABEL_COLORS,
  moveInFilter,
  saveKeywords,
  saveLabels,
  saveStatuses,
  statusesFor,
  valueUse,
  type LabelColor,
  type ValueMoves,
} from '@shiro/core'
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import IconButton from '../base/IconButton.vue'
import { useBoardStore } from '../../stores/board'
import { useWorkspaceStore } from '../../stores/workspace'

// The project's labels, statuses or keywords: add, rename, recolour, reorder and delete. Each
// change is written to project.json (or the cloud doc) at once, and every scene using a value
// follows it. A project keeps at least one status; it may have no labels and no keywords.
const props = defineProps<{ kind: 'label' | 'status' | 'keyword' }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const board = useBoardStore()

interface Row {
  name: string
  color?: LabelColor
}

const rows = computed<Row[]>(() => {
  void workspace.version
  const p = workspace.vault?.project
  if (!p) return []
  if (props.kind === 'keyword') return keywordsFor(p)
  return props.kind === 'label' ? workspace.labels : statusesFor(p).map((name) => ({ name }))
})
const k = computed(() => `${props.kind === 'status' ? 'statuse' : props.kind}s`)
/** Labels and keywords have a colour; statuses a place in the workflow. */
const coloured = computed(() => props.kind !== 'status')
/** Statuses keep at least one, as new scenes start with the first; labels and keywords may be none. */
const minimum = computed(() => (props.kind === 'status' ? 1 : 0))

const error = ref('')
const announce = ref('')
const busy = ref(false)
const list = useTemplateRef<HTMLElement>('list')

/** Saves the whole list; scenes using a value in `moved` follow it. */
async function save(next: Row[], moved: ValueMoves = {}) {
  const v = workspace.vault
  if (!v || busy.value) return false
  busy.value = true
  error.value = ''
  try {
    const coloured = next.map((r) => ({ name: r.name, color: r.color ?? 'slate' }))
    const changed =
      props.kind === 'keyword'
        ? await saveKeywords(v, coloured, moved)
        : props.kind === 'label'
          ? await saveLabels(v, coloured, moved)
          : await saveStatuses(
              v,
              next.map((r) => r.name),
              moved,
            )
    if (Object.keys(moved).length) {
      board.filter = moveInFilter(board.filter, props.kind, moved)
      board.collections = await v.readCollections()
    }
    workspace.touch()
    announce.value = changed ? t('values.updated', { n: changed }, changed) : t('values.saved')
    return true
  } catch {
    error.value = t('values.failed')
    return false
  } finally {
    busy.value = false
  }
}

const taken = (name: string, except?: number) =>
  rows.value.some((r, i) => i !== except && r.name.toLowerCase() === name.toLowerCase())

async function rename(i: number, e: Event) {
  const input = e.target as HTMLInputElement
  const from = rows.value[i]!.name
  const to = input.value.trim()
  if (to === from) return
  if (!to || taken(to, i)) {
    error.value = to ? t('values.taken', { name: to }) : t('values.empty')
    input.value = from
    return
  }
  const next = rows.value.map((r, j) => (j === i ? { ...r, name: to } : r))
  if (!(await save(next, { [from]: to }))) input.value = from
}

function recolour(i: number, color: LabelColor) {
  void save(rows.value.map((r, j) => (j === i ? { ...r, color } : r)))
}

async function move(i: number, by: -1 | 1) {
  const j = i + by
  if (j < 0 || j >= rows.value.length) return
  const name = rows.value[i]!.name
  const next = [...rows.value]
  ;[next[i], next[j]] = [next[j]!, next[i]!]
  if (!(await save(next))) return
  // Keep focus on the arrow that was pressed, or on the other one at the end of the list.
  await nextTick()
  const row = list.value?.querySelectorAll<HTMLElement>('li')[j]
  const want = row?.querySelector<HTMLButtonElement>(by < 0 ? '.up' : '.down')
  const btn = want && !want.disabled ? want : row?.querySelector<HTMLButtonElement>('.up, .down')
  btn?.focus()
  announce.value = t('values.moved', { name, n: j + 1 })
}

const adding = ref('')
async function add() {
  const name = adding.value.trim()
  if (!name) return
  if (taken(name)) {
    error.value = t('values.taken', { name })
    return
  }
  const color = LABEL_COLORS[rows.value.length % LABEL_COLORS.length]!
  const row: Row = coloured.value ? { name, color } : { name }
  if (await save([...rows.value, row])) adding.value = ''
}

// Deleting a value in use asks where its scenes go.
const deleting = ref<{ name: string; n: number } | null>(null)
const target = ref('')
const others = computed(() => rows.value.filter((r) => r.name !== deleting.value?.name))
const deleteOpen = computed({
  get: () => !!deleting.value,
  set: (o) => {
    if (!o) deleting.value = null
  },
})

function askDelete(i: number) {
  const v = workspace.vault
  const name = rows.value[i]!.name
  const n = v
    ? ((props.kind === 'keyword' ? keywordUse(v) : valueUse(v, props.kind)).get(name) ?? 0)
    : 0
  if (!n) {
    void save(
      rows.value.filter((_, j) => j !== i),
      { [name]: null },
    ).then((ok) => ok && (announce.value = t('values.deleted', { name })))
    return
  }
  // Statuses are a sequence, so the one before is the natural place; labels default to none.
  target.value = props.kind === 'status' ? (rows.value[i - 1] ?? rows.value[i + 1])!.name : ''
  deleting.value = { name, n }
}

async function confirmDelete() {
  const d = deleting.value
  if (!d) return
  const next = rows.value.filter((r) => r.name !== d.name)
  if (await save(next, { [d.name]: target.value || null })) deleting.value = null
}
</script>

<template>
  <div class="values" :data-values="kind">
    <p class="hint">{{ t(`values.${k}Hint`) }}</p>
    <p v-if="!rows.length" class="empty">{{ t(`values.no.${kind}`) }}</p>
    <ol ref="list" class="rows">
      <li v-for="(r, i) in rows" :key="r.name" :data-value="r.name">
        <DropdownMenuRoot v-if="coloured">
          <DropdownMenuTrigger
            class="swatch tap-tall"
            :aria-label="
              t('values.colour', { name: r.name, colour: t(`values.colours.${r.color}`) })
            "
            :title="t(`values.colours.${r.color}`)"
            :disabled="busy"
          >
            <span class="dot" :style="{ background: `var(--label-${r.color})` }" />
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <!-- Inline, as Reka copies it to its wrapper: the menu sits above the Board dialog. -->
            <DropdownMenuContent
              class="shiro-menu"
              style="z-index: 42"
              align="start"
              :side-offset="4"
            >
              <DropdownMenuRadioGroup
                :model-value="r.color"
                @update:model-value="(c) => recolour(i, c as LabelColor)"
              >
                <DropdownMenuRadioItem
                  v-for="c in LABEL_COLORS"
                  :key="c"
                  :value="c"
                  class="shiro-menu-item"
                >
                  <span class="colour">
                    <span class="dot" :style="{ background: `var(--label-${c})` }" />
                    {{ t(`values.colours.${c}`) }}
                  </span>
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
        <span v-else class="step mono-count" aria-hidden="true">{{ i + 1 }}</span>
        <input
          class="shiro-input name"
          :value="r.name"
          :aria-label="t('values.rename', { name: r.name })"
          :disabled="busy"
          @change="rename(i, $event)"
          @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
        />
        <IconButton
          class="up tap-tall"
          :label="t('values.up', { name: r.name })"
          :disabled="i === 0 || busy"
          @click="move(i, -1)"
        >
          <ChevronUp :size="16" :stroke-width="1.8" aria-hidden="true" />
        </IconButton>
        <IconButton
          class="down tap-tall"
          :label="t('values.down', { name: r.name })"
          :disabled="i === rows.length - 1 || busy"
          @click="move(i, 1)"
        >
          <ChevronDown :size="16" :stroke-width="1.8" aria-hidden="true" />
        </IconButton>
        <IconButton
          class="remove tap-tall"
          :label="t('values.remove', { name: r.name })"
          :disabled="rows.length <= minimum || busy"
          @click="askDelete(i)"
        >
          <Trash2 :size="16" :stroke-width="1.8" aria-hidden="true" />
        </IconButton>
      </li>
    </ol>
    <form class="add" @submit.prevent="add">
      <input
        v-model="adding"
        class="shiro-input name"
        :aria-label="t(`values.new.${kind}`)"
        :placeholder="t(`values.new.${kind}`)"
        :disabled="busy"
      />
      <button type="submit" class="shiro-button" :disabled="!adding.trim() || busy">
        <Plus :size="14" aria-hidden="true" />{{ t(`values.add.${kind}`) }}
      </button>
    </form>
    <p v-if="error" class="err" role="alert">{{ error }}</p>
    <div class="sr-only" aria-live="polite">{{ announce }}</div>

    <ConfirmDialog
      v-model:open="deleteOpen"
      :title="t('values.deleteTitle', { name: deleting?.name ?? '' })"
      :message="
        t(
          `values.deleteText.${kind}`,
          { n: deleting?.n ?? 0, name: deleting?.name ?? '' },
          deleting?.n ?? 0,
        )
      "
      :action="t('values.delete')"
      danger
      stay
      :busy="busy"
      :error="error"
      @confirm="confirmDelete"
    >
      <label class="shiro-field move-to">
        {{ t('values.moveTo') }}
        <ShiroSelect v-model="target" name="target">
          <option value="">{{ t(`values.none.${kind}`) }}</option>
          <option v-for="o in others" :key="o.name" :value="o.name">{{ o.name }}</option>
        </ShiroSelect>
      </label>
    </ConfirmDialog>
  </div>
</template>

<style scoped>
.empty {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.hint {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.rows {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.rows li,
.add {
  display: flex;
  align-items: center;
  gap: 4px;
}
.name {
  flex: 1;
  min-width: 0;
}
.swatch,
.step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex: none;
  color: var(--ink-faint);
}
.swatch {
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
}
.swatch:hover,
.swatch[data-state='open'] {
  background: var(--hover);
}
.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex: none;
}
.colour {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.add {
  margin-top: var(--space-3);
  padding-left: 36px;
}
.err {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.move-to {
  margin: var(--space-4) 0 0;
}
</style>
