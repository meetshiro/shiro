<script setup lang="ts">
import { Users } from 'lucide-vue-next'
import type { InviteForMe } from '@shiro/core'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountStore } from '../../stores/account'
import { useBlocksStore } from '../../stores/blocks'

// Home: invites waiting for this account, above the projects, each with its role. Accepting opens
// the shared project; it then sits in the list with the writer's own.
const emit = defineEmits<{ open: [id: string] }>()
const { t } = useI18n()
const account = useAccountStore()
const blocks = useBlocksStore()
const busy = ref<string | null>(null)
const failed = ref<string | null>(null)

// Again on signing in or out: Home stays open behind You while the writer signs in there.
watch(
  () => account.account?.id,
  () => void account.restore().then(() => account.loadInvites()),
  { immediate: true },
)

async function answer(id: string, accept: boolean) {
  busy.value = id
  failed.value = null
  try {
    const opened = await account.answerInvite(id, accept)
    if (opened) emit('open', opened)
  } catch {
    failed.value = id
  } finally {
    busy.value = null
  }
}

/** Blocking whoever sent it: this invite goes, and no other of theirs comes. */
const block = (i: InviteForMe) =>
  blocks.ask({
    name: i.from.name || i.from.email,
    who: { invite: i.id },
    after: () => account.loadInvites(),
  })
</script>

<template>
  <section v-if="account.invites.length" class="invites" :aria-label="t('home.invites.title')">
    <div v-for="i in account.invites" :key="i.id" class="invite" data-testid="invite">
      <Users :size="20" :stroke-width="1.8" aria-hidden="true" />
      <div class="what">
        <b>{{
          t(`home.invites.lines.${i.role ?? 'coauthor'}`, {
            name: i.from.name || i.from.email,
            title: i.project.title,
          })
        }}</b>
        <small>{{ t(`home.invites.hints.${i.role ?? 'coauthor'}`) }}</small>
        <small v-if="i.chapters && Object.keys(i.chapters).length">{{
          t('home.invites.chapters')
        }}</small>
        <small v-if="failed === i.id" class="err" role="alert">{{
          t('home.invites.failed')
        }}</small>
      </div>
      <button
        type="button"
        class="btn"
        :disabled="busy === i.id"
        :aria-label="t('blocking.blockName', { name: i.from.name || i.from.email })"
        data-testid="invite-block"
        @click="block(i)"
      >
        {{ t('blocking.block') }}
      </button>
      <button type="button" class="btn" :disabled="busy === i.id" @click="answer(i.id, false)">
        {{ t('home.invites.decline') }}
      </button>
      <button
        type="button"
        class="btn primary"
        :disabled="busy === i.id"
        @click="answer(i.id, true)"
      >
        {{ t('home.invites.accept') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.invites {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.invite {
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
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.what small {
  display: block;
  font: var(--type-ui-meta);
}
.err {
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
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
@media (max-width: 640px) {
  .invite {
    flex-wrap: wrap;
  }
  .what {
    flex-basis: calc(100% - 34px);
  }
}
.btn:disabled {
  opacity: 0.5;
}
</style>
