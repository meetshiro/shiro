<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AccountFace from '../base/AccountFace.vue'
import { useBackend } from '../../backend/types'
import { useEncryptionStore } from '../../stores/encryption'
import { useNoticesStore } from '../../stores/notices'

// The account avatar at the foot of the rail, with a sync dot shown only while sync needs attention.
// Active when account Settings are open, or its menu (AccountMenu, which wraps it): the dot then
// steps aside, and the menu says the same in words at its top.
// `sync` is null while the open book's state is not known here (account.syncOf): no dot then.
const props = defineProps<{
  initials: string
  active: boolean
  sync: 'local' | 'synced' | 'waiting' | 'offline' | 'connecting' | 'full' | 'gone' | null
  waiting?: number
  /** Its menu is open (AccountMenu). */
  expanded?: boolean
}>()
const { t } = useI18n()
const encryption = useEncryptionStore()
const syncLabel = computed(() => {
  if (!props.sync) return ''
  const state = t(`shell.sync.${props.sync}`, { n: props.waiting ?? 0 })
  // An end-to-end encrypted book says so with its sync state (docs/sync/e2e.md).
  return encryption.inSealedBook ? t('shell.sync.sealed', { state }) : state
})
const healthy = computed(() => !props.sync || props.sync === 'synced' || props.sync === 'local')

// A change Shiro Cloud did not keep (the writer's role does not reach that part): said once, so
// the writer never believes it saved (never lose a file).
const cloud = useBackend().cloud ?? null
const notices = useNoticesStore()
watch(
  () => cloud?.state.refused?.at,
  (at) => {
    if (at)
      notices.say({ text: t('shell.sync.refused'), colour: 'vermilion', key: 'refused', ms: 12000 })
  },
)
</script>

<template>
  <div class="slot">
    <button
      type="button"
      class="account"
      :class="{ on: active }"
      :aria-label="syncLabel ? `${t('shell.account')}. ${syncLabel}` : t('shell.account')"
      :title="t('shell.account')"
      :aria-current="active && !expanded ? 'page' : undefined"
      aria-haspopup="dialog"
      :aria-expanded="expanded"
      data-testid="account-button"
    >
      <span class="face">
        <AccountFace />
      </span>
      <span v-if="!active && !healthy" class="dot" :class="sync" :title="syncLabel" />
    </button>
  </div>
</template>

<style scoped>
.slot {
  align-self: stretch;
  display: flex;
  justify-content: flex-end;
}
.account {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 62px;
  height: 52px;
  padding: 0 6px 0 0;
  border: 0;
  background: transparent;
}
.face {
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--sheet);
  color: var(--ink);
  box-shadow: var(--shadow-card);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 1;
}
.dot {
  position: absolute;
  right: 12px;
  bottom: 7px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  box-shadow: 0 0 0 2px var(--desk);
}
.dot.waiting,
.dot.connecting {
  background: var(--warning);
}
.dot.full,
.dot.gone {
  background: var(--danger);
}
.dot.offline {
  background: var(--ink-faint);
}
.account.on .face {
  width: 34px;
  height: 34px;
  background: var(--ink);
  color: var(--on-ink);
  box-shadow: none;
}

/* The rail on the right: the face keeps to the rail's left edge, mirrored. */
:root[data-rail='right'] .slot {
  justify-content: flex-start;
}
:root[data-rail='right'] .account {
  padding: 0 0 0 6px;
}
</style>
