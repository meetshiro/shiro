<script setup lang="ts">
import {
  EXTENSIONS,
  bookOf,
  extensionUse,
  extensionsOn,
  saveBook,
  seriesExtensions,
  setExtension,
  type ExtensionId,
} from '@shiro/core'
import {
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { NOTEBOOK_NAMES } from '../../composables/useNotebookName'
import { useProjectRole } from '../../composables/useProjectRole'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'

// Settings › Notebook (docs/book): what the book calls its Notebook, and the extensions on in it.
// Each extension brings kinds, scene details and views; turning one off hides them and keeps
// every file. When scenes hold values for its details, the writer can clear them too. One the
// series turned on stays on in every book of it.
const { t } = useI18n()
const workspace = useWorkspaceStore()
const role = useProjectRole()
const editable = role.full

const on = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? extensionsOn(v.project, v.series) : []
})
const fromSeries = computed(() => {
  void workspace.version
  return seriesExtensions(workspace.vault?.series)
})
/** A Carnet (docs/specs/2026-12-06-carnet.md): its kinds only; it has no Notebook to name. */
const carnet = computed(() => {
  void workspace.version
  return !!workspace.vault?.isCarnet
})
/** Diagrams and mind maps are always on in a Carnet: no switch for them there. */
const extensions = computed(() => EXTENSIONS.filter((x) => !carnet.value || x.id !== 'diagrams'))
const fiction = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? bookOf(v.project, v.series).fiction : true
})

// ---------------------------------------------------------------- the name

const stored = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? bookOf(v.project, v.series).notebook : null
})
/** The menu's choice: one of Shiro's names, or `own` for the writer's word. */
const choice = computed(() => {
  const n = stored.value ?? (fiction.value ? 'world' : 'research')
  return (NOTEBOOK_NAMES as readonly string[]).includes(n) ? n : 'own'
})
const own = ref('')
watch(
  stored,
  (n) => (own.value = n && !(NOTEBOOK_NAMES as readonly string[]).includes(n) ? n : ''),
  { immediate: true },
)
const typing = ref(false)
async function saveName(n: string | null) {
  const v = workspace.vault
  if (!v || !editable.value) return
  // The default for the book is no setting at all.
  const def = fiction.value ? 'world' : 'research'
  await saveBook(v, { notebook: n && n !== def ? n : null })
  workspace.touch()
}
function pickName(x: string) {
  if (x === 'own') {
    typing.value = true
    return
  }
  typing.value = false
  void saveName(x)
}
function commitOwn() {
  const n = own.value.trim()
  if (n) void saveName(n)
}

// ---------------------------------------------------------------- extensions

const asking = ref<{ id: ExtensionId; scenes: number; entries: number } | null>(null)
const askOpen = ref(false)
const busy = ref(false)

async function toggle(id: ExtensionId) {
  const v = workspace.vault
  if (!v || !editable.value || fromSeries.value.includes(id)) return
  if (!on.value.includes(id)) {
    await setExtension(v, id, true)
    workspace.touch()
    return
  }
  const use = extensionUse(v, id, workspace.world?.list() ?? [])
  if (!use.scenes && !use.entries) {
    await setExtension(v, id, false)
    workspace.touch()
    return
  }
  asking.value = { id, ...use }
  askOpen.value = true
}
async function turnOff(clean: boolean) {
  const v = workspace.vault
  const a = asking.value
  if (!v || !a) return
  busy.value = true
  try {
    await setExtension(v, a.id, false, { clean })
    workspace.touch()
  } finally {
    busy.value = false
    askOpen.value = false
  }
}
</script>

<template>
  <div class="notebook-settings" data-testid="notebook-settings">
    <p class="intro">{{ t(carnet ? 'carnet.settings.kindsHint' : 'notebook.hint') }}</p>
    <div v-if="!carnet" class="row">
      <div>
        <b>{{ t('notebook.name') }}</b>
        <small>{{ t('notebook.nameHint') }}</small>
      </div>
      <div class="name">
        <ShiroSelect
          :value="typing ? 'own' : choice"
          :disabled="!editable"
          :aria-label="t('notebook.name')"
          data-testid="notebook-name"
          @change="pickName"
        >
          <option v-for="n in NOTEBOOK_NAMES" :key="n" :value="n">{{ t(`lens.${n}`) }}</option>
          <option value="own">{{ t('notebook.own') }}</option>
        </ShiroSelect>
        <input
          v-if="typing || choice === 'own'"
          v-model="own"
          class="shiro-input"
          :aria-label="t('notebook.ownName')"
          :placeholder="t('notebook.ownName')"
          :disabled="!editable"
          data-testid="notebook-own-name"
          @change="commitOwn"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
        />
      </div>
    </div>
    <h4 v-if="!carnet" class="sub">{{ t('notebook.extensions') }}</h4>
    <div v-for="x in extensions" :key="x.id" class="row" :data-extension="x.id">
      <div>
        <b>{{ t(`world.extensions.${x.id}`) }}</b>
        <small>{{
          fromSeries.includes(x.id) ? t('notebook.fromSeries') : t(`notebook.about.${x.id}`)
        }}</small>
      </div>
      <button
        type="button"
        role="switch"
        class="switch"
        :aria-checked="on.includes(x.id)"
        :aria-label="t(`world.extensions.${x.id}`)"
        :disabled="!editable || fromSeries.includes(x.id)"
        :data-testid="`extension-${x.id}`"
        @click="toggle(x.id)"
      />
    </div>

    <AlertDialogRoot v-model:open="askOpen">
      <AlertDialogPortal>
        <AlertDialogOverlay class="shiro-overlay" />
        <AlertDialogContent class="shiro-dialog" data-testid="extension-off">
          <AlertDialogTitle class="shiro-dialog-title">
            {{
              t('notebook.offTitle', {
                name: asking ? t(`world.extensions.${asking.id}`) : '',
              })
            }}
          </AlertDialogTitle>
          <AlertDialogDescription class="msg">
            <template v-if="asking?.entries">{{
              t('notebook.offEntries', { n: asking.entries }, asking.entries)
            }}</template>
            <template v-if="asking?.scenes">
              {{ t('notebook.offScenes', { n: asking.scenes }, asking.scenes) }}</template
            >
          </AlertDialogDescription>
          <div class="shiro-dialog-actions">
            <AlertDialogCancel class="shiro-button">{{ t('scene.cancel') }}</AlertDialogCancel>
            <button
              v-if="asking?.scenes"
              type="button"
              class="shiro-button"
              :disabled="busy"
              data-testid="extension-off-clean"
              @click="turnOff(true)"
            >
              {{ t('notebook.offClean') }}
            </button>
            <button
              type="button"
              class="shiro-button primary"
              :disabled="busy"
              data-testid="extension-off-keep"
              @click="turnOff(false)"
            >
              {{ t('notebook.offKeep') }}
            </button>
          </div>
        </AlertDialogContent>
      </AlertDialogPortal>
    </AlertDialogRoot>
  </div>
</template>

<style scoped>
.intro {
  margin: 0 0 12px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.row {
  align-items: center;
}
.name {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
.sub {
  margin: 16px 0 4px;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.msg {
  margin: 0 0 14px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
