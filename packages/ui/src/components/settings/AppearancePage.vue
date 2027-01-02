<script setup lang="ts">
import AppIconRow from './AppIconRow.vue'
import { usePreferredDark } from '@vueuse/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { manuscriptVars } from '../../manuscript'
import {
  MANUSCRIPT_SIZES,
  RAIL_SIDES,
  TINTS,
  UI_SCALES,
  useUiStore,
  type ContrastChoice,
  type EditorPrefs,
  type InkDepth,
} from '../../stores/ui'
import FontPicker from './FontPicker.vue'
import PageLookIcon from './PageLookIcon.vue'
import ThemeSwitch from './ThemeSwitch.vue'

// Settings › Appearance: everything about how Shiro looks, on this device. The colours (theme,
// contrast, tint, how deep Ink goes), the page the manuscript is set on (its fonts, size and
// spacing, moved here from Editor), and the interface around it (its size, its motion). Write's
// Display card holds the few of these that change while writing.
const { t } = useI18n()
const ui = useUiStore()

const contrasts: ContrastChoice[] = ['standard', 'high']
const depths: InkDepth[] = ['soft', 'black']
// Tint swatches show each tint over the theme in use, System resolved to Paper or Ink.
const dark = usePreferredDark()
const shade = computed(() => (ui.theme === 'system' ? (dark.value ? 'ink' : 'paper') : ui.theme))

type Choice = 'leading' | 'width' | 'paragraphs' | 'letterSpacing' | 'wordSpacing'
const page: { key: Choice; values: string[]; label: string }[] = [
  { key: 'leading', values: ['tight', 'normal', 'loose'], label: 'leadingValues' },
  { key: 'width', values: ['narrow', 'normal', 'wide'], label: 'widthValues' },
  { key: 'paragraphs', values: ['spaced', 'indented'], label: 'paragraphsValues' },
  { key: 'letterSpacing', values: ['normal', 'wide', 'wider'], label: 'spacingValues' },
  { key: 'wordSpacing', values: ['normal', 'wide', 'wider'], label: 'spacingValues' },
]
function pick(key: Choice, value: string) {
  ui.setEditor({ [key]: value } as Partial<EditorPrefs>)
}
function onSize(e: Event) {
  ui.setEditor({ size: Number((e.target as HTMLInputElement).value) })
}
</script>

<template>
  <div class="shiro-islands appearance">
    <section class="shiro-island">
      <div class="row">
        <div>
          <b>{{ t('settings.appearance.theme') }}</b>
          <small>{{ t('settings.appearance.themeHint') }}</small>
        </div>
        <ThemeSwitch />
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.appearance.contrast') }}</b>
          <small>{{ t('settings.appearance.contrastHint') }}</small>
        </div>
        <div
          class="shiro-segmented"
          role="radiogroup"
          :aria-label="t('settings.appearance.contrast')"
        >
          <button
            v-for="c in contrasts"
            :key="c"
            type="button"
            role="radio"
            :aria-checked="ui.contrast === c"
            :class="{ on: ui.contrast === c }"
            @click="ui.contrast = c"
          >
            {{ t(`settings.appearance.contrastValues.${c}`) }}
          </button>
        </div>
      </div>
      <div class="row wrap">
        <div>
          <b>{{ t('settings.appearance.tint') }}</b>
          <small>{{ t('settings.appearance.tintHint') }}</small>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.appearance.tint')">
          <button
            v-for="tn in TINTS"
            :key="tn"
            type="button"
            role="radio"
            :aria-checked="ui.tint === tn"
            :class="{ on: ui.tint === tn }"
            @click="ui.tint = tn"
          >
            <!-- The tint's own sheet, in the current theme. -->
            <span
              class="swatch"
              :data-theme="shade"
              :data-tint="tn === 'none' ? undefined : tn"
              aria-hidden="true"
            />
            {{ t(`settings.appearance.tintValues.${tn}`) }}
          </button>
        </div>
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.appearance.depth') }}</b>
          <small>{{ t('settings.appearance.depthHint') }}</small>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.appearance.depth')">
          <button
            v-for="d in depths"
            :key="d"
            type="button"
            role="radio"
            :aria-checked="ui.inkDepth === d"
            :class="{ on: ui.inkDepth === d }"
            @click="ui.inkDepth = d"
          >
            <span class="swatch depth" :data-depth="d" aria-hidden="true" />
            {{ t(`settings.appearance.depthValues.${d}`) }}
          </button>
        </div>
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.appearance.paperPage') }}</b>
          <small>{{ t('settings.appearance.paperPageHint') }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="ui.paperPage"
          :aria-label="t('settings.appearance.paperPage')"
          @click="ui.paperPage = !ui.paperPage"
        />
      </div>
    </section>

    <section class="shiro-island">
      <h3 class="t-section-title">{{ t('settings.appearance.page') }}</h3>
      <div
        class="preview"
        :class="{ indented: ui.editor.paragraphs === 'indented' }"
        :style="manuscriptVars(ui.editor)"
        data-testid="editor-preview"
        aria-hidden="true"
      >
        <p>{{ t('settings.editor.sample1') }}</p>
        <p>{{ t('settings.editor.sample2') }}</p>
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.editor.font') }}</b>
          <small>{{ t('settings.editor.fontHint') }}</small>
        </div>
        <div class="picker">
          <FontPicker
            :model-value="ui.editor.font"
            :label="t('settings.editor.font')"
            testid="font-write"
            @update:model-value="(f) => f && ui.setEditor({ font: f })"
          />
        </div>
      </div>
      <div class="row">
        <div>
          <b>{{ t('display.reviseFont') }}</b>
          <small>{{ t('display.reviseFontHint') }}</small>
        </div>
        <div class="picker">
          <FontPicker
            :model-value="ui.editor.reviseFont"
            :label="t('display.reviseFont')"
            same
            testid="font-revise"
            @update:model-value="(f) => ui.setEditor({ reviseFont: f })"
          />
        </div>
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.editor.size') }}</b>
          <small>{{ t('settings.editor.sizeHint') }}</small>
        </div>
        <input
          type="range"
          :min="MANUSCRIPT_SIZES.min"
          :max="MANUSCRIPT_SIZES.max"
          step="1"
          :value="ui.editor.size"
          :aria-label="t('settings.editor.size')"
          :aria-valuetext="t('settings.editor.px', { n: ui.editor.size })"
          @input="onSize"
        />
        <span class="mono-count value">{{ t('settings.editor.px', { n: ui.editor.size }) }}</span>
      </div>
      <div v-for="c in page" :key="c.key" class="row">
        <div>
          <b>{{ t(`settings.editor.${c.key}`) }}</b>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t(`settings.editor.${c.key}`)">
          <button
            v-for="v in c.values"
            :key="v"
            type="button"
            role="radio"
            :aria-checked="ui.editor[c.key] === v"
            :class="{ on: ui.editor[c.key] === v }"
            @click="pick(c.key, v)"
          >
            <PageLookIcon
              v-if="c.key === 'leading' || c.key === 'width'"
              :kind="c.key"
              :value="v"
            />
            {{ t(`settings.editor.${c.label}.${v}`) }}
          </button>
        </div>
      </div>
    </section>

    <section class="shiro-island">
      <h3 class="t-section-title">{{ t('settings.appearance.interface') }}</h3>
      <AppIconRow />
      <div class="row">
        <div>
          <b>{{ t('settings.appearance.scale') }}</b>
          <small>{{ t('settings.appearance.scaleHint') }}</small>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.appearance.scale')">
          <button
            v-for="s in UI_SCALES"
            :key="s"
            type="button"
            role="radio"
            :aria-checked="ui.uiScale === s"
            :class="{ on: ui.uiScale === s }"
            @click="ui.uiScale = s"
          >
            {{ t('settings.appearance.scaleValue', { n: s }) }}
          </button>
        </div>
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.appearance.rail') }}</b>
          <small>{{ t('settings.appearance.railHint') }}</small>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.appearance.rail')">
          <button
            v-for="r in RAIL_SIDES"
            :key="r"
            type="button"
            role="radio"
            :aria-checked="ui.railSide === r"
            :class="{ on: ui.railSide === r }"
            data-testid="rail-side"
            @click="ui.railSide = r"
          >
            {{ t(`settings.appearance.railValues.${r}`) }}
          </button>
        </div>
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.appearance.motion') }}</b>
          <small>{{ t('settings.appearance.motionHint') }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="ui.motion === 'reduce'"
          :aria-label="t('settings.appearance.motion')"
          @click="ui.motion = ui.motion === 'reduce' ? 'system' : 'reduce'"
        />
      </div>
    </section>
  </div>
</template>

<style scoped>
.preview {
  margin-bottom: 8px;
  padding: 20px 24px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--sheet);
  max-width: var(--manuscript-measure);
  font: var(--type-manuscript-body);
  font-family: var(--manuscript-font);
  font-size-adjust: var(--manuscript-adjust, none);
  font-size: var(--manuscript-size);
  line-height: var(--manuscript-leading);
  letter-spacing: var(--manuscript-tracking);
  word-spacing: var(--manuscript-word-spacing);
  color: var(--ink);
  hyphens: auto;
}
.preview p {
  margin: 0 0 16px;
}
.preview p:last-child {
  margin-bottom: 0;
}
.preview.indented p {
  margin: 0;
}
.preview.indented p + p {
  text-indent: 1.5em;
}
input[type='range'] {
  width: 180px;
  accent-color: var(--ink);
}
.value {
  min-width: 44px;
  text-align: right;
}
.picker {
  width: 240px;
  max-width: 100%;
  flex: none;
}
.row.wrap {
  flex-wrap: wrap;
}
/* The note keeps a readable line: the choices go under it rather than squeeze it. */
.row.wrap > div:first-child {
  flex: 1 1 220px;
}
.swatch {
  width: 12px;
  height: 12px;
  border: 1px solid var(--line-control);
  border-radius: 50%;
  background: var(--sheet);
}
.swatch.depth {
  background: var(--print-ink);
}
.swatch.depth[data-depth='black'] {
  background: black;
}
</style>
