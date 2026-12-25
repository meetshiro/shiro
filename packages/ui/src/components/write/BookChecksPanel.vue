<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useShiroStore } from '../../stores/shiro'
import { useBookFindings } from '../../composables/useBookFindings'
import { useStoryStore } from '../../stores/story'
import { useWorkspaceStore } from '../../stores/workspace'

// Checks, a part of the book's panel: what World › Checks found in this book and is still open,
// most serious first, each with the scenes it points at. A passage opens in the text; Dismiss
// holds as it does in World. Turning checks on and off stays in World.
const emit = defineEmits<{ passage: [scene: string, quote: string]; open: [scene: string] }>()
const { t } = useI18n()
const story = useStoryStore()
const shiro = useShiroStore()
const workspace = useWorkspaceStore()
const router = useRouter()

const { here, findings } = useBookFindings()

function go(p: { scene: string; quote?: string }) {
  if (p.quote) emit('passage', p.scene, p.quote)
  else emit('open', p.scene)
}
function all() {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'world' },
    query: { view: 'continuity' },
  })
}
</script>

<template>
  <div class="book-checks" data-testid="book-checks">
    <p v-if="!findings.length" class="muted">{{ t('bookPage.checks.none') }}</p>
    <ul v-else class="list">
      <li
        v-for="f in findings"
        :key="f.id"
        class="finding"
        :class="f.severity"
        data-testid="book-finding"
      >
        <span class="sr-only">{{ t(`world.continuity.severities.${f.severity}`) }}: </span>
        <span class="msg">{{ f.message }}</span>
        <span class="where">
          <button
            v-for="p in f.passages.filter((x) => here.has(x.scene))"
            :key="p.scene + (p.quote ?? '')"
            type="button"
            class="link"
            @click="go(p)"
          >
            {{ p.title || t('write.untitled') }}
          </button>
          <button
            type="button"
            class="link quiet"
            @click="story.dismiss(f.id, shiro.book()?.hooks?.writer?.())"
          >
            {{ t('bookPage.checks.dismiss') }}
          </button>
        </span>
      </li>
    </ul>
    <button type="button" class="shiro-button" @click="all">{{ t('bookPage.checks.all') }}</button>
  </div>
</template>

<style scoped>
.book-checks {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  font: var(--type-ui-body);
}
.book-checks > .shiro-button {
  align-self: flex-start;
}
.muted {
  margin: 0;
  color: var(--ink-muted);
}
.list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.finding {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-left: 9px;
  border-left: 3px solid var(--line-strong);
}
.finding.error {
  border-left-color: var(--danger);
}
.finding.warning {
  border-left-color: var(--warning);
}
.where {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
}
.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  text-align: start;
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
  cursor: pointer;
}
.link:hover {
  color: var(--ink);
}
.link.quiet {
  text-decoration: none;
  color: var(--ink-faint);
}
.link:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
