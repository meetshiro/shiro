<script setup lang="ts">
import { FREE_ALLOWANCE } from '@shiro/core'
import { MailCheck } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { useAccountStore } from '../../stores/account'
import ConfirmEmail from '../settings/ConfirmEmail.vue'

// Above the chat's message box while the address waits to be confirmed (pick 3A): the free
// credits come with it, so the code is typed right here, and what the writer asked is sent once
// it is confirmed (ShiroPanel). Not an error, said warmly, in place of "Choose a model".
defineProps<{
  /** There is a message waiting: it is sent once the address is confirmed. */
  send?: boolean
}>()
const { t, n } = useI18n()
const account = useAccountStore()
</script>

<template>
  <section class="confirm-note" role="status" data-testid="confirm-note">
    <MailCheck :size="16" :stroke-width="1.8" aria-hidden="true" />
    <div class="body">
      <b>{{ t('credit.confirm.title') }}</b>
      <p>
        {{
          t('credit.confirm.text', {
            n: n(FREE_ALLOWANCE),
            email: account.account?.email ?? '',
          })
        }}
      </p>
      <ConfirmEmail />
      <p v-if="send" class="after">{{ t('credit.confirm.after') }}</p>
    </div>
  </section>
</template>

<style scoped>
.confirm-note {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--ai) 8%, var(--sheet));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ai) 22%, transparent);
  color: var(--ink);
}
.confirm-note > svg {
  margin-top: 2px;
  color: var(--ai);
}
.body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
b {
  font: var(--type-ui-body-strong);
}
p {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-wrap: pretty;
}
.after {
  font-size: 12px;
  line-height: 17px;
}
</style>
