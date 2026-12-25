<script setup lang="ts">
import { ChevronLeft, Minus, Plus } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNotebookName } from '../../composables/useNotebookName'
import { manuscriptVars } from '../../manuscript'
import {
  CHAT_SIZES,
  MANUSCRIPT_SIZES,
  useUiStore,
  type EditorPrefs,
  type TextPlace,
} from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import FontPicker from './FontPicker.vue'
import PageLookIcon from './PageLookIcon.vue'

// The text of one place, as the account menu's side card sets it: Write (World's notes follow it)
// or the chat. A sample line, the fonts, the size and the spacing; the rest is in Settings.
const props = defineProps<{
  place: TextPlace
  /** A way back to the menu, where the card takes the menu's place (the phone). */
  back?: boolean
}>()
const emit = defineEmits<{ back: [] }>()
const { t } = useI18n()
const ui = useUiStore()
const notebook = useNotebookName()
const workspace = useWorkspaceStore()
const japanese = computed(() => workspace.vault?.project.language === 'ja')

type Look = 'leading' | 'width' | 'chatLeading'
const rows = computed<{ key: Look; kind: 'leading' | 'width'; values: string[] }[]>(() =>
  props.place === 'chat'
    ? [{ key: 'chatLeading', kind: 'leading', values: ['tight', 'normal', 'loose'] }]
    : [
        { key: 'leading', kind: 'leading', values: ['tight', 'normal', 'loose'] },
        { key: 'width', kind: 'width', values: ['narrow', 'normal', 'wide'] },
      ],
)
function pick(key: Look, v: string) {
  ui.setEditor({ [key]: v } as Partial<EditorPrefs>)
}

const size = computed(() => (props.place === 'chat' ? ui.editor.chatSize : ui.editor.size))
const sizes = computed(() => (props.place === 'chat' ? CHAT_SIZES : MANUSCRIPT_SIZES))
function setSize(n: number) {
  const { min, max } = sizes.value
  const v = Math.min(max, Math.max(min, Math.round(n)))
  ui.setEditor(props.place === 'chat' ? { chatSize: v } : { size: v })
}
function onSize(e: Event) {
  setSize(Number((e.target as HTMLInputElement).value))
}
</script>

<template>
  <div class="text-look" :data-place="place" data-testid="display-card">
    <div class="place">
      <button
        v-if="back"
        type="button"
        class="back"
        :aria-label="t('accountMenu.back')"
        :title="t('accountMenu.back')"
        @click="emit('back')"
      >
        <ChevronLeft :size="16" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <h3 class="heading" data-testid="display-place">
        {{ t(`display.places.${place}`, { notebook }) }}
      </h3>
      <button
        v-if="ui.textChanged(place)"
        type="button"
        class="reset"
        data-testid="display-reset"
        @click="ui.resetText(place)"
      >
        {{ t('display.reset') }}
      </button>
    </div>

    <p v-if="place === 'chat'" class="sample chat" aria-hidden="true" data-testid="display-sample">
      <span class="clamp">{{ t('display.sample.chat') }}</span>
    </p>
    <p
      v-else
      class="sample page"
      :style="manuscriptVars(ui.editor)"
      aria-hidden="true"
      data-testid="display-sample"
    >
      <span class="clamp">{{ t('display.sample.page') }}</span>
    </p>

    <div class="part">
      <span class="lab">{{ t('settings.editor.font') }}</span>
      <div v-if="place === 'page'" class="fonts">
        <span class="way">{{ t('display.write') }}</span>
        <FontPicker
          :model-value="ui.editor.font"
          :label="t('display.writeFont')"
          testid="display-font"
          @update:model-value="(f) => f && ui.setEditor({ font: f })"
        />
        <span class="way">{{ t('display.reviseRead') }}</span>
        <FontPicker
          :model-value="ui.editor.reviseFont"
          :label="t('display.reviseFont')"
          same
          testid="display-revise-font"
          @update:model-value="(f) => ui.setEditor({ reviseFont: f })"
        />
      </div>
      <FontPicker
        v-else
        :model-value="ui.editor.chatFont"
        :label="t('display.chatFont')"
        same
        testid="display-chat-font"
        @update:model-value="(f) => ui.setEditor({ chatFont: f })"
      />
    </div>

    <div class="part">
      <span class="lab">
        {{ t('settings.editor.size') }}
        <span class="mono-count px">{{ t('settings.editor.px', { n: size }) }}</span>
      </span>
      <div class="size">
        <button
          type="button"
          class="step"
          :disabled="size <= sizes.min"
          :aria-label="t('display.smaller')"
          :title="t('display.smaller')"
          data-testid="display-smaller"
          @click="setSize(size - 1)"
        >
          <Minus :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <input
          type="range"
          :min="sizes.min"
          :max="sizes.max"
          step="1"
          :value="size"
          :aria-label="t('settings.editor.size')"
          :aria-valuetext="t('settings.editor.px', { n: size })"
          data-testid="display-size"
          @input="onSize"
        />
        <button
          type="button"
          class="step"
          :disabled="size >= sizes.max"
          :aria-label="t('display.larger')"
          :title="t('display.larger')"
          data-testid="display-larger"
          @click="setSize(size + 1)"
        >
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div v-if="place === 'page' && japanese" class="part">
      <span class="lab">{{ t('japanese.direction') }}</span>
      <div
        class="shiro-segmented small even"
        role="radiogroup"
        :aria-label="t('japanese.direction')"
      >
        <button
          v-for="v in [false, true]"
          :key="String(v)"
          type="button"
          role="radio"
          :aria-checked="ui.editor.vertical === v"
          :class="{ on: ui.editor.vertical === v }"
          :data-testid="v ? 'display-vertical' : 'display-horizontal'"
          @click="ui.setEditor({ vertical: v })"
        >
          {{ t(v ? 'japanese.vertical' : 'japanese.horizontal') }}
        </button>
      </div>
    </div>

    <div v-for="r in rows" :key="r.key" class="part">
      <span class="lab">
        {{ t(`settings.editor.${r.kind}`) }}
        <span class="now">{{ t(`settings.editor.${r.kind}Values.${ui.editor[r.key]}`) }}</span>
      </span>
      <div
        class="shiro-segmented small even"
        role="radiogroup"
        :aria-label="t(`settings.editor.${r.kind}`)"
      >
        <button
          v-for="v in r.values"
          :key="v"
          type="button"
          role="radio"
          :aria-checked="ui.editor[r.key] === v"
          :class="{ on: ui.editor[r.key] === v }"
          :aria-label="t(`settings.editor.${r.kind}Values.${v}`)"
          :title="t(`settings.editor.${r.kind}Values.${v}`)"
          @click="pick(r.key, v)"
        >
          <PageLookIcon :kind="r.kind" :value="v" />
        </button>
      </div>
    </div>
  </div>
</template>

<style>
.text-look {
  display: grid;
  gap: 14px;
  min-width: 0;
  color: var(--ink);
}
.text-look .part {
  display: grid;
  gap: 6px;
  min-width: 0;
}
.text-look .lab {
  display: flex;
  justify-content: space-between;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.text-look .lab .px,
.text-look .lab .now {
  color: var(--ink-faint);
}
.text-look .fonts {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 6px 10px;
}
.text-look .way {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  white-space: nowrap;
}
.text-look .size {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
}
.text-look .size .step {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--hover);
  color: var(--ink-muted);
  cursor: pointer;
}
.text-look .size .step:hover:not(:disabled) {
  color: var(--ink);
}
.text-look .size .step:disabled {
  opacity: 0.4;
  cursor: default;
}
/* The place being set, as the heading of everything under the theme. */
.text-look .place {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 24px;
}
.text-look .heading {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body-strong);
}
.text-look .back {
  display: grid;
  place-items: center;
  flex: none;
  width: 24px;
  height: 24px;
  margin-left: -4px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}
.text-look .back:hover {
  background: var(--hover);
  color: var(--ink);
}
.text-look .reset {
  flex: none;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink-faint);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.text-look .reset:hover {
  color: var(--ink);
  text-decoration: underline;
}
/* A line of the text being set, as it will read. */
.text-look .sample {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet);
  box-shadow: inset 0 0 0 1px var(--line);
  color: var(--ink);
}
/* Two lines at most, clipped inside the padding so no third line peeks under them. */
.text-look .sample .clamp {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.text-look .sample.page {
  font-family: var(--manuscript-font, var(--font-serif));
  font-size-adjust: var(--manuscript-adjust, none);
  font-size: var(--manuscript-size, 20px);
  line-height: var(--manuscript-leading, 1.65);
  letter-spacing: var(--manuscript-tracking, normal);
  word-spacing: var(--manuscript-word-spacing, normal);
}
.text-look .sample.chat {
  font: var(--type-chat);
}
.text-look input[type='range'] {
  width: 100%;
  accent-color: var(--ink);
}
.text-look .shiro-segmented.even {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  width: 100%;
}
.text-look .shiro-segmented.even button {
  justify-content: center;
  height: 32px;
}
</style>
