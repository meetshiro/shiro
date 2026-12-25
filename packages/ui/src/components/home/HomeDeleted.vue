<script setup lang="ts">
import { CloudError, type DeletedCloudProject } from '@shiro/core'
import { ChevronRight, Trash2 } from 'lucide-vue-next'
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
import { useAccountStore } from '../../stores/account'
import { useWorkspaceStore } from '../../stores/workspace'

// Home: Recently deleted, at the foot. The cloud projects the writer deleted, kept 30 days by Shiro
// Cloud before it erases them (docs/trash.md): each can come back, for everyone it was shared
// with, or be deleted for good now. Folded until opened; absent when there is nothing in it.
const { t, locale } = useI18n()
const account = useAccountStore()
const workspace = useWorkspaceStore()
const open = ref(false)
const busy = ref<string | null>(null)
const problem = ref<{ id: string; text: string } | null>(null)
const erasing = ref<DeletedCloudProject | null>(null)

// Again on signing in or out, and each time the list changes (a project deleted or restored).
watch(
  [() => account.account?.id, () => workspace.projects.length],
  () => void account.loadDeleted(),
  { immediate: true },
)

const day = computed(
  () => new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'long', year: 'numeric' }),
)
const line = (p: DeletedCloudProject) =>
  t('home.deleted.line', {
    date: day.value.format(new Date(p.deletedAt)),
    erase: day.value.format(new Date(p.eraseAt)),
  })

async function run(id: string, action: () => Promise<unknown>) {
  busy.value = id
  problem.value = null
  try {
    await action()
    return true
  } catch (e) {
    const full = e instanceof CloudError && e.status === 413
    problem.value = { id, text: t(full ? 'home.deleted.full' : 'home.deleted.failed') }
    return false
  } finally {
    busy.value = null
  }
}

const restore = (p: DeletedCloudProject) => run(p.id, () => account.restoreProject(p.id))
async function erase() {
  const p = erasing.value
  if (p && (await run(p.id, () => account.eraseProject(p.id)))) erasing.value = null
}
</script>

<template>
  <section
    v-if="account.deletedProjects.length"
    class="deleted"
    :aria-label="t('home.deleted.title')"
    data-testid="recently-deleted"
  >
    <button type="button" class="toggle" :aria-expanded="open" @click="open = !open">
      <ChevronRight :size="16" :stroke-width="1.8" class="chev" aria-hidden="true" />
      {{ t('home.deleted.toggle', { n: account.deletedProjects.length }) }}
    </button>
    <template v-if="open">
      <p class="hint">{{ t('home.deleted.hint') }}</p>
      <ul class="rows">
        <li
          v-for="p in account.deletedProjects"
          :key="p.id"
          class="row"
          data-testid="deleted-project"
        >
          <Trash2 :size="18" :stroke-width="1.8" aria-hidden="true" />
          <div class="what">
            <b>{{ p.title }}</b>
            <small>{{ line(p) }}</small>
            <small v-if="problem?.id === p.id" class="err" role="alert">{{ problem.text }}</small>
          </div>
          <button
            type="button"
            class="btn"
            :disabled="busy === p.id"
            data-testid="erase-project"
            @click="erasing = p"
          >
            {{ t('home.deleted.erase') }}
          </button>
          <button
            type="button"
            class="btn primary"
            :disabled="busy === p.id"
            data-testid="restore-project"
            @click="restore(p)"
          >
            {{ t('home.deleted.restore') }}
          </button>
        </li>
      </ul>
    </template>

    <DialogRoot
      :open="!!erasing"
      @update:open="(v: boolean) => (!v ? (erasing = null) : undefined)"
    >
      <DialogPortal>
        <DialogOverlay class="shiro-overlay" />
        <DialogContent class="shiro-dialog">
          <DialogTitle class="shiro-dialog-title">{{
            t('home.deleted.eraseTitle', { title: erasing?.title ?? '' })
          }}</DialogTitle>
          <DialogDescription class="shiro-dialog-text">{{
            t('home.deleted.eraseText')
          }}</DialogDescription>
          <p v-if="erasing && problem?.id === erasing.id" class="err" role="alert">
            {{ problem.text }}
          </p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button
              type="button"
              class="shiro-button primary"
              :disabled="!!busy"
              data-testid="confirm-erase"
              @click="erase"
            >
              {{ t('home.deleted.erase') }}
            </button>
          </div>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
  </section>
</template>

<style scoped>
.deleted {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: var(--space-6);
}
.toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  height: 32px;
  margin-left: -6px;
  padding: 0 10px 0 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  cursor: pointer;
}
.toggle:hover {
  background: var(--hover);
  color: var(--ink);
}
.chev {
  transition: transform 0.15s ease;
}
.toggle[aria-expanded='true'] .chev {
  transform: rotate(90deg);
}
.hint {
  margin: 0 0 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 18px;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow: var(--shadow-card);
  color: var(--ink-muted);
}
.what {
  flex: 1;
  min-width: 0;
}
.what b {
  display: block;
  overflow: hidden;
  font: var(--type-ui-body-strong);
  color: var(--ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.what small {
  display: block;
  font: var(--type-ui-meta);
}
.err {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
.btn {
  height: 32px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
  white-space: nowrap;
}
.btn.primary {
  background: var(--ink);
  color: var(--on-ink);
}
.btn:disabled {
  opacity: 0.5;
}
@media (max-width: 599px) {
  .row {
    flex-wrap: wrap;
  }
  .what {
    flex-basis: calc(100% - 32px);
  }
}
</style>
