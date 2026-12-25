<script setup lang="ts">
import { langOf } from '@shiro/core'
import { BUILTIN_STYLES, type BookStructure, type Structure } from '@shiro/core'
import {
  FileStack,
  ImagePlus,
  LayoutTemplate,
  Puzzle,
  Sparkles,
  Type,
  Waves,
} from 'lucide-vue-next'
import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { sampleFamily, useFontSamples } from '../../compile/font-samples'
import { KIND_COLOR, type ExtraItem } from '../../extras/catalogue'
import { useFocusStore } from '../../stores/focus'
import { useStructuresStore } from '../../stores/structures'
import { useTemplatesStore } from '../../stores/templates'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import FocusThumb from '../focus/FocusThumb.vue'
import StructureArt from '../structures/StructureArt.vue'

// An item's picture, drawn from the item itself (docs/extras.md, "Art comes from the item"): a
// nook's own scene (its listing's cover, or its first backdrop on this device, painted once), a
// template as a cloth-bound book with its title, a structure in its own geometry, a style as a
// specimen in its heading font, a dictionary as its language. Still pictures only.
const props = defineProps<{ item: ExtraItem }>()
const { locale } = useI18n()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const dark = computed(
  () =>
    ui.theme === 'ink' ||
    (ui.theme === 'system' && !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches),
)
const tint = computed(() => KIND_COLOR[props.item.tab])

/**
 * The backdrop a nook's card shows: its first, unless another reads better small (Mist's first
 * place is a snowfield, nearly all fog). My space shows the writer's latest picture or video, and
 * until they bring one, an empty frame on Shiro's paper (its paper alone is nearly blank).
 */
const CARD_SCENE: Record<string, string> = { mist: 'peaks' }
const focus = props.item.kind === 'retreat' ? useFocusStore() : null
if (props.item.id === 'my-space') void focus?.loadMine()
const first = computed(() => {
  if (props.item.kind !== 'retreat' || !props.item.installed || !focus) return null
  const c = focus.collections.find((x) => x.id === props.item.id)
  if (!c) return null
  if (c.id === 'my-space')
    return c.scenes.findLast((x) => x.source.kind === 'image' || x.source.kind === 'video') ?? null
  return c.scenes.find((x) => x.id === CARD_SCENE[c.id]) ?? c.scenes[0] ?? null
})
const frame = computed(() => props.item.kind === 'retreat' && props.item.id === 'my-space')

/** Cloth in a label colour, picked from the id so a template keeps its colour. */
const CLOTH = ['label-slate', 'label-plum', 'label-moss', 'label-indigo', 'label-ochre']
const cloth = computed(() => {
  let h = 0
  for (const c of props.item.id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return `var(--${CLOTH[h % CLOTH.length]})`
})

const lang = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(
  () => workspace.vault?.project.language ?? langOf(locale.value),
)
const structure = computed<BookStructure | null>(() => {
  const x = props.item
  if (x.kind !== 'structure' || !x.installed) return null
  const [kind, ...rest] = x.id.split(':')
  if (kind !== 'book') return null
  const id = rest.join(':')
  const all: Structure[] = workspace.vault
    ? useStructuresStore().available
    : useTemplatesStore().structuresForNewProject(lang.value).books
  return (all.find((s) => s.kind === 'book' && s.id === id) as BookStructure | undefined) ?? null
})

/** A style's heading font: Shiro's own styles by id, others from "Heading · Body". */
const heading = computed(() => {
  const x = props.item
  if (x.kind !== 'style') return null
  const family =
    BUILTIN_STYLES.find((s) => s.id === x.id)?.fonts.heading ??
    x.description.split(' · ')[0]?.trim()
  if (!family) return null
  useFontSamples()
  return sampleFamily(family, 'var(--font-serif)')
})

const ICONS: Record<ExtraItem['kind'], Component> = {
  retreat: Waves,
  template: FileStack,
  structure: LayoutTemplate,
  style: Type,
  dictionary: Type,
  plugin: Puzzle,
  skill: Sparkles,
}
</script>

<template>
  <span class="extras-cover" :class="item.kind" :style="{ '--tint': tint }" aria-hidden="true">
    <img v-if="item.cover" :src="item.cover" alt="" loading="lazy" class="fill" />
    <FocusThumb v-else-if="first" :key="first.id" :scene="first" :dark="dark" class="fill thumb" />
    <span v-else-if="frame" class="frame">
      <span class="mount"><ImagePlus :size="30" :stroke-width="1.2" /></span>
    </span>
    <span v-else-if="item.kind === 'template'" class="book" :style="{ '--cloth': cloth }">
      <span class="rule" />
      <span class="book-title">{{ item.title }}</span>
    </span>
    <span v-else-if="structure" class="plate">
      <StructureArt :structure="structure" class="geometry" />
    </span>
    <span v-else-if="heading" class="plate specimen" :style="{ fontFamily: heading }">Aa</span>
    <span v-else-if="item.kind === 'dictionary'" class="plate tongue">
      {{ (item.languages[0] ?? lang).toUpperCase() }}
    </span>
    <span v-else class="plate">
      <component :is="ICONS[item.kind]" :size="36" :stroke-width="1.2" />
    </span>
  </span>
</template>

<style scoped>
.extras-cover {
  position: relative;
  display: block;
  width: 100%;
  overflow: hidden;
  background: color-mix(in srgb, var(--tint) 10%, var(--sheet-sunken));
  color: var(--tint);
}
.fill {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.thumb {
  aspect-ratio: auto;
  border-radius: 0;
}
.thumb :deep(canvas),
.thumb :deep(img),
.thumb :deep(video) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.plate {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 18%;
  padding-bottom: 34%;
}
.structure .plate {
  padding: 0 6% 30%;
}
.geometry {
  width: 100%;
  height: auto;
  scale: 1.15;
}
.specimen {
  font-size: 88px;
  line-height: 1;
  color: var(--ink);
}
.tongue {
  font: 400 60px/1 var(--font-serif);
  letter-spacing: 0.08em;
}
/* My space before the writer brings a picture: an empty mount on paper, waiting for one. */
.frame {
  position: absolute;
  inset: 0;
  display: grid;
  padding: 14% 14% 36%;
  background: linear-gradient(160deg, var(--sheet), var(--sheet-sunken));
}
.mount {
  display: grid;
  place-items: center;
  border: 1.5px dashed color-mix(in srgb, var(--ink) 28%, transparent);
  border-radius: var(--radius-sm);
  color: var(--ink-muted);
}
/* A template is a book: cloth, two printed lines and its title, as on Home's shelf. */
.book {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 26% 14% 0;
  background: linear-gradient(
    160deg,
    var(--cloth),
    color-mix(in srgb, var(--cloth) 55%, var(--ink))
  );
  box-shadow: inset 6px 0 0 color-mix(in srgb, var(--on-ink) 14%, transparent);
  color: var(--on-ink);
}
.book .rule {
  position: absolute;
  top: 14%;
  left: 16%;
  right: 12%;
  height: 1px;
  background: color-mix(in srgb, var(--on-ink) 40%, transparent);
  box-shadow: 0 4px 0 color-mix(in srgb, var(--on-ink) 24%, transparent);
}
.book-title {
  /* Leading the serif's descenders fit in: the clamp crops the last line at its line box. */
  font: italic 400 24px/31px var(--font-serif);
  text-align: center;
  text-wrap: balance;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
