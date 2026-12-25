<script setup lang="ts">
import { KIND_FIELDS } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStoryStore } from '../../stores/story'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'

// Record a fact… (docs/analysis 7.4): from a passage in Write, pick an entry, a fact and a value.
// The scene and the quote come from the selection. A fact kept in the entry becomes a step from
// this scene with the quote as its source; an observation stays in the ledger, kept.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ scene: string; quote: string }>()
const emit = defineEmits<{ done: [message: string] }>()
const { t, te } = useI18n()
const workspace = useWorkspaceStore()
const story = useStoryStore()

const entries = computed(() => {
  void workspace.worldVersion
  return workspace.world?.list() ?? []
})
const entry = ref('')
const key = ref('')
const value = ref('')
const error = ref('')
watch(open, (o) => {
  if (!o) return
  // The entry named in the passage comes first.
  const q = props.quote.toLowerCase()
  const named = entries.value.find((e) =>
    [e.name, ...e.aliases].some((n) => n && q.includes(n.toLowerCase())),
  )
  entry.value = named?.id ?? entries.value[0]?.id ?? ''
  key.value = ''
  value.value = ''
  error.value = ''
})

const picked = computed(() => entries.value.find((e) => e.id === entry.value) ?? null)
/** The entry's fields and the fact types that apply to its kind, for the fact picker. */
const keys = computed(() => {
  const e = picked.value
  if (!e) return []
  const out = new Set<string>([
    ...KIND_FIELDS[e.kind].map((f) => f.key),
    ...Object.keys(e.data).filter(
      (k) => !['id', 'type', 'name', 'aliases', 'relations', 'media'].includes(k),
    ),
    ...story.types.filter((x) => !x.kinds.length || x.kinds.includes(e.kind)).map((x) => x.id),
  ])
  return [...out]
})
const label = (k: string) =>
  te(`world.fields.${k}`)
    ? t(`world.fields.${k}`)
    : k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

async function save() {
  const k = key.value.trim().toLowerCase().replace(/\s+/g, '_')
  if (!picked.value || !k) {
    error.value = t('write.fact.need')
    return
  }
  const v = value.value.trim()
  const ok = await story
    .recordFact({
      entry: picked.value.id,
      key: k,
      value: v === '' ? null : /^-?\d+$/.test(v) ? Number(v) : v,
      scene: props.scene,
      quote: props.quote,
    })
    .catch(() => false)
  if (!ok) {
    error.value = t('values.failed')
    return
  }
  open.value = false
  emit('done', t('write.fact.recorded', { field: label(k), name: picked.value.name }))
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog">
        <DialogTitle class="shiro-dialog-title">{{ t('write.fact.title') }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">
          <q>{{ quote }}</q>
        </DialogDescription>
        <form class="fact" @submit.prevent="save">
          <label class="shiro-field">
            {{ t('write.fact.entry') }}
            <ShiroSelect v-model="entry" :aria-label="t('write.fact.entry')">
              <option v-for="e in entries" :key="e.id" :value="e.id">{{ e.name }}</option>
            </ShiroSelect>
          </label>
          <label class="shiro-field">
            {{ t('write.fact.fact') }}
            <input v-model="key" class="shiro-input" list="record-fact-keys" name="fact" />
          </label>
          <datalist id="record-fact-keys">
            <option v-for="k in keys" :key="k" :value="k">{{ label(k) }}</option>
          </datalist>
          <label class="shiro-field">
            {{ t('write.fact.value') }}
            <input
              v-model="value"
              class="shiro-input"
              name="value"
              :placeholder="t('world.changes.valueHint')"
            />
          </label>
          <p v-if="error" class="err" role="alert">{{ error }}</p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button type="submit" class="shiro-button primary">{{ t('write.fact.save') }}</button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.fact {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.err {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
