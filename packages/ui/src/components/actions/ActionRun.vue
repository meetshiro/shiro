<script setup lang="ts">
import { langOf } from '@shiro/core'
import ShiroSelect from '../base/ShiroSelect.vue'
import { actionTitle, type Scope } from '@shiro/ai'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionsStore } from '../../stores/actions'
import ActionForm from '../write/ActionForm.vue'

// An action's form, and its scope when it has several, before it runs (plugins spec section
// 5.1): from the Analyze menu, a Board card, Cmd+K or the chat.
const { t, locale } = useI18n()
const actions = useActionsStore()
const ask = computed(() => actions.asking)
const form = ref<Record<string, unknown>>({})
const scope = ref<Scope>('scene')
watch(ask, (a) => {
  if (!a) return
  form.value = Object.fromEntries(
    a.action.form.filter((f) => f.default !== undefined).map((f) => [f.id, f.default]),
  )
  scope.value = a.scope ?? a.action.input.scope
})
const scopes = computed(() => (ask.value?.action.input.scopes ?? []).filter((s) => s !== 'cursor'))
function close() {
  actions.asking = null
}
async function run() {
  const a = ask.value
  if (!a) return
  close()
  if (a.scenes) await actions.runOnScenes(a.action, a.scenes, { form: form.value })
  else await actions.runScoped(a.action, { place: a.place, form: form.value, scope: scope.value })
}
</script>

<template>
  <DialogRoot :open="!!ask" @update:open="(o) => !o && close()">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent v-if="ask" class="shiro-dialog" data-testid="action-run">
        <DialogTitle class="shiro-dialog-title">
          {{ actionTitle(ask.action, langOf(locale)) }}
        </DialogTitle>
        <form class="body" @submit.prevent="run">
          <p v-if="ask.scenes" class="scenes">
            {{ t('board.onScenes', { n: ask.scenes.length }) }}
          </p>
          <label v-else-if="scopes.length > 1" class="shiro-field">
            {{ t('inline.scopeLabel') }}
            <ShiroSelect v-model="scope">
              <option v-for="s in scopes" :key="s" :value="s">{{ t(`inline.scopes.${s}`) }}</option>
            </ShiroSelect>
          </label>
          <ActionForm v-model="form" :action="ask.action" />
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button" @click="close">
              {{ t('scene.cancel') }}
            </button>
            <button type="submit" class="shiro-button primary">{{ t('inline.run') }}</button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.scenes {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
</style>
