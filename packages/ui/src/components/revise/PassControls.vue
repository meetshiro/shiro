<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePassesStore } from '../../stores/passes'
import { usePluginsStore } from '../../stores/plugins'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'

// What a running pass can do, whatever the sheet shows: pause it, finish it, adjust it, and how much
// of its colours show. None of it depends on the scope of the view.
const { t, locale } = useI18n()
const passes = usePassesStore()
const plugins = usePluginsStore()
const ui = useUiStore()
const workspace = useWorkspaceStore()

const active = computed(() => passes.active)
const pluginName = (id: string) => {
  const p = [...plugins.installed, ...plugins.builtins].find((x) => x.manifest.id === id)
  if (!p) return id
  return locale.value === 'fr' && p.manifest.nameFr ? p.manifest.nameFr : p.manifest.name
}
const clearing = ref(false)
async function clear() {
  const p = active.value
  clearing.value = false
  if (p) await passes.clearColours(p.id)
}
</script>

<template>
  <div v-if="active" class="pass-controls" data-testid="pass-controls">
    <details class="more" data-testid="pass-manage">
      <summary>{{ t('revise.panel.manage') }}</summary>
      <div class="more-body">
        <div class="row">
          <button
            type="button"
            class="shiro-button"
            data-testid="pass-pause"
            @click="passes.pause()"
          >
            {{ t('revise.panel.pause') }}
          </button>
          <button type="button" class="shiro-button" @click="passes.finish(active.id)">
            {{ t('revise.panel.finish') }}
          </button>
          <button
            type="button"
            class="shiro-button"
            data-testid="pass-edit"
            @click="passes.starting = { template: active.id }"
          >
            {{ t('revise.list.adjust') }}
          </button>
        </div>
        <template v-if="active.plugins?.length">
          <p class="label">{{ t('revise.panel.plugins') }}</p>
          <p v-for="id in active.plugins" :key="id" class="plugin">{{ pluginName(id) }}</p>
        </template>
      </div>
    </details>

    <details class="more" data-testid="revision-colours">
      <summary>{{ t('revise.colours.title') }}</summary>
      <div class="more-body">
        <label v-for="k in ['all', 'current', 'hidden'] as const" :key="k" class="opt">
          <input
            type="radio"
            name="revision-colours"
            :checked="ui.revision.show === k"
            @change="ui.setRevision({ show: k })"
          />
          {{ t(`revise.colours.${k}`) }}
        </label>
        <label class="opt">
          <input
            type="checkbox"
            :checked="ui.revision.deletions"
            @change="ui.setRevision({ deletions: ($event.target as HTMLInputElement).checked })"
          />
          {{ t('revise.colours.deletions') }}
        </label>
        <label class="opt">
          <input
            type="checkbox"
            :checked="ui.revision.outside"
            @change="ui.setRevision({ outside: ($event.target as HTMLInputElement).checked })"
          />
          {{ t('revise.colours.outside') }}
        </label>
        <div class="row">
          <button
            v-if="active.snapshot && workspace.lastScene"
            type="button"
            class="shiro-button"
            @click="ui.run('compare-pass')"
          >
            {{ t('revise.colours.compare', { name: active.snapshot }) }}
          </button>
          <button type="button" class="shiro-button" @click="clearing = true">
            {{ t('revise.colours.clear', { name: active.name }) }}
          </button>
        </div>
      </div>
    </details>

    <ConfirmDialog
      v-model:open="clearing"
      :title="t('revise.colours.title')"
      :message="t('revise.clearConfirm', { name: active?.name ?? '' })"
      :action="t('revise.clearConfirmYes')"
      danger
      @confirm="clear"
    />
  </div>
</template>

<style scoped>
.pass-controls {
  flex: none;
}
.more summary {
  padding: var(--space-3) var(--space-4);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  cursor: pointer;
}
.more summary:hover {
  color: var(--ink);
}
.more-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0 var(--space-4) var(--space-3);
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.opt {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--type-ui-body);
}
.label {
  margin: 0;
  font: var(--type-ui-label);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.plugin {
  margin: 0;
  font: var(--type-ui-body);
}
summary:focus-visible,
button:focus-visible,
input:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
