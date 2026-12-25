<script setup lang="ts">
import { Check, CircleAlert, FileText, Lock } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend, type SecretAccess } from '../../backend/types'
import { requestSecretAccess, secretGate } from '../../secrets/gate'
import { BACKUP_PASSPHRASE_SECRET, SESSION_SECRET } from '../../secrets/names'
import { keyProviders, useAiStore } from '../../stores/ai'
import { connectorSecretNames } from '../../stores/connectors'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import ModelNote from '../shell/ModelNote.vue'

// Hosted models, where keys are kept (docs: keychain access): one quiet line at the foot of the
// page, like a book's small print. Keys live in this computer's keychain, the default, or in a
// plain file for writers who do not want the keychain; Change opens the two places and moving asks
// first in a dialog. Moving takes every secret along; a writer whose keychain is broken or who
// will not open it can start an empty file instead.
const { t } = useI18n()
const backend = useBackend()
const ai = useAiStore()
const secrets = backend.secrets

const status = computed(() => ai.keyStatus)
const store = computed(() => status.value?.store ?? null)
const access = computed(() => status.value?.access ?? 'ok')
const canMove = computed(() => !!secrets?.move && store.value !== 'dev-file')
const locked = computed(() => access.value === 'needs-approval' || access.value === 'denied')

/** The store the writer is about to move to, before they confirm. */
const confirming = ref<'keychain' | 'file' | null>(null)
const busy = ref(false)
const problem = ref<SecretAccess | null>(null)

// "Keep keys in a file instead" in the keychain dialog lands here, ready to confirm.
watch(
  () => [secretGate.toFile, store.value] as const,
  ([toFile, from]) => {
    if (!toFile || !from) return
    secretGate.toFile = false
    if (canMove.value && from === 'keychain') confirming.value = 'file'
  },
  { immediate: true },
)

const asking = ref(false)
function pick(to: 'keychain' | 'file') {
  problem.value = null
  if (to === store.value) return
  confirming.value = to
  asking.value = true
}
watch(asking, (open) => {
  if (!open && !busy.value && !problem.value) confirming.value = null
})

/** The line at the foot of the page: where keys are, or what stops Shiro from using them. */
const line = computed(() => {
  if (store.value === 'dev-file') return t('secrets.where.dev')
  if (locked.value) return t('secrets.where.footLocked')
  if (access.value === 'unavailable') return t('secrets.unavailable')
  return store.value === 'file' ? t('secrets.where.footFile') : t('secrets.where.footKeychain')
})
const inFile = computed(() => store.value === 'file' || store.value === 'dev-file')
const warn = computed(() => store.value === 'file' || access.value === 'unavailable')

/** Every secret's name: OS keyrings cannot list their items, so the page names them. */
function names() {
  return [...keyProviders(), SESSION_SECRET, BACKUP_PASSPHRASE_SECRET, ...connectorSecretNames()]
}

async function move(to: 'keychain' | 'file', fresh = false) {
  if (!secrets?.move) return
  busy.value = true
  problem.value = null
  try {
    const tails = keyProviders()
    let a = await secrets.move(to, names(), fresh, tails)
    // The keychain must be read first (to move out of it, or to merge into it): explain, open.
    if (a === 'needs-approval' || a === 'denied') {
      if ((await requestSecretAccess()) === 'ok') a = await secrets.move(to, names(), fresh, tails)
    }
    if (a === 'ok') {
      asking.value = false
      confirming.value = null
    } else {
      problem.value = a
      // The keychain stayed shut: the dialog closes and the note under the line takes over.
      if (a !== 'unavailable') asking.value = false
    }
  } catch {
    problem.value = 'unavailable'
  } finally {
    busy.value = false
    await ai.loadKeys()
  }
}

/** The keychain opened after the writer said Not now: the move they asked for goes on. */
function moveAgain() {
  if (confirming.value) void move(confirming.value)
}

async function retry() {
  if ((await requestSecretAccess()) === 'ok') await ai.loadKeys()
}
</script>

<template>
  <template v-if="status && secrets?.status">
    <p class="foot" :class="{ warn }" data-testid="key-storage">
      <CircleAlert
        v-if="access === 'unavailable'"
        :size="16"
        :stroke-width="1.8"
        aria-hidden="true"
      />
      <FileText v-else-if="inFile" :size="16" :stroke-width="1.8" aria-hidden="true" />
      <Lock v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ line }}</span>
      <button v-if="locked && store !== 'dev-file'" type="button" class="link" @click="retry">
        {{ t('secrets.allow') }}
      </button>
      <DropdownMenuRoot v-else-if="canMove" :modal="false">
        <DropdownMenuTrigger class="link" data-testid="key-store-change" :disabled="busy">
          {{ t('secrets.where.change') }}
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu key-store-menu" align="start" :side-offset="6">
            <DropdownMenuItem
              v-for="k in ['keychain', 'file'] as const"
              :key="k"
              class="shiro-menu-item key-store-item"
              :data-testid="`key-store-${k}`"
              @select="pick(k)"
            >
              <span class="mark">
                <Check v-if="store === k" :size="16" :stroke-width="1.8" aria-hidden="true" />
              </span>
              <span>
                {{ t(`secrets.where.${k}`) }}
                <small>{{ t(`secrets.where.${k}Hint`) }}</small>
              </span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </p>
    <ModelNote
      v-if="problem && problem !== 'unavailable'"
      kind="locked"
      boxed
      class="again"
      @allowed="moveAgain"
    />
    <ConfirmDialog
      v-model:open="asking"
      :title="confirming === 'keychain' ? t('secrets.where.toKeychain') : t('secrets.where.toFile')"
      :message="
        confirming === 'keychain' ? t('secrets.where.toKeychainText') : t('secrets.where.plain')
      "
      :action="
        confirming === 'keychain' ? t('secrets.where.toKeychain') : t('secrets.where.toFile')
      "
      :cancel="t('secrets.notNow')"
      stay
      :busy="busy"
      :error="problem === 'unavailable' ? t('secrets.unavailable') : null"
      @confirm="confirming && move(confirming)"
    >
      <div v-if="confirming === 'file' && access !== 'ok'" class="fresh">
        <small>{{ t('secrets.where.freshWarn') }}</small>
        <button
          type="button"
          class="shiro-button"
          :disabled="busy"
          data-testid="key-store-fresh"
          @click="move('file', true)"
        >
          {{ t('secrets.where.fresh') }}
        </button>
      </div>
    </ConfirmDialog>
  </template>
</template>

<style scoped>
.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin: 8px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.foot svg {
  flex: none;
}
.foot.warn svg {
  color: var(--warning);
}
.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink);
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
  cursor: pointer;
}
.link:hover:not(:disabled),
.link[data-state='open'] {
  text-decoration-color: currentColor;
}
.again {
  margin-top: var(--space-2);
}
.fresh {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  margin-top: var(--space-3);
}
.fresh small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>

<style>
.key-store-menu {
  max-width: 320px;
}
.key-store-item {
  align-items: flex-start;
  gap: 8px;
  height: auto;
  padding-top: 6px;
  padding-bottom: 6px;
}
.key-store-item .mark {
  display: inline-grid;
  flex: none;
  width: 16px;
  margin-top: 2px;
}
.key-store-item small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: normal;
}
</style>
