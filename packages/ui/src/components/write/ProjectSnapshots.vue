<script setup lang="ts">
import type { ProjectSnapshot } from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { saveEverything } from '../../composables/saving'
import { useProjectRole } from '../../composables/useProjectRole'
import { useAppStoreStore } from '../../stores/appStore'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import ShiroSelect from '../base/ShiroSelect.vue'

// The owner of a cloud project brings the whole project back as it was on a day (never lose a
// file, B5): Shiro Cloud keeps a snapshot each hour and each day. The restore reaches every device
// like an edit; what was added since goes to the trash, and today's state is kept first.
// An end-to-end encrypted book (docs/sync/e2e.md) is brought back by this device instead, from the
// restore points its devices keep: Shiro Cloud cannot read them, so it counts no words for a day.
const { t, d, n } = useI18n()
const cloud = useBackend().cloud ?? null
const workspace = useWorkspaceStore()
const shop = useAppStoreStore()
const role = useProjectRole()

const project = computed(() => workspace.currentId)
const shown = computed(
  () =>
    !!cloud &&
    !!project.value &&
    cloud.isCloud(project.value) &&
    role.access.value.role === 'owner' &&
    !cloud.state.offlineMode,
)
const sealed = computed(() => !!project.value && !!cloud?.isE2E(project.value))
const days = ref<ProjectSnapshot[]>([])
const chosen = ref('')
watch(
  [shown, project],
  async ([on, id]) => {
    days.value = []
    chosen.value = ''
    if (!on || !id || !cloud) return
    const list = await (cloud.isE2E(id) ? cloud.e2eDays(id) : cloud.api.projectSnapshots(id)).catch(
      () => [],
    )
    if (id === project.value) {
      days.value = list
      chosen.value = list[0]?.id ?? ''
    }
  },
  { immediate: true },
)
const picked = computed(() => days.value.find((s) => s.id === chosen.value) ?? null)
const day = (s: ProjectSnapshot) => d(new Date(s.at), 'day')

const asking = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)
const said = ref('')
function ask() {
  error.value = null
  asking.value = true
}
async function bringBack() {
  const s = picked.value
  const id = project.value
  if (!s || !id || !cloud || busy.value) return
  busy.value = true
  error.value = null
  try {
    await saveEverything()
    if (cloud.isE2E(id)) await cloud.e2eRestore(id, s.id)
    else await cloud.api.restoreProjectSnapshot(id, s.id)
    asking.value = false
    said.value = t('projectSnapshots.done', { day: day(s) })
    workspace.touch()
  } catch (e) {
    error.value = t('projectSnapshots.failed', {
      error: e instanceof Error ? e.message : String(e),
    })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section v-if="shown && days.length" class="snapshots" data-testid="project-snapshots">
    <b>{{ t('projectSnapshots.title') }}</b>
    <small>{{
      t(
        `${sealed ? 'encryption.days' : 'projectSnapshots'}.${shop.offersPlans ? 'hint' : 'hintStore'}`,
      )
    }}</small>
    <div class="pick">
      <ShiroSelect
        v-model="chosen"
        :aria-label="t('projectSnapshots.day')"
        data-testid="project-snapshot-day"
      >
        <option v-for="s in days" :key="s.id" :value="s.id">
          {{ day(s)
          }}<template v-if="s.words >= 0">
            · {{ t('write.words', { n: n(s.words) }, s.words) }}</template
          >
        </option>
      </ShiroSelect>
      <button
        type="button"
        class="shiro-button small"
        :disabled="!picked"
        data-testid="project-snapshot-restore"
        @click="ask"
      >
        {{ t('projectSnapshots.button') }}
      </button>
    </div>
    <p v-if="said" class="said" role="status">{{ said }}</p>
    <ConfirmDialog
      v-model:open="asking"
      :title="t('projectSnapshots.confirmTitle', { day: picked ? day(picked) : '' })"
      :message="sealed ? t('encryption.days.confirmMessage') : t('projectSnapshots.confirmMessage')"
      :action="t('projectSnapshots.action')"
      stay
      :busy="busy"
      :error="error"
      @confirm="bringBack"
    />
  </section>
</template>

<style scoped>
.snapshots {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
.snapshots small,
.said {
  color: var(--ink-muted);
}
.pick {
  display: flex;
  gap: 8px;
  align-items: center;
}
.pick > :first-child {
  flex: 1;
  min-width: 0;
}
</style>
