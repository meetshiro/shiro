<script setup lang="ts">
import { computed, h, type FunctionalComponent } from 'vue'
import { chatBlocks, type MdBlock, type MdLine, type MdSpan } from '../../chatMarkdown'

// A reply's text as Markdown: paragraphs, headings, lists, quotes, code and tables, with bold,
// italic and links. Built from elements, never from HTML. While the reply streams, the text in a
// fresh stretch soaks in, as the plain paragraphs did; the `end` slot follows the last word.
// Every text the model writes into the chat goes through here (replies, the final review,
// checkpoint recaps, ideas, questions, summaries), so none of them shows raw `**` or `- `.
// `quiet` sets it in the muted ink the cards use for secondary text.
const props = withDefaults(
  defineProps<{
    text: string
    stretches?: { id: number; from: number; to: number; fresh: boolean }[]
    quiet?: boolean
  }>(),
  { stretches: () => [], quiet: false },
)
defineSlots<{ end(): unknown }>()

const blocks = computed(() => chatBlocks(props.text))

/** The span cut where stretches meet, so each piece soaks in with its own stretch. */
function pieces(s: MdSpan) {
  const list = props.stretches.filter((x) => x.to > s.from && x.from < s.to)
  if (!list.length)
    return [{ key: s.from, at: s.from, text: props.text.slice(s.from, s.to), fresh: false }]
  return list.map((x) => ({
    key: x.id,
    at: Math.max(x.from, s.from),
    text: props.text.slice(Math.max(x.from, s.from), Math.min(x.to, s.to)),
    fresh: x.fresh,
  }))
}

function spanTag(s: MdSpan) {
  if (s.href) return 'a'
  if (s.code) return 'code'
  if (s.b) return 'strong'
  if (s.i) return 'em'
  if (s.s) return 's'
  return 'span'
}

const Line: FunctionalComponent<{ line: MdLine }> = (p) =>
  p.line.map((s) =>
    h(
      spanTag(s),
      {
        key: s.from,
        class: { b: s.b, i: s.i, s: s.s, code: s.code },
        ...(s.href ? { href: s.href, target: '_blank', rel: 'noopener noreferrer' } : {}),
      },
      // Each piece says where it sits in the reply, so the words read aloud can be marked on it.
      pieces(s).map((x) =>
        h('span', { key: x.key, class: { fresh: x.fresh }, 'data-at': x.at }, x.text),
      ),
    ),
  )

/** The lines of a block, for the ones that hold lines. */
function linesOf(b: MdBlock): MdLine[] {
  return 'lines' in b ? b.lines : []
}
const lastBlock = computed(() => blocks.value.length - 1)
</script>

<template>
  <div class="chat-text" :class="{ quiet }">
    <template v-for="(b, bi) in blocks" :key="b.from">
      <hr v-if="b.kind === 'hr'" />
      <ul v-else-if="b.kind === 'ul'">
        <!-- prettier-ignore -->
        <li v-for="(it, ii) in b.items" :key="it.from" :style="{ marginInlineStart: `${it.depth * 18}px` }"><template v-for="(l, li) in it.lines" :key="li"><br v-if="li" /><Line :line="l" /></template><slot v-if="bi === lastBlock && ii === b.items.length - 1" name="end" /></li>
      </ul>
      <ol v-else-if="b.kind === 'ol'" :start="b.items[0]?.n">
        <!-- prettier-ignore -->
        <li v-for="(it, ii) in b.items" :key="it.from" :value="it.depth ? undefined : it.n" :style="{ marginInlineStart: `${it.depth * 18}px` }"><template v-for="(l, li) in it.lines" :key="li"><br v-if="li" /><Line :line="l" /></template><slot v-if="bi === lastBlock && ii === b.items.length - 1" name="end" /></li>
      </ol>
      <div v-else-if="b.kind === 'table'" class="table">
        <table>
          <thead>
            <tr>
              <th v-for="(c, ci) in b.head" :key="ci"><Line :line="c" /></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(r, ri) in b.rows" :key="ri">
              <td v-for="(c, ci) in r" :key="ci"><Line :line="c" /></td>
            </tr>
          </tbody>
        </table>
        <slot v-if="bi === lastBlock" name="end" />
      </div>
      <!-- prettier-ignore -->
      <component :is="b.kind === 'h' ? (b.level <= 2 ? 'h3' : 'h4') : b.kind === 'quote' ? 'blockquote' : b.kind === 'code' ? 'pre' : 'p'" v-else><template v-for="(l, li) in linesOf(b)" :key="li"><br v-if="li" /><Line :line="l" /></template><slot v-if="bi === lastBlock" name="end" /></component>
    </template>
  </div>
</template>

<style scoped>
.chat-text {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font: var(--type-chat);
  color: var(--ink);
}
.chat-text.quiet {
  color: var(--ink-muted);
}
.chat-text > * {
  margin: 0;
}
p,
li,
blockquote {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
h3,
h4 {
  margin: 4px 0 0;
  font: inherit;
  font-weight: 600;
}
ul,
ol {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-inline-start: 22px;
}
ul {
  list-style: disc;
}
ol {
  list-style: decimal;
}
li::marker {
  color: var(--ink-faint);
}
blockquote {
  padding-inline-start: 12px;
  border-inline-start: 2px solid var(--line);
  color: var(--ink-muted);
}
pre {
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--hover);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
code,
pre {
  font-family: var(--font-mono);
  font-size: 0.92em;
}
p code,
li code,
blockquote code,
td code,
th code,
h3 code,
h4 code {
  padding: 1px 4px;
  border-radius: var(--radius-sm);
  background: var(--hover);
}
.b {
  font-weight: 600;
}
.i {
  font-style: italic;
}
.s {
  text-decoration: line-through;
}
a {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: var(--ink-faint);
  text-underline-offset: 2px;
}
a:hover {
  text-decoration-color: currentColor;
}
hr {
  width: 100%;
  border: 0;
  border-top: 1px solid var(--line);
}
.table {
  overflow-x: auto;
}
table {
  border-collapse: collapse;
  font-size: 0.95em;
}
th,
td {
  padding: 4px 10px 4px 0;
  border-bottom: 1px solid var(--line);
  text-align: start;
  vertical-align: top;
}
th {
  font-weight: 600;
}
/* The same arrival as /continue on the sheet: each new stretch soaks in from a blur. */
.fresh {
  animation: soak 700ms ease-out both;
}
@keyframes soak {
  from {
    opacity: 0;
    filter: blur(3px);
  }
  to {
    opacity: 1;
    filter: blur(0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .fresh {
    animation: none;
  }
}
</style>
