<script setup lang="ts">
import type { InboxItem } from '@shiro/core'
import { Pause, Play } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { memoClock } from '../../dictation/memo'
import { useInboxStore } from '../../stores/inbox'
import {
  isPdf,
  isPicture,
  isSound,
  memoWave,
  pdfFirstPage,
  pictureUrl,
  playMemo,
  playing,
} from './files'

// What an item holds besides its words (inbox pick 4A): its pictures, a link's card, a PDF's first
// page, a memo's waveform with Play, other files by name. The same in the rail's card (`row`) and in
// the Inbox page's reader (`reader`), larger there.
const props = withDefaults(defineProps<{ item: InboxItem; size?: 'row' | 'reader' }>(), {
  size: 'row',
})
const { t } = useI18n()
const inbox = useInboxStore()

const fs = computed(() => inbox.fsOf(props.item))
const pictures = computed(() => props.item.attachments.filter(isPicture))
const pdfs = computed(() => props.item.attachments.filter(isPdf))
const sound = computed(() => props.item.attachments.find(isSound) ?? null)
const others = computed(() =>
  props.item.attachments.filter((p) => !isPicture(p) && !isPdf(p) && !isSound(p)),
)
const fileName = (p: string) => p.slice(p.lastIndexOf('/') + 1)

const urls = ref<Record<string, string>>({})
const pages = ref<Record<string, { url: string; pages: number }>>({})
const wave = ref<{ peaks: number[]; seconds: number } | null>(null)

watch(
  [() => props.item, fs],
  () => {
    const f = fs.value
    if (!f) return
    const want = [
      ...pictures.value,
      ...(props.item.preview?.image ? [props.item.preview.image] : []),
    ]
    for (const p of want)
      if (!urls.value[p])
        void pictureUrl(f, p)
          .then((u) => (urls.value = { ...urls.value, [p]: u }))
          .catch(() => undefined)
    for (const p of pdfs.value)
      if (!pages.value[p])
        void pdfFirstPage(f, p)
          .then((x) => (pages.value = { ...pages.value, [p]: x }))
          .catch(() => undefined)
    wave.value = null
    if (sound.value)
      void memoWave(f, sound.value, props.size === 'reader' ? 72 : 40)
        .then((w) => (wave.value = w))
        .catch(() => undefined)
  },
  { immediate: true },
)

const key = computed(() => props.item.path)
function play() {
  const f = fs.value
  if (f && sound.value) void playMemo(f, sound.value, key.value)
}
const link = computed(() =>
  props.item.kind === 'link' || props.item.kind === 'clip' ? props.item.url : undefined,
)
const site = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
</script>

<template>
  <div class="inbox-preview" :class="`size-${size}`" data-testid="inbox-preview">
    <!-- A link's card, or the way to ask for it. -->
    <a
      v-if="link && item.preview"
      class="card"
      :href="link"
      target="_blank"
      rel="noopener noreferrer"
      data-testid="inbox-link-card"
      @click.stop
    >
      <img
        v-if="item.preview.image && urls[item.preview.image]"
        :src="urls[item.preview.image]"
        alt=""
      />
      <span class="words">
        <span class="card-title">{{ item.preview.title || item.title }}</span>
        <span class="card-site">{{ item.preview.site || site(link) }}</span>
      </span>
    </a>
    <button
      v-else-if="item.kind === 'link' && link"
      type="button"
      class="ask"
      :disabled="inbox.carding.includes(item.path)"
      data-testid="inbox-get-card"
      @click.stop="inbox.card(item)"
    >
      {{ inbox.carding.includes(item.path) ? t('inbox.card.reading') : t('inbox.card.get') }}
    </button>

    <div v-if="pictures.length" class="pictures" :class="{ one: pictures.length === 1 }">
      <img
        v-for="p in size === 'row' ? pictures.slice(0, 3) : pictures"
        :key="p"
        :src="urls[p]"
        :alt="fileName(p)"
        :title="fileName(p)"
        data-testid="inbox-picture"
      />
      <span v-if="size === 'row' && pictures.length > 3" class="more"
        >+{{ pictures.length - 3 }}</span
      >
    </div>

    <div v-for="p in pdfs" :key="p" class="pdf" data-testid="inbox-pdf">
      <img v-if="pages[p]" :src="pages[p].url" alt="" />
      <span v-else class="page-blank" aria-hidden="true" />
      <span class="words">
        <span class="card-title">{{ fileName(p) }}</span>
        <span v-if="pages[p]" class="card-site">{{ t('inbox.pages', pages[p].pages) }}</span>
      </span>
    </div>

    <div v-if="sound" class="memo">
      <button
        type="button"
        class="play"
        :aria-pressed="playing === key"
        :aria-label="playing === key ? t('inbox.memo.pause') : t('inbox.memo.play')"
        :title="playing === key ? t('inbox.memo.pause') : t('inbox.memo.play')"
        data-testid="inbox-play"
        @click.stop="play"
      >
        <component
          :is="playing === key ? Pause : Play"
          :size="12"
          :stroke-width="2"
          aria-hidden="true"
        />
      </button>
      <span class="wave" aria-hidden="true">
        <i
          v-for="(h, i) in wave?.peaks ?? []"
          :key="i"
          :style="{ height: `${Math.round(h * 100)}%` }"
        />
      </span>
      <span v-if="wave" class="time">{{ memoClock(wave.seconds) }}</span>
    </div>

    <div v-if="others.length" class="files">
      <span v-for="p in others" :key="p" class="chip">{{ fileName(p) }}</span>
    </div>
  </div>
</template>

<style scoped>
.inbox-preview {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.inbox-preview:empty {
  display: none;
}
.card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  padding: 6px;
  border-radius: var(--radius-md);
  background: var(--sheet);
  box-shadow: inset 0 0 0 1px var(--field-edge, var(--line));
  color: inherit;
  text-decoration: none;
}
.card:hover {
  background: var(--hover);
}
.card img {
  width: 64px;
  height: 44px;
  object-fit: cover;
  border-radius: var(--radius-sm);
}
.size-reader .card img {
  width: 120px;
  height: 80px;
}
.words {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.card-title {
  font: var(--type-ui-body-strong);
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.card-site {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ask {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.ask:disabled {
  cursor: default;
  text-decoration: none;
}
.pictures {
  display: flex;
  gap: 6px;
  align-items: center;
}
.pictures img {
  width: 72px;
  height: 56px;
  object-fit: cover;
  border-radius: var(--radius-sm);
  background: var(--hover);
}
.pictures.one img {
  width: 100%;
  height: auto;
  max-height: 160px;
}
.size-reader .pictures {
  flex-direction: column;
  align-items: stretch;
}
.size-reader .pictures img {
  width: 100%;
  height: auto;
  max-height: none;
  border-radius: var(--radius-md);
}
.more {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.pdf {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 10px;
  align-items: center;
}
.pdf img,
.page-blank {
  width: 44px;
  height: 58px;
  object-fit: cover;
  object-position: top;
  border-radius: 3px;
  background: white;
  box-shadow: 0 0 0 1px var(--line);
}
.size-reader .pdf {
  grid-template-columns: minmax(0, 1fr);
}
.size-reader .pdf img {
  width: 100%;
  height: auto;
  max-height: 420px;
}
.memo {
  display: flex;
  align-items: center;
  gap: 8px;
}
.play {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  flex: none;
  border: 0;
  border-radius: 50%;
  background: var(--ink);
  color: var(--sheet);
  cursor: pointer;
}
.wave {
  flex: 1;
  height: 20px;
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
}
.wave i {
  flex: 1;
  max-width: 3px;
  border-radius: 2px;
  background: var(--ink-faint, var(--ink-muted));
}
.size-reader .wave {
  height: 36px;
}
.time {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
}
.files {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.chip {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--sheet);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
</style>
