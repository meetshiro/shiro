<script setup lang="ts">
import type { DraftCheck } from '@shiro/ai'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNextScenesStore } from '../../stores/nextScenes'
import { useWorkspaceStore } from '../../stores/workspace'
import AiMark from '../base/AiMark.vue'
import { sceneWords, whyFailed } from './draftStop'

// The whole draft, looked over before Write (docs/start-with-ai, "The first draft", pick 6A): its
// words chapter by chapter, and what the chapter checks found, each with Write again to fix it.
// The drafts go into the book as it opens in Write; nothing here waits to be kept.
const { t, n } = useI18n()
const next = useNextScenesStore()
const workspace = useWorkspaceStore()

const chapters = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return []
  const out: { id: string; title: string; scenes: number; words: number }[] = []
  for (const s of v.scenes()) {
    const ch = v.chapterOf(s.id)
    const id = ch?.id ?? ''
    let row = out.find((r) => r.id === id)
    if (!row) out.push((row = { id, title: ch?.title ?? '', scenes: 0, words: 0 }))
    row.scenes++
    row.words += sceneWords(v, next.drafts, s.id)
  }
  return out
})
const total = computed(() => chapters.value.reduce((w, c) => w + c.words, 0))
const most = computed(() => Math.max(1, ...chapters.value.map((c) => c.words)))

/** A check as the card says it: the plan's own in the writer's words, the chapter check's as found. */
function checkText(k: DraftCheck) {
  if (k.id.startsWith('plant-')) return t('start.draftPage.unplanted', { what: k.message })
  if (k.id.startsWith('pay-')) return t('start.draftPage.unpaid', { what: k.message })
  return k.message
}
const findings = computed(() => {
  void workspace.version
  const v = workspace.vault
  return Object.entries(next.ledger.checks ?? {}).flatMap(([id, ks]) =>
    ks.map((k) => ({ id, scene: v?.node(id)?.title ?? '', k })),
  )
})
</script>

<template>
  <div class="review" data-testid="draft-review">
    <section class="part">
      <h3 class="kicker">{{ t('start.flow.review.words') }}</h3>
      <p class="total">{{ t('start.draftPage.words', { n: n(total) }, total) }}</p>
      <ul class="chapters">
        <li v-for="c in chapters" :key="c.id" class="chapter">
          <span class="name">{{ c.title || t('start.flow.review.loose') }}</span>
          <span class="bar" aria-hidden="true"
            ><span :style="{ width: `${(c.words / most) * 100}%` }"
          /></span>
          <span class="count">{{ t('start.draftPage.words', { n: n(c.words) }, c.words) }}</span>
        </li>
      </ul>
    </section>
    <section class="part">
      <h3 class="kicker">{{ t('start.draftPage.checks') }}</h3>
      <p v-if="!findings.length" class="none">{{ t('start.flow.review.none') }}</p>
      <ul v-else class="findings">
        <li
          v-for="f in findings"
          :key="`${f.id}-${f.k.id}`"
          class="finding"
          data-testid="draft-check"
        >
          <span class="scene">{{ f.scene }}</span>
          <span class="message">{{ checkText(f.k) }}</span>
          <button
            type="button"
            class="fix"
            data-testid="draft-fix"
            :disabled="next.fixing.includes(f.id)"
            @click="next.fix(f.id, f.k)"
          >
            <AiMark :size="12" :busy="next.fixing.includes(f.id)" />{{ t('start.draftPage.fix') }}
          </button>
          <p
            v-if="next.fixFailed[f.id]"
            class="fix-failed"
            role="alert"
            data-testid="draft-fix-failed"
          >
            {{ whyFailed(t, next.fixFailed[f.id]!) || t('shiro.errors.other') }}
          </p>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.review {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  width: min(980px, 100% - var(--gutter, var(--space-6)) * 2);
  margin-inline: auto;
  overflow-y: auto;
}
.part {
  padding: var(--space-2) var(--space-5) var(--space-5) 0;
}
.part + .part {
  padding: var(--space-2) 0 var(--space-5) var(--space-5);
  border-left: 1px solid var(--line);
}
.kicker {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-caption);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.total {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-heading);
  color: var(--ink);
}
.chapters,
.findings {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.chapter {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto;
  gap: var(--space-3);
  align-items: center;
  font: var(--type-ui-body);
  color: var(--ink);
}
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bar {
  height: 4px;
  border-radius: 2px;
  background: var(--line);
  overflow: hidden;
}
.bar > span {
  display: block;
  height: 100%;
  background: var(--ai);
}
.count {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.none {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.finding {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--line);
}
.scene {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.message {
  font: var(--type-ui-body);
  color: var(--ink);
}
.fix {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ai);
  cursor: pointer;
}
.fix-failed {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
.fix:disabled {
  opacity: 0.6;
  cursor: default;
}
@media (max-width: 760px) {
  .review {
    grid-template-columns: 1fr;
  }
  .part,
  .part + .part {
    padding: var(--space-2) 0 var(--space-4);
    border-left: 0;
  }
}
</style>
