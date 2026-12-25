<script setup lang="ts">
import {
  SCENE_FIELD_TYPES,
  bookOf,
  extensionOfKind,
  fieldKey,
  fieldsOf,
  kindFields,
  type EntryKind,
  type SceneFieldDef,
  type SceneFieldType,
} from '@shiro/core'
import { Plus, Trash2 } from 'lucide-vue-next'
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSceneDetails } from '../../composables/useSceneDetails'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import ShiroSelect from '../base/ShiroSelect.vue'

// The properties of one Notebook kind (Settings › Fields, a tab per kind): the built-ins every
// file has, the fields its extension brings, then the book's own, which the writer adds, renames
// and deletes here. Each row says where it comes from. A property of the book's can show on more
// than one kind: deleting it here takes it off this kind, and off the book once no kind has it.
// A kind of the writer's own (`label` given) has no built-in fields: only the book's properties.
// A text property can be long: the entry's page shows it on several lines (`long`, 4.3).
const props = defineProps<{ kind: string; label?: string }>()
const { t, te } = useI18n()
const workspace = useWorkspaceStore()
const details = useSceneDetails()
const uid = useId()

const fiction = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? bookOf(v.project, v.series).fiction : true
})
const from = computed(() => {
  const x = props.label ? null : extensionOfKind(props.kind as EntryKind)
  return x ? t(`world.extensions.${x}`) : t('properties.builtIn')
})
const BUILT_IN = ['status', 'label', 'keywords', 'ai'] as const
const kindRows = computed(() =>
  (props.label ? [] : kindFields(props.kind as EntryKind, fiction.value)).map((f) => ({
    key: f.key,
    name: te(`world.fields.${f.key}`) ? t(`world.fields.${f.key}`) : f.key,
  })),
)
const all = computed<SceneFieldDef[]>(() => {
  void workspace.version
  return workspace.vault ? fieldsOf(workspace.vault, 'all') : []
})
const own = computed(() => all.value.filter((f) => f.on?.includes(props.kind)))

const name = ref('')
const type = ref<SceneFieldType>('text')
const choices = ref('')
const busy = ref(false)

async function add() {
  const n = name.value.trim()
  if (!n || busy.value) return
  busy.value = true
  try {
    const taken = [...all.value.map((f) => f.key), ...kindRows.value.map((f) => f.key)]
    const def: SceneFieldDef = {
      key: fieldKey(n, taken),
      name: n,
      type: type.value,
      on: [props.kind],
      ...(type.value === 'list'
        ? {
            options: choices.value
              .split(',')
              .map((x) => x.trim())
              .filter(Boolean),
          }
        : {}),
    }
    await details.saveDefs([...all.value, def])
    name.value = ''
    choices.value = ''
  } finally {
    busy.value = false
  }
}

async function rename(f: SceneFieldDef, e: Event) {
  const n = (e.target as HTMLInputElement).value.trim()
  if (!n || n === f.name) return
  await details.saveDefs(all.value.map((x) => (x.key === f.key ? { ...x, name: n } : x)))
}

async function setLong(f: SceneFieldDef, e: Event) {
  const on = (e.target as HTMLInputElement).checked
  await details.saveDefs(
    all.value.map((x) => {
      if (x.key !== f.key) return x
      const { long: _long, ...rest } = x
      void _long
      return on ? { ...rest, long: true } : rest
    }),
  )
}

const deleting = ref<SceneFieldDef | null>(null)
const askOpen = ref(false)
function askDelete(f: SceneFieldDef) {
  deleting.value = f
  askOpen.value = true
}
async function remove() {
  const f = deleting.value
  if (!f) return
  const rest = (f.on ?? []).filter((k) => k !== props.kind)
  if (rest.length)
    await details.saveDefs(all.value.map((x) => (x.key === f.key ? { ...x, on: rest } : x)))
  else
    await details.saveDefs(
      all.value.filter((x) => x.key !== f.key),
      { removed: [f.key] },
    )
  askOpen.value = false
  deleting.value = null
}
</script>

<template>
  <div class="kind-props" :data-kind="kind" data-testid="kind-properties">
    <ul class="list">
      <li v-for="k in BUILT_IN" :key="k" class="prop">
        <span class="name">{{ t(`properties.${k}`) }}</span>
        <span class="from">{{ t('properties.builtIn') }}</span>
      </li>
      <li v-for="f in kindRows" :key="f.key" class="prop">
        <span class="name">{{ f.name }}</span>
        <span class="from">{{ from }}</span>
      </li>
      <li v-for="f in own" :key="f.key" class="prop" :data-field="f.key">
        <input
          class="name edit"
          :value="f.name"
          :aria-label="t('properties.rename', { name: f.name })"
          @change="rename(f, $event)"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
        />
        <span class="from">
          <label v-if="f.type === 'text'" class="long">
            <input
              type="checkbox"
              :checked="!!f.long"
              data-testid="property-long"
              @change="setLong(f, $event)"
            />{{ t('properties.long') }}
          </label>
          {{ t(`fields.types.${f.type}`) }} · {{ t('properties.yours') }}
        </span>
        <button
          type="button"
          class="icon"
          :aria-label="t('properties.delete', { name: f.name })"
          @click="askDelete(f)"
        >
          <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </li>
    </ul>
    <form class="add" @submit.prevent="add">
      <label class="sr-only" :for="`${uid}-name`">{{ t('properties.newName') }}</label>
      <input
        :id="`${uid}-name`"
        v-model="name"
        class="shiro-input"
        :placeholder="t('properties.newName')"
        data-testid="new-property-name"
      />
      <ShiroSelect v-model="type" :aria-label="t('fields.type')">
        <option v-for="x in SCENE_FIELD_TYPES.filter((y) => y !== 'shift')" :key="x" :value="x">
          {{ t(`fields.types.${x}`) }}
        </option>
      </ShiroSelect>
      <input
        v-if="type === 'list'"
        v-model="choices"
        class="shiro-input"
        :aria-label="t('properties.choices')"
        :placeholder="t('properties.choices')"
      />
      <button type="submit" class="shiro-button" :disabled="!name.trim() || busy">
        <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('properties.add') }}
      </button>
    </form>
    <ConfirmDialog
      v-model:open="askOpen"
      :title="t('properties.deleteTitle', { name: deleting?.name ?? '' })"
      :message="
        (deleting?.on?.length ?? 0) > 1
          ? t('properties.deleteHere', { kind: label ?? t(`world.kind.${kind}`) })
          : t('properties.deleteText')
      "
      :action="t('properties.deleteAction')"
      danger
      @confirm="remove"
    />
  </div>
</template>

<style scoped>
.kind-props {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}
.prop {
  display: grid;
  grid-template-columns: 1fr auto 28px;
  align-items: center;
  gap: var(--space-3);
  min-height: 36px;
  border-bottom: 1px solid var(--line);
}
.name {
  font: var(--type-ui-body);
  color: var(--ink);
  min-width: 0;
}
.edit {
  border: 0;
  background: transparent;
  padding: 2px 0;
}
.edit:focus-visible {
  outline: none;
  box-shadow: 0 1px 0 var(--focus);
}
.from {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.long {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-right: var(--space-3);
  cursor: pointer;
}
.icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.icon:hover {
  background: var(--sheet-sunken);
  color: var(--ink);
}
.add {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.add .shiro-input {
  flex: 1;
  min-width: 140px;
}
</style>
