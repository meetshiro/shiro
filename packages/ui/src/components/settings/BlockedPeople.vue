<script setup lang="ts">
import type { BlockedPerson, BlockWho } from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountStore } from '../../stores/account'
import { useBlocksStore } from '../../stores/blocks'

// Settings › Privacy: the people this account blocked, with the way back. Someone can be blocked
// here too, by their address or by a reading link they sent, for whoever never comes up in Shiro
// with a Block of their own (an email, a reading page).
const { t, d, locale } = useI18n()
const account = useAccountStore()
const blocks = useBlocksStore()
void blocks.load()

const busy = ref<string | null>(null)
const error = ref<string | null>(null)
const line = (b: BlockedPerson) =>
  [
    b.email ?? '',
    b.penName ? t('blocking.penName') : '',
    b.projects?.length
      ? t('blocking.inProjects', {
          titles: new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(
            b.projects.map((p) => p.title),
          ),
        })
      : '',
    t('blocking.since', { date: d(new Date(b.createdAt), 'short') }),
  ]
    .filter(Boolean)
    .join(' · ')

async function unblock(b: BlockedPerson) {
  busy.value = b.id
  error.value = null
  try {
    await blocks.unblock(b.id)
    // An invite of theirs that has not expired is back on Home.
    void account.loadInvites()
  } catch {
    error.value = t('blocking.errors.unblock')
  } finally {
    busy.value = null
  }
}

const typed = ref('')
const who = computed<BlockWho | null>(() => {
  const v = typed.value.trim()
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { email: v }
  return /(?:^|\/)(?:r|d)\/[\w-]+/.test(v) ? { review: v } : null
})
function add() {
  error.value = null
  if (!who.value) {
    error.value = t('blocking.errors.email')
    return
  }
  const link = 'review' in who.value
  blocks.ask({
    name: link ? t('blocking.linkAuthor') : typed.value.trim(),
    who: who.value,
    after: () => (typed.value = ''),
  })
}
</script>

<template>
  <section class="shiro-island" data-testid="blocked-people">
    <h3 class="t-section-title">{{ t('blocking.title') }}</h3>
    <p class="hint">{{ t('blocking.hint') }}</p>
    <p v-if="blocks.failed && !blocks.list.length" class="hint" role="status">
      {{ t('blocking.errors.load') }}
    </p>
    <p v-else-if="!blocks.list.length" class="hint">{{ t('blocking.none') }}</p>
    <div v-for="b in blocks.list" :key="b.id" class="row" data-testid="blocked-person">
      <div>
        <b>{{ b.name || b.email }}</b>
        <small>{{ line(b) }}</small>
      </div>
      <button
        type="button"
        class="action"
        :disabled="busy === b.id"
        :aria-label="t('blocking.unblockName', { name: b.name || b.email || '' })"
        @click="unblock(b)"
      >
        {{ t('blocking.unblock') }}
      </button>
    </div>
    <form class="add" novalidate @submit.prevent="add">
      <label>
        {{ t('blocking.add') }}
        <input
          v-model="typed"
          class="shiro-input"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          data-testid="block-add"
        />
      </label>
      <button type="submit" class="action" :disabled="!typed.trim()">
        {{ t('blocking.block') }}
      </button>
    </form>
    <p v-if="error" class="err" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.hint {
  margin: 4px 0 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.row > div {
  min-width: 0;
  overflow-wrap: anywhere;
}
.add {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
  margin-top: 8px;
}
.add label {
  display: flex;
  flex: 1 1 220px;
  flex-direction: column;
  gap: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.err {
  margin: 8px 0 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
