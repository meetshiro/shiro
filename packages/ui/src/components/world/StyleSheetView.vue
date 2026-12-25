<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import { readLexicon, sortLexicon, type StyleKind, type StyleRule } from '@shiro/core'
import { X } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'
import { useWorld } from '../../composables/useWorld'

// The style sheet: invented words, preferred spellings, capitals and names that must never change.
// It feeds the spellchecker and Shiro.
const { t } = useI18n()
const workspace = useWorkspaceStore()
const KINDS: StyleKind[] = ['invented', 'spelling', 'capitals', 'fixed']
const rules = computed(() => {
  void workspace.worldVersion
  return workspace.world?.style ?? []
})
// The words of each invented language, read-only here: they are edited in the language's entry.
const w = useWorld()
const SHOWN = 5
const opened = ref(new Set<string>())
const languages = computed(() => {
  void workspace.worldVersion
  return (workspace.world?.list('language') ?? [])
    .map((e) => ({ id: e.id, name: e.name, words: sortLexicon(readLexicon(e.data)) }))
    .filter((l) => l.words.length)
})
const word = ref('')
const kind = ref<StyleKind>('invented')
const note = ref('')

async function save(list: StyleRule[]) {
  await workspace.world?.saveStyle(list)
  workspace.touchWorld()
}
async function add() {
  const w = word.value.trim()
  if (!w) return
  await save([
    ...rules.value.filter((r) => r.word !== w),
    { word: w, kind: kind.value, ...(note.value.trim() ? { note: note.value.trim() } : {}) },
  ])
  word.value = note.value = ''
}
</script>

<template>
  <section class="style" :aria-label="t('world.style.title')">
    <h1 class="title">{{ t('world.style.title') }}</h1>
    <p class="intro">{{ t('world.style.intro') }}</p>
    <table>
      <thead>
        <tr>
          <th>{{ t('world.style.word') }}</th>
          <th>{{ t('world.style.kind') }}</th>
          <th>{{ t('world.style.note') }}</th>
          <th>
            <span class="sr-only">{{ t('world.style.remove', { word: '' }) }}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in rules" :key="r.word">
          <td class="word">{{ r.word }}</td>
          <td>{{ t(`world.style.kinds.${r.kind}`) }}</td>
          <td class="note">{{ r.note }}</td>
          <td>
            <button
              type="button"
              class="x"
              :aria-label="t('world.style.remove', { word: r.word })"
              @click="save(rules.filter((x) => x.word !== r.word))"
            >
              <X :size="14" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </td>
        </tr>
      </tbody>
      <tbody v-for="l in languages" :key="l.id" class="from" data-testid="style-language">
        <tr class="group">
          <td colspan="4">
            {{ t('world.style.fromLanguage', { name: l.name, n: l.words.length }, l.words.length) }}
            <button type="button" class="link" @click="w.openEntry(l.id)">
              {{ t('world.style.editIn', { name: l.name }) }}
            </button>
          </td>
        </tr>
        <tr v-for="x in opened.has(l.id) ? l.words : l.words.slice(0, SHOWN)" :key="x.word">
          <td class="word">{{ x.word }}</td>
          <td>
            {{
              x.loan
                ? t('world.style.wordInProse', { name: l.name })
                : t('world.style.wordOf', { name: l.name })
            }}
          </td>
          <td class="note">{{ x.meaning }}</td>
          <td />
        </tr>
        <tr v-if="!opened.has(l.id) && l.words.length > SHOWN">
          <td colspan="4">
            <button type="button" class="link" @click="opened = new Set([...opened, l.id])">
              {{
                t('world.style.moreWords', { n: l.words.length - SHOWN }, l.words.length - SHOWN)
              }}
            </button>
          </td>
        </tr>
      </tbody>
    </table>
    <form class="add" @submit.prevent="add">
      <input
        v-model="word"
        class="shiro-input"
        name="word"
        :aria-label="t('world.style.word')"
        :placeholder="t('world.style.word')"
      />
      <ShiroSelect v-model="kind" name="kind" :aria-label="t('world.style.kind')">
        <option v-for="k in KINDS" :key="k" :value="k">{{ t(`world.style.kinds.${k}`) }}</option>
      </ShiroSelect>
      <input
        v-model="note"
        class="shiro-input"
        name="note"
        :aria-label="t('world.style.note')"
        :placeholder="t('world.style.note')"
      />
      <button type="submit" class="shiro-button" :disabled="!word.trim()">
        {{ t('world.style.add') }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.style {
  width: 100%;
  max-width: 660px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.title {
  margin: 0;
  font: var(--type-display);
}
.intro {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
table {
  border-collapse: collapse;
  width: 100%;
}
th {
  text-align: left;
  padding: 6px 8px;
  font: var(--type-ui-body);
  color: var(--ink-faint);
  border-bottom: 1px solid var(--line);
}
td {
  padding: 8px;
  border-bottom: 1px solid var(--line);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
td.word {
  font: 400 18px/26px var(--font-serif);
  color: var(--ink);
}
.from td {
  color: var(--ink-faint);
}
.from td.word {
  color: var(--ink-muted);
}
.from .group td {
  padding-top: 20px;
  font: var(--type-ui-meta);
}
.from .link {
  margin-left: 8px;
}
.x {
  display: inline-flex;
  border: 0;
  padding: 4px;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-faint);
}
.x:hover {
  background: var(--hover);
  color: var(--ink);
}
.add {
  display: grid;
  grid-template-columns: 1.2fr 1fr 1.4fr auto;
  gap: 8px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
</style>
