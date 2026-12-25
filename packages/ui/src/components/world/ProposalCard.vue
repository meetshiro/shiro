<script setup lang="ts">
import type { WorldProposal } from '@shiro/core'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useWorldScanStore } from '../../stores/worldScan'
import { useWorkspaceStore } from '../../stores/workspace'

// One proposal from Scan for World: a new entry or new facts, the sentence it came from, and
// Accept, Edit or Reject. Editing changes the name and values before they are written.
const props = defineProps<{ proposal: WorldProposal }>()
const { t, te } = useI18n()
const scan = useWorldScanStore()
const workspace = useWorkspaceStore()
const router = useRouter()

const editing = ref(false)
const name = ref(props.proposal.name)
const fields = ref<Record<string, string>>({ ...props.proposal.fields })
const label = (k: string) => (te(`world.fields.${k}`) ? t(`world.fields.${k}`) : k)

function accept() {
  void scan.accept(
    props.proposal.id,
    editing.value
      ? { name: name.value.trim() || props.proposal.name, fields: fields.value }
      : undefined,
  )
}
function openScene() {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: props.proposal.scene },
  })
}
</script>

<template>
  <div class="proposal" data-testid="world-proposal">
    <div class="head">
      <span class="what">{{
        proposal.action === 'new'
          ? t('world.scan.new', { kind: t(`world.kind.${proposal.kind}`) })
          : t('world.scan.update')
      }}</span>
      <input
        v-if="editing && proposal.action === 'new'"
        v-model="name"
        class="name-input"
        :aria-label="t('world.scan.name')"
      />
      <b v-else class="name">{{ proposal.name }}</b>
    </div>
    <dl class="fields">
      <div v-for="(v, k) in proposal.fields" :key="k" class="row">
        <dt>{{ label(String(k)) }}</dt>
        <dd>
          <input v-if="editing" v-model="fields[k]" :aria-label="label(String(k))" />
          <template v-else>{{ v }}</template>
        </dd>
      </div>
    </dl>
    <p class="quote">
      <button type="button" class="link" @click="openScene">{{ proposal.sceneTitle }}</button>
      “{{ proposal.quote }}”
    </p>
    <div class="actions">
      <button type="button" class="shiro-button" @click="accept">
        {{ t('world.scan.accept') }}
      </button>
      <button v-if="!editing" type="button" class="link" @click="editing = true">
        {{ t('world.scan.edit') }}
      </button>
      <button type="button" class="link" @click="scan.reject(proposal.id)">
        {{ t('world.scan.reject') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.proposal {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border-left: 2px solid var(--ai);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.head {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.what {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.name {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.fields {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.row {
  display: grid;
  grid-template-columns: 140px 1fr;
  gap: 8px;
  font: var(--type-ui-body);
}
dt {
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
dd {
  margin: 0;
  color: var(--ink);
}
input {
  width: 100%;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.name-input {
  width: 240px;
}
.quote {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
</style>
