<script setup lang="ts">
import { langOf } from '@shiro/core'
import { authorOf, bookString, readPublish, type BookPage } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBookPages } from '../../composables/useBookPages'
import { useWorkspaceStore } from '../../stores/workspace'

// The pages Shiro makes at export, shown in the whole book where they print (docs/write/
// book-pages.md): each a leaf of its own with the page's name, what it will hold as far as the
// book's details say, and Edit in Details on hover. Nothing here is typed in; the pages the writer
// writes are in the text itself (ContinuousView). Front leaves follow the title page, back leaves
// follow the story.
const props = defineProps<{ side: 'front' | 'back' }>()
const { t } = useI18n()
const router = useRouter()
const workspace = useWorkspaceStore()
const pages = useBookPages()

const lang = computed(() => langOf(workspace.vault?.project.language))
const pub = computed(() => {
  void workspace.version
  const p = workspace.vault?.project
  return p ? readPublish(p) : {}
})
const who = computed(() => authorOf(pub.value, lang.value))
const leaves = computed(() => pages.pages.value[props.side].filter((p) => p.made && !p.off))
/** The book's chapter names, for the contents. */
const chapters = computed(() => {
  void workspace.version
  return workspace.vault?.outline().chapters.map((c) => c.title) ?? []
})

/** What the page will say, line by line, from what the book knows now. */
function lines(p: BookPage): string[] {
  const i = pub.value
  const w = who.value
  switch (p.kind) {
    case 'copyright': {
      const year = i.year?.trim() || String(new Date().getFullYear())
      const out: string[] = []
      if (w.copyright)
        out.push(
          bookString(lang.value, 'copyright', { year, author: w.copyright }),
          bookString(lang.value, 'rights'),
        )
      if (i.isbn) out.push(bookString(lang.value, 'isbn', { isbn: i.isbn }))
      if (i.publisher) out.push(bookString(lang.value, 'published', { publisher: i.publisher }))
      return out.length ? out : [t('pages.madeHint')]
    }
    case 'contents':
      return chapters.value.length ? chapters.value.slice(0, 12) : [t('pages.contentsEmpty')]
    case 'about':
      return w.bio ? [w.bio] : [t('pages.aboutEmpty')]
    case 'also-by':
      return w.alsoBy.length ? w.alsoBy : [t('pages.alsoByEmpty')]
    case 'teaser':
      return [t('pages.teaser')]
    case 'newsletter':
      return [w.newsletter?.url ?? t('pages.newsletter')]
    case 'reading-order':
      return [t('pages.readingOrder')]
    case 'notes':
      return [t('pages.notes')]
    case 'bibliography':
      return [t('pages.bibliography')]
    case 'index':
      return [t('pages.index')]
    default:
      return []
  }
}
const more = (p: BookPage) => p.kind === 'contents' && chapters.value.length > 12

function toDetails() {
  const id = workspace.currentId
  if (id)
    void router.push({
      name: 'lens',
      params: { projectId: id, lens: 'publish' },
      query: { section: 'details' },
    })
}
</script>

<template>
  <section
    v-for="p in leaves"
    :key="p.node.id"
    class="book-leaf"
    :class="[side, p.kind]"
    :data-leaf="p.node.id"
    data-testid="book-leaf"
  >
    <p class="made">{{ t('pages.made') }}</p>
    <h2 v-if="p.kind !== 'copyright'" class="leaf-title">{{ p.node.title }}</h2>
    <div class="leaf-text">
      <p v-for="(l, i) in lines(p)" :key="i">{{ l }}</p>
      <p v-if="more(p)">…</p>
    </div>
    <button type="button" class="details shiro-button quiet" @click="toDetails">
      {{ t('pages.editDetails') }}
    </button>
  </section>
</template>

<style scoped>
/* A page of its own, as tall as the sheet, as the title page is. */
.book-leaf {
  position: relative;
  min-height: var(--scene-min-height, calc(60 * var(--vh)));
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  padding: var(--space-8) var(--space-4);
  text-align: center;
  color: var(--ink-muted);
  border-top: 1px solid var(--line);
}
.made {
  margin: 0;
  font: var(--type-ui-label);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.leaf-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.4em;
  font-weight: 500;
  color: var(--ink);
}
.leaf-text {
  max-width: 32em;
  font-family: var(--font-serif);
  line-height: 1.6;
}
.leaf-text p {
  margin: 0 0 0.3em;
}
.copyright .leaf-text {
  font-size: 0.85em;
  align-self: flex-start;
  text-align: left;
  margin-top: auto;
}
.details {
  position: absolute;
  top: var(--space-4);
  right: var(--space-4);
  opacity: 0;
  transition: opacity var(--dur-fast) var(--ease);
}
.book-leaf:hover .details,
.details:focus-visible {
  opacity: 1;
}
</style>
