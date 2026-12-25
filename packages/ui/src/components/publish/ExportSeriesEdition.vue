<script setup lang="ts">
import {
  BIBLE_AUDIENCES,
  BIBLE_KINDS,
  BIBLE_SECTIONS,
  bibleDefaults,
  type BibleAudience,
  type BibleOptions,
  type BoxSetOptions,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'

// A series edition's own options (docs/export-styles, 6A to 9A): a box set's books, title, contents
// and cover; a bible's audience, "facts as of book N", kinds and sections.
const { t } = useI18n()
const pub = usePublishStore()
const workspace = useWorkspaceStore()

const e = computed(() => pub.edition)
/** The series' books in reading order, and whether each is on this device. */
const books = computed(() => {
  const opened = new Map(pub.seriesMembers().map((m) => [m.number, m.vault]))
  return (workspace.series?.members.filter((m) => m.kind === 'book') ?? []).map((m, i) => {
    const v = opened.get(i + 1)
    return { number: i + 1, title: m.title, id: v?.project.id ?? null }
  })
})

// ------------------------------------------------------------ box set
const box = computed(() => e.value.boxSet)
const setBox = (patch: Partial<BoxSetOptions>) =>
  void pub.updateEdition({ boxSet: { ...box.value!, ...patch } })
/** The books the box set holds: all on this device when none were picked. */
const chosen = computed(() => {
  const b = box.value?.books ?? []
  return b.length ? b : books.value.flatMap((x) => (x.id ? [x.id] : []))
})
function toggleBook(id: string) {
  const has = chosen.value.includes(id)
  const next = has ? chosen.value.filter((x) => x !== id) : [...chosen.value, id]
  // In reading order, whatever order they were ticked in.
  const order = books.value.flatMap((x) => (x.id ? [x.id] : []))
  setBox({ books: order.filter((x) => next.includes(x)) })
}
const coverInput = ref<HTMLInputElement>()
function onCover(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]
  ;(ev.target as HTMLInputElement).value = ''
  if (file) void pub.setBoxSetCover(file)
}

// ------------------------------------------------------------ bible
const bible = computed(() => e.value.bible)
const setBible = (patch: Partial<BibleOptions>) =>
  void pub.updateEdition({ bible: { ...bible.value!, ...patch } })
/** A new audience starts from what it needs; "as of" stays. */
function audience(a: BibleAudience) {
  void pub.updateEdition({ bible: bibleDefaults(a, bible.value?.asOf ?? null) })
}
const kinds = computed(() =>
  workspace.world?.root === 'Research' ? BIBLE_KINDS.Research : BIBLE_KINDS.World,
)
function toggle<T extends string>(list: T[], x: T): T[] {
  return list.includes(x) ? list.filter((y) => y !== x) : [...list, x]
}
</script>

<template>
  <section v-if="e.kind === 'box-set' && box" class="shiro-island" data-testid="box-set">
    <h3 class="t-section-title">{{ t('publish.export.boxSet.title') }}</h3>
    <p class="kicker">{{ t('publish.export.boxSet.books') }}</p>
    <ul class="books">
      <li v-for="b in books" :key="b.number">
        <label>
          <input
            type="checkbox"
            :disabled="!b.id"
            :checked="!!b.id && chosen.includes(b.id)"
            @change="b.id && toggleBook(b.id)"
          />
          <span>{{ b.number }}. {{ b.title }}</span>
          <small v-if="!b.id">{{ t('publish.export.boxSet.missing') }}</small>
        </label>
      </li>
    </ul>
    <label class="shiro-field">
      {{ t('publish.export.boxSet.boxTitle') }}
      <input
        class="shiro-input"
        :value="box.title"
        :placeholder="
          t('publish.export.boxSet.boxTitlePlaceholder', {
            series: workspace.series?.file.name ?? '',
            n: chosen.length,
          })
        "
        data-testid="box-set-title"
        @change="setBox({ title: ($event.target as HTMLInputElement).value })"
      />
    </label>
    <label class="shiro-field">
      {{ t('publish.export.boxSet.subtitle') }}
      <input
        class="shiro-input"
        :value="box.subtitle ?? ''"
        @change="setBox({ subtitle: ($event.target as HTMLInputElement).value })"
      />
    </label>
    <div class="opt">
      <span>{{ t('publish.export.boxSet.contents') }}</span>
      <ShiroSelect
        :value="box.contents"
        :aria-label="t('publish.export.boxSet.contents')"
        @change="setBox({ contents: $event as BoxSetOptions['contents'] })"
      >
        <option value="chapters">{{ t('publish.export.boxSet.contentsChapters') }}</option>
        <option value="books">{{ t('publish.export.boxSet.contentsBooks') }}</option>
      </ShiroSelect>
    </div>
    <label class="opt"
      ><span>{{ t('publish.export.boxSet.bookFront') }}</span
      ><input
        type="checkbox"
        :checked="box.bookFront"
        @change="setBox({ bookFront: !box.bookFront })"
    /></label>
    <div class="opt">
      <span>{{ t('publish.export.boxSet.cover') }}</span>
      <span class="row">
        <small>{{ box.cover ?? t('publish.export.boxSet.noCover') }}</small>
        <button type="button" class="shiro-button" @click="coverInput?.click()">
          {{ t('publish.export.boxSet.chooseCover') }}
        </button>
        <button v-if="box.cover" type="button" class="link" @click="pub.setBoxSetCover(null)">
          {{ t('publish.export.design.removeImage') }}
        </button>
      </span>
      <input ref="coverInput" type="file" accept="image/jpeg,image/png" hidden @change="onCover" />
    </div>
  </section>

  <section v-if="e.kind === 'bible' && bible" class="shiro-island" data-testid="bible">
    <h3 class="t-section-title">{{ t('publish.export.bible.title') }}</h3>
    <p v-if="!workspace.world" class="hint">{{ t('publish.export.bible.noWorld') }}</p>
    <div class="opt">
      <span>{{ t('publish.export.bible.audience') }}</span>
      <ShiroSelect
        :value="bible.audience"
        :aria-label="t('publish.export.bible.audience')"
        data-testid="bible-audience"
        @change="audience($event as BibleAudience)"
      >
        <option v-for="a in BIBLE_AUDIENCES" :key="a" :value="a">
          {{ t(`publish.export.bible.audiences.${a}`) }}
        </option>
      </ShiroSelect>
    </div>
    <div class="opt">
      <span>{{ t('publish.export.bible.asOf') }}</span>
      <ShiroSelect
        :value="bible.asOf === null ? '' : String(bible.asOf)"
        :aria-label="t('publish.export.bible.asOf')"
        data-testid="bible-as-of"
        @change="setBible({ asOf: $event ? Number($event) : null })"
      >
        <option value="">{{ t('publish.export.bible.asOfAll') }}</option>
        <option v-for="b in books" :key="b.number" :value="String(b.number)">
          {{ t('publish.export.bible.asOfBook', { n: b.number, title: b.title }) }}
        </option>
      </ShiroSelect>
    </div>
    <p class="hint">{{ t('publish.export.bible.asOfHint') }}</p>
    <p class="kicker">{{ t('publish.export.bible.kinds') }}</p>
    <div class="ticks">
      <label v-for="k in kinds" :key="k">
        <input
          type="checkbox"
          :checked="bible.kinds.includes(k)"
          @change="setBible({ kinds: toggle(bible.kinds, k) })"
        />
        {{ t(`world.kinds.${k}`) }}
      </label>
    </div>
    <p class="kicker">{{ t('publish.export.bible.sections') }}</p>
    <div class="ticks">
      <label v-for="s in BIBLE_SECTIONS" :key="s">
        <input
          type="checkbox"
          :checked="bible.sections.includes(s)"
          @change="setBible({ sections: toggle(bible.sections, s) })"
        />
        {{ t(`publish.export.bible.sectionNames.${s}`) }}
      </label>
      <label>
        <input
          type="checkbox"
          :checked="bible.secrets"
          @change="setBible({ secrets: !bible.secrets })"
        />
        {{ t('publish.export.bible.secrets') }}
      </label>
    </div>
  </section>
</template>

<style scoped>
.kicker {
  margin: 12px 0 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.books,
.ticks {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 0 8px;
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
}
.books label,
.ticks label {
  display: flex;
  align-items: center;
  gap: 8px;
}
.books small {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.shiro-field {
  margin-top: 8px;
}
.opt {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 5px 0;
  font: var(--type-ui-body);
}
.opt .shiro-select {
  max-width: 200px;
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.row small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.hint {
  margin: 4px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.link {
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-decoration: underline;
  cursor: pointer;
}
</style>
