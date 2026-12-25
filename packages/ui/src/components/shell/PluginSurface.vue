<script setup lang="ts">
import {
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
} from 'reka-ui'
import { needsReview } from '@shiro/sdk'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePluginsStore } from '../../stores/plugins'
import { impliedBeyond, layerCounts, permissionLabels } from '../plugins/summary'

// What plugins show the writer: their short messages, bottom right, the question when one asks
// to reach a host (once per host and session), and the question when something outside Shiro
// (`shiro plugin dev` through the local API) sends a plugin to install. Running the store here
// starts the plugins that are on in the open project.
const { t, locale } = useI18n()
const plugins = usePluginsStore()
const open = computed({
  get: () => !!plugins.asking,
  set: (v: boolean) => {
    if (!v) plugins.asking?.answer(false)
  },
})

// A plugin sent from outside: installed only on Install, here, with what it asks for in sight.
// Closing the dialog any other way is a no.
const installOpen = computed({
  get: () => !!plugins.installAsk,
  set: (v: boolean) => {
    if (!v) void plugins.installAsk?.answer(false)
  },
})
const sent = computed(() => {
  const a = plugins.installAsk
  if (!a) return null
  const m = a.pkg.manifest
  return {
    name: (locale.value === 'fr' && m.nameFr) || m.name,
    layers: layerCounts(m, t),
    permissions: permissionLabels(m.permissions, t),
    implied: impliedBeyond(m, a.pkg.files).map((p) => permissionLabels([p], t)[0]!),
    hosts: m.hosts ?? [],
    code: needsReview(m),
  }
})
</script>

<template>
  <div v-if="plugins.messages.length" class="messages" :aria-label="t('settings.plugins.messages')">
    <p
      v-for="m in plugins.messages"
      :key="m.id"
      class="message"
      role="status"
      data-testid="plugin-message"
    >
      <b>{{ m.plugin }}</b> {{ m.text }}
    </p>
  </div>
  <AlertDialogRoot v-model:open="open">
    <AlertDialogPortal>
      <AlertDialogOverlay class="shiro-overlay" />
      <AlertDialogContent v-if="plugins.asking" class="shiro-dialog">
        <AlertDialogTitle class="shiro-dialog-title">
          {{
            t('settings.plugins.allow', {
              plugin: plugins.asking.plugin,
              host: plugins.asking.host,
            })
          }}
        </AlertDialogTitle>
        <AlertDialogDescription class="msg">{{
          t('settings.plugins.allowHint')
        }}</AlertDialogDescription>
        <div class="shiro-dialog-actions">
          <AlertDialogCancel class="shiro-button" @click="plugins.asking?.answer(false)">
            {{ t('settings.plugins.allowNo') }}
          </AlertDialogCancel>
          <AlertDialogAction class="shiro-button primary" @click="plugins.asking?.answer(true)">
            {{ t('settings.plugins.allowYes') }}
          </AlertDialogAction>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
  <AlertDialogRoot v-model:open="installOpen">
    <AlertDialogPortal>
      <AlertDialogOverlay class="shiro-overlay" />
      <AlertDialogContent
        v-if="plugins.installAsk && sent"
        class="shiro-dialog"
        data-testid="plugin-install-ask"
      >
        <AlertDialogTitle class="shiro-dialog-title">
          {{ t('settings.plugins.confirm', { name: sent.name }) }}
        </AlertDialogTitle>
        <AlertDialogDescription class="msg">
          {{ t('settings.plugins.outside.asks', { agent: plugins.installAsk.from }) }}
        </AlertDialogDescription>
        <p v-if="plugins.installAsk.replaces" class="msg">
          {{ t('settings.plugins.outside.replaces', { name: plugins.installAsk.replaces }) }}
        </p>
        <p v-if="sent.layers.length" class="msg">
          {{ t('settings.plugins.brings', { layers: sent.layers.join(', ') }) }}
        </p>
        <p class="msg">{{ t('settings.plugins.confirmHint') }}</p>
        <ul class="perms">
          <template
            v-if="plugins.installAsk.pkg.manifest.permissions.length || !sent.implied.length"
          >
            <li v-for="p in sent.permissions" :key="p">{{ p }}</li>
          </template>
          <li v-for="p in sent.implied" :key="`implied-${p}`">
            {{ t('settings.plugins.implied', { what: p }) }}
          </li>
          <li v-if="sent.hosts.length">
            {{ t('settings.plugins.hosts', { hosts: sent.hosts.join(', ') }) }}
          </li>
        </ul>
        <p class="warn">
          {{ sent.code ? t('settings.plugins.unreviewedCode') : t('settings.plugins.unreviewed') }}
        </p>
        <div class="shiro-dialog-actions">
          <AlertDialogCancel class="shiro-button" @click="plugins.installAsk?.answer(false)">
            {{ t('scene.cancel') }}
          </AlertDialogCancel>
          <AlertDialogAction
            class="shiro-button primary"
            data-testid="plugin-install-ask-install"
            @click="plugins.installAsk?.answer(true)"
          >
            {{ t('settings.plugins.install') }}
          </AlertDialogAction>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>

<style scoped>
.messages {
  position: fixed;
  /* The tips' corner (--corner-*, base.css). */
  right: var(--corner-right);
  bottom: var(--corner-bottom);
  z-index: 60;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: min(360px, calc(100 * var(--vw) - 32px));
  pointer-events: none;
}
.message {
  margin: 0;
  padding: 10px 14px;
  border-radius: var(--radius-lg);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-body);
  box-shadow: var(--shadow-card);
}
.message b {
  font-weight: 600;
}
.msg {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.perms {
  margin: 0 0 var(--space-3);
  padding-left: 18px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.warn {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
