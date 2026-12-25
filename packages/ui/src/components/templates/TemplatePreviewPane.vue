<script setup lang="ts">
import type { BookStructure, PreviewNode, TemplatePreview } from '@shiro/core'
import { useI18n } from 'vue-i18n'
import StructureArt from '../structures/StructureArt.vue'

// What a book template will make, as the writer will find it (docs/templates, 3A 3B): the
// structure's arc with each part's share of the length, the outline, the cast, the notes and the
// labels. The template sheet and Save project as template both show it.
defineProps<{
  book: BookStructure | null
  parts: { name: string; words: number | null }[]
  preview: TemplatePreview | null
  /** The questions' picks that change the book, under the outline. */
  picked?: string[]
  /** A non-fiction book's entries are in Research, not the World. */
  research?: boolean
}>()
const { t, n } = useI18n()
/**
 * What a row says after its name: a scene's point of view and label; a chapter's beat (from its
 * first scene that starts one) and its scenes' point of view and label; nothing for a part.
 */
function notesOf(x: PreviewNode): string {
  if (x.kind === 'scene') return [x.pov, x.label].filter(Boolean).join(' · ')
  if (x.children.some((c) => c.kind === 'folder')) return ''
  const first = x.children[0]
  return [x.children.find((c) => c.beat)?.beat, first?.pov, first?.label]
    .filter(Boolean)
    .join(' · ')
}
</script>

<template>
  <section
    class="preview"
    data-testid="template-preview"
    :aria-label="t('templates.sheet.preview')"
  >
    <div v-if="book" class="arc">
      <StructureArt :structure="book" class="art" />
      <ol class="parts" data-testid="template-parts">
        <li v-for="p in parts" :key="p.name">
          <b>{{ p.name }}</b>
          <span v-if="p.words">{{ t('templates.sheet.partWords', { n: n(p.words / 1000) }) }}</span>
        </li>
      </ol>
    </div>

    <template v-if="preview">
      <div class="block">
        <span class="lbl">{{
          t('templates.sheet.outline', {
            chapters: t('templates.sheet.chapters', preview.chapters),
            scenes: t('templates.sheet.scenes', preview.scenes),
          })
        }}</span>
        <ul class="tree" data-testid="template-outline">
          <li v-for="(a, ai) in preview.outline" :key="ai">
            <span class="node" :class="a.kind"
              >{{ a.title }}<em v-if="notesOf(a)"> · {{ notesOf(a) }}</em></span
            >
            <ul v-if="a.children.length">
              <li v-for="(b, bi) in a.children" :key="bi">
                <span class="node" :class="b.kind"
                  >{{ b.title }}<em v-if="notesOf(b)"> · {{ notesOf(b) }}</em></span
                >
                <ul v-if="b.children.some((c) => c.kind === 'folder')">
                  <li v-for="(c, ci) in b.children" :key="ci">
                    <span class="node" :class="c.kind"
                      >{{ c.title }}<em v-if="notesOf(c)"> · {{ notesOf(c) }}</em></span
                    >
                  </li>
                </ul>
              </li>
            </ul>
          </li>
        </ul>
        <p v-if="picked?.length" class="hint">{{ picked!.join(' · ') }}</p>
      </div>

      <div v-if="preview.cast.length" class="block">
        <span class="lbl">{{ t(`templates.sheet.cast.${research ? 'research' : 'world'}`) }}</span>
        <ul class="cards" data-testid="template-cast">
          <li v-for="c in preview.cast" :key="c.name">
            <b>{{ c.name }}</b>
            <i v-if="c.prompts[0]">{{ c.prompts[0] }}</i>
          </li>
        </ul>
      </div>

      <div v-if="preview.notes.length" class="block">
        <span class="lbl">{{ t('templates.sheet.notesTitle') }}</span>
        <ul class="plain" data-testid="template-notes">
          <li v-for="x in preview.notes" :key="x">{{ x }}</li>
        </ul>
      </div>

      <div v-if="preview.templates?.length" class="block">
        <span class="lbl">{{ t('templates.sheet.templatesTitle') }}</span>
        <ul class="plain" data-testid="template-templates">
          <li v-for="x in preview.templates" :key="`${x.kind}:${x.id}`">
            {{ x.name }} <em>· {{ t(`templates.sheet.templateKind.${x.kind}`) }}</em>
          </li>
        </ul>
      </div>

      <div v-if="preview.labels.length" class="block">
        <span class="lbl">{{ t('templates.sheet.labelsTitle') }}</span>
        <div class="chips">
          <span v-for="l in preview.labels" :key="l.name" class="chip">
            <span class="dot" :style="{ background: `var(--label-${l.color})` }" />{{ l.name }}
          </span>
        </div>
      </div>
      <p class="hint">{{ t('templates.sheet.noText') }}</p>
    </template>
  </section>
</template>

<style scoped>
.preview {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.lbl {
  font: var(--type-ui-caption);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.arc {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.art {
  width: 100%;
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--sheet);
}
.parts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(88px, 1fr));
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.parts li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  background: var(--sheet);
  min-width: 0;
}
.parts b {
  font: var(--type-ui-meta);
  font-weight: 600;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.parts span {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tree,
.tree ul,
.plain,
.cards {
  margin: 0;
  padding: 0;
  list-style: none;
}
.tree ul {
  padding-left: 14px;
}
.node {
  display: block;
  padding: 2px 0;
  font: var(--type-ui-body);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.node.scene {
  color: var(--ink-muted);
}
.node em {
  font-style: normal;
  color: var(--ink-faint);
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 6px;
}
.cards li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  background: var(--sheet);
  min-width: 0;
}
.cards b {
  font: var(--type-ui-body);
  font-weight: 600;
}
.cards i {
  font-family: var(--font-serif);
  color: var(--ink-faint);
  overflow-wrap: anywhere;
}
.plain li {
  padding: 2px 0;
  font: var(--type-ui-body);
}
.plain em {
  font-style: normal;
  color: var(--ink-faint);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  font: var(--type-ui-meta);
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
</style>
