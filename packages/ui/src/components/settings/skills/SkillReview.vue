<script setup lang="ts">
import ShiroSelect from '../../base/ShiroSelect.vue'
import { parseSkill } from '@shiro/ai'
import type { ListingStatus, ReviewAction, SkillListingDetail } from '@shiro/core'
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSkillsStore } from '../../../stores/skills'
import SkillPreview from './SkillPreview.vue'

// The admins' review queue: submissions the checks flagged and new versions of official skills
// first, then any status. Approve, make official, back to community, reject or remove.
const { t } = useI18n()
const skills = useSkillsStore()
const status = ref<ListingStatus>('pending')
const notes = ref<Record<string, string>>({})
const failed = ref(false)

async function load() {
  failed.value = false
  try {
    await skills.loadQueue(status.value)
  } catch {
    failed.value = true
  }
}
onMounted(load)
watch(status, load)

const STATUSES: ListingStatus[] = ['pending', 'community', 'official', 'rejected', 'removed']
function actions(l: SkillListingDetail): ReviewAction[] {
  if (l.status === 'removed') return []
  const out: ReviewAction[] = []
  if (l.status === 'pending' || l.pendingVersion) out.push('approve')
  if (l.status !== 'official' || l.pendingVersion) out.push('promote')
  if (l.status === 'official') out.push('demote')
  if (l.status === 'pending' || l.pendingVersion) out.push('reject')
  out.push('remove')
  return out
}
async function act(l: SkillListingDetail, a: ReviewAction, harm = false) {
  try {
    await skills.review(l.id, a, notes.value[l.id], harm)
  } catch {
    failed.value = true
  }
}
</script>

<template>
  <p class="intro">{{ t('settings.skills.review.intro') }}</p>
  <label class="show">
    {{ t('settings.skills.review.show') }}
    <ShiroSelect v-model="status">
      <option v-for="s in STATUSES" :key="s" :value="s">
        {{ t(`settings.skills.submit.status.${s}`) }}
      </option>
    </ShiroSelect>
  </label>
  <p v-if="failed" class="err" role="alert">{{ t('settings.skills.failed') }}</p>
  <p v-else-if="!skills.queue.length" class="none">{{ t('settings.skills.review.empty') }}</p>
  <section
    v-for="l in skills.queue"
    :key="l.id"
    class="item"
    :aria-label="l.title"
    data-testid="review-item"
  >
    <small class="meta">
      {{
        t('settings.skills.gallery.by', {
          author: l.author.name ?? t('settings.skills.gallery.unnamed'),
        })
      }}
      · {{ t(`settings.skills.submit.status.${l.status}`) }}
      ·
      {{
        l.pendingVersion
          ? t('settings.skills.submit.pendingVersion', { n: l.pendingVersion })
          : t('settings.skills.submit.version', { n: l.version })
      }}
      · {{ t('settings.skills.review.reports', l.reports ?? 0) }}
    </small>
    <SkillPreview
      v-if="parseSkill(l.text, 'account', l.files)"
      :skill="parseSkill(l.text, 'account', l.files)!"
      :problems="l.problems as never"
      :files="Object.keys(l.files)"
    />
    <p v-if="l.note" class="note">{{ l.note }}</p>
    <label class="shiro-field">
      {{ t('settings.skills.review.note') }}
      <input v-model="notes[l.id]" class="shiro-input" />
    </label>
    <div class="actions">
      <button
        v-for="a in actions(l)"
        :key="a"
        type="button"
        class="action"
        :class="{ danger: a === 'remove' || a === 'reject', primary: a === 'approve' }"
        @click="act(l, a)"
      >
        {{ t(`settings.skills.review.${a}`) }}
      </button>
      <button
        v-if="l.type === 'plugin' && actions(l).includes('remove')"
        type="button"
        class="action danger"
        @click="act(l, 'remove', true)"
      >
        {{ t('settings.skills.review.removeHarm') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.intro,
.none {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.none {
  font: var(--type-ui-body);
}
.show {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.input {
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.item {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 0;
}
.meta,
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.action.primary {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
.err {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
