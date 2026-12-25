<script setup lang="ts">
import { langOf, LOCALE_TAGS } from '@shiro/core'
import { X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useAttentionClaim } from '../../stores/attention'
import { usePhoneSheetOpen } from '../../composables/phoneSheet'
import { postUrl } from '../../whatsNew/fresh'
import { pictureOf } from '../../whatsNew/pictures'
import type { ProductUpdate } from '../../whatsNew/updates'
import { useWhatsNewStore } from '../../stores/whatsNew'

// What's new (stores/whatsNew.ts): the five newest entries as a pile of cards in the bottom left
// corner. Next throws the top card off to show the one under it; Read more opens its post on
// meetshiro.com. The cards the writer has not been shown wear New.
const { t, locale } = useI18n()
const news = useWhatsNewStore()
const backend = useBackend()
onMounted(() => news.start())
// The same corner as the update card, which it gives way to (the page's bottom left).
// On a phone, the pile waits while the chat or the Inbox takes the screen.
const sheetUp = usePhoneSheetOpen()
const shown = computed(() => news.visible && !sheetUp.value)
useAttentionClaim('whats-new', 'tip', shown)

const lang = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() => langOf(locale.value))
const words = (u: ProductUpdate) => u.words[lang.value]
const day = (u: ProductUpdate) =>
  new Intl.DateTimeFormat(LOCALE_TAGS[lang.value], {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${u.date}T00:00:00Z`))

function readMore(u: ProductUpdate) {
  const url = postUrl(u, lang.value)
  if (backend.openExternal) backend.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}

const onKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && news.visible) news.close()
}
onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))

/** Under the top card the next two show as edges, each turned a little. */
function lie(i: number) {
  const depth = i - news.at
  if (depth < 0) return { gone: true, style: {} }
  const turn = depth === 0 ? 0 : (depth % 2 ? -1 : 1) * (1.5 + depth)
  return {
    gone: false,
    style: {
      transform: `rotate(${turn}deg) translateY(${-5 * depth}px)`,
      zIndex: String(news.pile.length - i),
    },
  }
}
</script>

<template>
  <Transition name="pile">
    <section v-if="shown" class="pile" :aria-label="t('whatsNew.label')" data-testid="whats-new">
      <article
        v-for="(u, i) in news.pile"
        v-show="i - news.at < 3"
        :key="u.id"
        class="card"
        :class="{ gone: lie(i).gone, under: i !== news.at, odd: i % 2 }"
        :style="lie(i).style"
        :aria-hidden="i !== news.at"
        :inert="i !== news.at"
        :data-testid="`whats-new-${u.id}`"
      >
        <img
          v-if="pictureOf(u)"
          :src="pictureOf(u)"
          :alt="words(u).alt"
          width="1600"
          height="900"
        />
        <div class="eyebrow">
          <span>{{ t('whatsNew.label') }} · {{ day(u) }}</span>
          <span v-if="news.marked.includes(u.id)" class="new">{{ t('whatsNew.new') }}</span>
          <span class="gap" />
          <span class="count">{{ t('whatsNew.count', { n: i + 1, of: news.pile.length }) }}</span>
        </div>
        <b class="title">{{ words(u).title }}</b>
        <p>{{ words(u).line }}</p>
        <div class="actions">
          <button type="button" class="action" data-testid="whats-new-read" @click="readMore(u)">
            {{ t('whatsNew.readMore') }}
          </button>
          <span class="gap" />
          <button
            type="button"
            class="action primary"
            data-testid="whats-new-next"
            @click="news.next()"
          >
            {{ i === news.pile.length - 1 ? t('whatsNew.done') : t('whatsNew.next') }}
          </button>
        </div>
      </article>
      <button
        type="button"
        class="close"
        :aria-label="t('whatsNew.close')"
        data-testid="whats-new-close"
        @click="news.close()"
      >
        <X :size="14" :stroke-width="2" aria-hidden="true" />
      </button>
    </section>
  </Transition>
</template>

<style scoped>
/* The window's bottom left corner (--corner-left, base.css): the right holds the tips. */
.pile {
  position: fixed;
  left: var(--corner-left);
  bottom: var(--corner-bottom);
  z-index: 37;
  width: min(320px, calc(100 * var(--vw) - 32px));
  display: grid;
}
.card {
  grid-area: 1 / 1;
  align-self: end;
  display: grid;
  gap: 8px;
  padding: 10px 10px 12px;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  color: var(--ink);
  transform-origin: 50% 100%;
  transition:
    transform 420ms cubic-bezier(0.2, 0.8, 0.2, 1),
    opacity 420ms var(--ease);
}
.card.under {
  pointer-events: none;
}
.card.gone {
  opacity: 0;
  transform: translate(-130%, -40px) rotate(-22deg) !important;
  pointer-events: none;
}
.card.gone.odd {
  transform: translate(130%, -40px) rotate(22deg) !important;
}
img {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  border-radius: var(--radius-md);
  background: var(--hover);
}
.eyebrow {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.new {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--ink);
  color: var(--on-ink);
  font-weight: 500;
}
.gap {
  flex: 1;
}
.count {
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.title {
  display: block;
  margin: 0;
  padding: 0 4px;
  font: var(--type-ui-body-strong);
  text-wrap: balance;
}
p {
  margin: 0;
  padding: 0 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  padding: 0 2px;
}
.action.primary {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
.close {
  position: absolute;
  top: -10px;
  right: -10px;
  z-index: 10;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  color: var(--ink-muted);
  cursor: pointer;
}
.close:hover {
  color: var(--ink);
}
.close:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.pile-enter-active,
.pile-leave-active {
  transition:
    opacity var(--dur-press) var(--ease),
    transform var(--dur-press) var(--ease);
}
.pile-enter-from,
.pile-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
@media (prefers-reduced-motion: reduce) {
  .card,
  .pile-enter-active,
  .pile-leave-active {
    transition: none;
  }
}
</style>
