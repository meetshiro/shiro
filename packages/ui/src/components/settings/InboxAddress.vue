<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountStore } from '../../stores/account'
import ConfirmDialog from '../base/ConfirmDialog.vue'

// Settings › Profile, Email to Inbox. The writer's private address on Shiro Cloud: what is sent
// or forwarded to it becomes an item of their Inbox. None until they ask; then the address with
// Copy, New address (the old one stops at once, so it asks first) and Turn off. Nothing is shown
// where Shiro Cloud takes no mail (an older server, a server of one's own).
const { t } = useI18n()
const account = useAccountStore()

const busy = ref(false)
const failed = ref(false)
const copied = ref(false)
const asking = ref<null | 'rotate' | 'off'>(null)

onMounted(() => void account.loadInboxAddress())
watch(
  () => account.account?.id,
  () => void account.loadInboxAddress(),
)

async function run(what: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  failed.value = false
  try {
    await what()
    asking.value = null
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}
const make = () => run(() => account.makeInboxAddress())
const confirm = () =>
  run(() => (asking.value === 'off' ? account.removeInboxAddress() : account.makeInboxAddress()))

async function copy() {
  if (!account.inboxAddress) return
  try {
    await navigator.clipboard.writeText(account.inboxAddress)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    // No clipboard here: the address is on the page, to select by hand.
  }
}
</script>

<template>
  <section
    v-if="account.inboxAddress !== undefined"
    class="shiro-island inbox-mail"
    data-testid="inbox-mail"
  >
    <div class="row">
      <div>
        <b>{{ t('settings.account.inboxMail.title') }}</b>
        <small>{{
          account.unconfirmed
            ? t('settings.account.inboxMail.unconfirmed')
            : t('settings.account.inboxMail.lede')
        }}</small>
      </div>
      <button
        v-if="!account.inboxAddress"
        type="button"
        class="action"
        :disabled="busy || account.unconfirmed"
        data-testid="inbox-mail-get"
        @click="make"
      >
        {{ t('settings.account.inboxMail.get') }}
      </button>
    </div>
    <template v-if="account.inboxAddress">
      <div class="row address">
        <code data-testid="inbox-mail-address">{{ account.inboxAddress }}</code>
        <span class="buttons">
          <button type="button" class="action" data-testid="inbox-mail-copy" @click="copy">
            {{
              copied ? t('settings.account.inboxMail.copied') : t('settings.account.inboxMail.copy')
            }}
          </button>
          <button
            type="button"
            class="action outline"
            :disabled="busy"
            data-testid="inbox-mail-rotate"
            @click="((failed = false), (asking = 'rotate'))"
          >
            {{ t('settings.account.inboxMail.rotate') }}
          </button>
          <button
            type="button"
            class="action outline"
            :disabled="busy"
            data-testid="inbox-mail-off"
            @click="((failed = false), (asking = 'off'))"
          >
            {{ t('settings.account.inboxMail.off') }}
          </button>
        </span>
      </div>
      <p class="how">{{ t('settings.account.inboxMail.how') }}</p>
    </template>
    <p v-if="failed && !asking" class="how" role="alert">
      {{ t('settings.account.inboxMail.failed') }}
    </p>

    <ConfirmDialog
      :open="!!asking"
      :title="
        asking === 'off'
          ? t('settings.account.inboxMail.offTitle')
          : t('settings.account.inboxMail.rotateTitle')
      "
      :message="
        asking === 'off'
          ? t('settings.account.inboxMail.offText')
          : t('settings.account.inboxMail.rotateText')
      "
      :action="
        asking === 'off'
          ? t('settings.account.inboxMail.off')
          : t('settings.account.inboxMail.rotate')
      "
      :cancel="t('settings.account.cancel')"
      :danger="asking === 'off'"
      :busy="busy"
      :error="failed ? t('settings.account.inboxMail.failed') : null"
      stay
      @update:open="(o: boolean) => !o && (asking = null)"
      @confirm="confirm"
    />
  </section>
</template>

<style scoped>
.inbox-mail small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.address {
  flex-wrap: wrap;
  gap: var(--space-3);
}
.address code {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  font: var(--type-ui-body);
  font-family: var(--font-mono);
  color: var(--ink);
  user-select: all;
}
.buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.how {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
