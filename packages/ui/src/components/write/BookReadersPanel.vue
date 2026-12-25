<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useCommentsStore } from '../../stores/comments'
import { useWorkspaceStore } from '../../stores/workspace'

// Readers, a part of the book's panel: the copies of this book out with readers (Publish ›
// Readers), each with its readers and their comments. Making a copy and following a beta round
// stay in Publish, one click away.
const { t, n } = useI18n()
const comments = useCommentsStore()
const workspace = useWorkspaceStore()
const router = useRouter()

const links = computed(() => comments.links.filter((l) => !l.revokedAt))

function publish() {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'publish' },
    query: { section: 'feedback' },
  })
}
</script>

<template>
  <div class="book-readers" data-testid="book-readers">
    <p v-if="!links.length" class="muted">{{ t('bookPage.readers.none') }}</p>
    <ul v-else class="list">
      <li v-for="l in links" :key="l.id">
        <button type="button" class="copy" data-testid="book-reader-copy" @click="publish">
          <span class="name">{{ l.title }}</span>
          <span class="line"
            >{{ t(`publish.review.kinds.${l.kind}`) }} ·
            {{ t('publish.review.readersCount', { n: n(l.readers) }, l.readers) }}
            <template v-if="l.comments">
              · {{ t('bookPage.readers.comments', { n: n(l.comments) }, l.comments) }}</template
            ></span
          >
        </button>
      </li>
    </ul>
    <button type="button" class="shiro-button" @click="publish">
      {{ links.length ? t('bookPage.readers.open') : t('bookPage.readers.send') }}
    </button>
  </div>
</template>

<style scoped>
.book-readers {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  font: var(--type-ui-body);
}
.book-readers > .shiro-button {
  align-self: flex-start;
}
.muted {
  margin: 0;
  color: var(--ink-muted);
}
.list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.copy {
  display: flex;
  flex-direction: column;
  width: calc(100% + 16px);
  margin: 0 -8px;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink);
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.copy:hover {
  background: var(--hover);
}
.copy:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.line {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
</style>
