<script setup lang="ts">
import {
  BUILTIN_STYLES,
  designOf,
  ELEMENTS,
  FONT_LIBRARY,
  FONT_PAIRINGS,
  OPENINGS,
  ORNAMENTS,
  ornamentSvgInline,
  TEXT_BREAKS,
  type ElementId,
  type ElementStyle,
  type ExportStyle,
  type OpeningId,
  type TextAlign,
  type TextCase,
} from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOpenExtras } from '../../extras/open'
import { sampleFamily, useFontSamples } from '../../compile/font-samples'
import { usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import NameDialog from '../base/NameDialog.vue'
import ShiroSelect from '../base/ShiroSelect.vue'

// Publish › Export › Design (docs/export-styles, 2A + 2C, 3A, 4A + 4C): the style the edition wears,
// its fonts, chapter opening, scene breaks and heading image, then every element one by one. A
// shipped style is never changed: the first change makes the writer's copy.
const { t } = useI18n()
const pub = usePublishStore()
const workspace = useWorkspaceStore()
const emit = defineEmits<{ gallery: [] }>()
// Styles from other writers are found in Extras; sharing yours stays here.
const openExtras = useOpenExtras()

const current = computed(() => pub.style.style)
const builtin = computed(() => pub.style.home === 'builtin')
const yours = computed(() => pub.styles.filter((x) => x.home !== 'builtin'))
const BUILTIN_IDS = new Set(BUILTIN_STYLES.map((s) => s.id))
const shipped = computed(() =>
  pub.styles.filter((x) => BUILTIN_IDS.has(x.style.id) && x.home === 'builtin'),
)
/** The style worked out as the renderers see it, Classic included, for every element's values. */
const design = computed(() => designOf({ ...current.value, id: `${current.value.id}~` })!)

watch(
  () => pub.fonts,
  (fonts) => {
    const v = workspace.vault
    useFontSamples(fonts, v ? (p) => v.fs.readBytes(p) : undefined)
  },
  { immediate: true },
)

const japanese = computed(() => workspace.vault?.project.language === 'ja')
/** Characters by lines, as the prizes ask most often; any other is typed in. */
const GRIDS = ['40x40', '42x34', '40x36', '30x40', '20x20']
const gridKey = computed(() => {
  const g = pub.settings.grid
  return g ? `${g.chars}x${g.lines}` : ''
})
function setGrid(v: string) {
  const [chars, lines] = v.split('x').map(Number)
  pub.update({ grid: chars && lines ? { chars, lines } : undefined })
}
function setGridSide(k: 'chars' | 'lines', e: Event) {
  const v = Math.round((e.target as HTMLInputElement).valueAsNumber)
  const g = pub.settings.grid
  if (g && v >= 10 && v <= 60) pub.update({ grid: { ...g, [k]: v } })
}

const change = (patch: Partial<ExportStyle>) => void pub.changeStyle(patch)

// ------------------------------------------------------------ fonts
const families = computed(() => {
  const own = [...new Set(pub.fonts.map((f) => f.family))]
  return {
    library: FONT_LIBRARY.filter(
      (f) => !f.script || f.script === workspace.vault?.project.language,
    ).map((f) => f.family),
    own,
  }
})
const eachFont = ref(false)
const fontInput = ref<HTMLInputElement>()
async function onFont(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  ;(e.target as HTMLInputElement).value = ''
  if (!file) return
  const family = await pub.importFont(file)
  if (family) {
    eachFont.value = true
    change({ fonts: { ...current.value.fonts, body: family } })
  }
}
const pairingOn = (p: { heading: string; body: string }) =>
  current.value.fonts.heading === p.heading && current.value.fonts.body === p.body

// ------------------------------------------------------------ heading image
const imageInput = ref<HTMLInputElement>()
function onImage(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  ;(e.target as HTMLInputElement).value = ''
  if (file) void pub.setHeadingImage(file)
}

// ------------------------------------------------------------ scene breaks
function chooseOrnament(id: string | null) {
  if (id) change({ ornament: id })
  else change({ ornament: undefined })
}

// ------------------------------------------------------------ every element (2C)
const picked = computed<ElementId>({
  get: () => pub.element ?? 'title',
  set: (v) => (pub.element = v),
})
const el = computed<ElementStyle>(() => design.value.elements[picked.value])
const own = computed(() => current.value.elements?.[picked.value])
const setEl = (patch: Partial<ElementStyle>) => void pub.changeElement(picked.value, patch)
const SIZES = [0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.1, 1.2, 1.35, 1.5, 1.75, 2, 2.4, 3, 4]
const SPACES = [0, 0.5, 1, 1.5, 2, 3, 4, 6, 8]
const TRACKS = [0, 0.02, 0.04, 0.08, 0.12, 0.2]
const ALIGNS: TextAlign[] = ['left', 'center', 'right', 'justify']
const CASES: TextCase[] = ['normal', 'upper', 'small-caps']
const fontOf = (e: ElementStyle) => e.font ?? 'body'
/** A list of choices with the element's own value in it, wherever it came from. */
const withValue = (list: number[], v: number | undefined) =>
  [...new Set([...list, v ?? 0])].sort((a, b) => a - b)

// ------------------------------------------------------------ the writer's styles
const renaming = ref(false)
const removing = ref(false)

/** A small drawing of each chapter opening: where its number, title, rules and image sit. */
function openingSvg(id: OpeningId): string {
  const ink = 'currentColor'
  const line = (y: number, w = 44, x = 18) =>
    `<rect x="${x}" y="${y}" width="${w}" height="2.4" rx="1.2" fill="${ink}" opacity=".35"/>`
  const body = (y0: number) =>
    [0, 6, 12, 18].map((d) => line(y0 + d, d === 0 ? 38 : 44, d === 0 ? 24 : 18)).join('')
  const parts: Record<OpeningId, string> = {
    classic: `<text x="40" y="22" font-size="6" text-anchor="middle" fill="${ink}">CHAPTER ONE</text><rect x="22" y="27" width="36" height="4" rx="2" fill="${ink}"/>${body(42)}`,
    number: `<text x="40" y="32" font-size="22" text-anchor="middle" fill="${ink}">1</text><rect x="26" y="37" width="28" height="3" rx="1.5" fill="${ink}"/>${body(48)}`,
    flush: `<text x="18" y="22" font-size="6" fill="${ink}">ONE</text><rect x="18" y="26" width="34" height="5" rx="2" fill="${ink}"/>${body(42)}`,
    band: `<rect x="10" y="8" width="60" height="18" fill="${ink}" opacity=".25"/><rect x="22" y="31" width="36" height="4" rx="2" fill="${ink}"/>${body(44)}`,
    ornament: `<path d="M40 22c-5-3-7-6-5-8 1.4-1.5 3.6-1 5 1.2 1.4-2.2 3.6-2.7 5-1.2 2 2 0 5-5 8z" fill="${ink}"/><rect x="22" y="27" width="36" height="4" rx="2" fill="${ink}"/>${body(42)}`,
    rule: `<rect x="18" y="14" width="44" height="1" fill="${ink}"/><rect x="22" y="19" width="36" height="4" rx="2" fill="${ink}"/><rect x="18" y="27" width="44" height="1" fill="${ink}"/>${body(40)}`,
    sink: `<text x="40" y="36" font-size="6" text-anchor="middle" fill="${ink}">CHAPTER ONE</text><rect x="22" y="41" width="36" height="4" rx="2" fill="${ink}"/>${body(56)}`,
    title: `<rect x="20" y="22" width="40" height="5" rx="2" fill="${ink}"/>${body(40)}`,
  }
  return `<svg viewBox="0 0 80 84" aria-hidden="true">${parts[id]}</svg>`
}
</script>

<template>
  <div class="design">
    <!-- Japanese: vertical lines, and the page a prize asks for -->
    <section v-if="japanese" class="shiro-island" data-testid="japanese-layout">
      <h3 class="t-section-title">{{ t('japanese.export.title') }}</h3>
      <label class="ja-row">
        <span>
          <b>{{ t('japanese.export.vertical') }}</b>
          <small class="hint">{{ t('japanese.export.verticalHint') }}</small>
        </span>
        <input
          type="checkbox"
          :checked="!!pub.settings.vertical"
          data-testid="export-vertical"
          @change="pub.update({ vertical: !pub.settings.vertical })"
        />
      </label>
      <template v-if="pub.settings.format === 'docx'">
        <div class="ja-row">
          <span>
            <b id="ja-grid">{{ t('japanese.export.grid') }}</b>
            <small class="hint">{{ t('japanese.export.gridHint') }}</small>
          </span>
          <ShiroSelect
            :value="gridKey"
            aria-labelledby="ja-grid"
            class="ja-select"
            data-testid="export-grid"
            @change="setGrid"
          >
            <option value="">{{ t('japanese.export.free') }}</option>
            <option v-for="g in GRIDS" :key="g" :value="g">{{ g.replace('x', ' × ') }}</option>
            <option v-if="gridKey && !GRIDS.includes(gridKey)" :value="gridKey">
              {{ gridKey.replace('x', ' × ') }}
            </option>
          </ShiroSelect>
        </div>
        <div v-if="pub.settings.grid" class="ja-grid">
          <label v-for="k in ['chars', 'lines'] as const" :key="k">
            {{ t(`japanese.export.${k}`) }}
            <input
              class="shiro-input"
              type="number"
              min="10"
              max="60"
              :value="pub.settings.grid[k]"
              :data-testid="`export-grid-${k}`"
              @change="setGridSide(k, $event)"
            />
          </label>
        </div>
      </template>
    </section>
    <!-- Style -->
    <section class="shiro-island" data-testid="style-gallery">
      <h3 class="t-section-title">{{ t('publish.export.design.style') }}</h3>
      <p class="kicker">{{ t('publish.export.design.builtIn') }}</p>
      <div class="cards" role="radiogroup" :aria-label="t('publish.export.design.builtIn')">
        <button
          v-for="x in shipped"
          :key="x.style.id"
          type="button"
          role="radio"
          class="card style-card"
          :aria-checked="current.id === x.style.id"
          :class="{ on: current.id === x.style.id }"
          :data-style="x.style.id"
          @click="pub.chooseStyle(x.style.id)"
        >
          <span class="s-label" :style="{ fontFamily: sampleFamily(x.style.fonts.heading) }"
            >1</span
          >
          <span class="s-title" :style="{ fontFamily: sampleFamily(x.style.fonts.heading) }">{{
            x.style.name
          }}</span>
          <span class="s-body" :style="{ fontFamily: sampleFamily(x.style.fonts.body) }">{{
            t('publish.export.design.sample')
          }}</span>
        </button>
      </div>
      <template v-if="yours.length">
        <p class="kicker">{{ t('publish.export.design.yours') }}</p>
        <div class="cards" role="radiogroup" :aria-label="t('publish.export.design.yours')">
          <button
            v-for="x in yours"
            :key="`${x.home}-${x.style.id}`"
            type="button"
            role="radio"
            class="card style-card"
            :aria-checked="current.id === x.style.id"
            :class="{ on: current.id === x.style.id }"
            :data-style="x.style.id"
            @click="pub.chooseStyle(x.style.id)"
          >
            <span class="s-label" :style="{ fontFamily: sampleFamily(x.style.fonts.heading) }"
              >1</span
            >
            <span class="s-title" :style="{ fontFamily: sampleFamily(x.style.fonts.heading) }">{{
              x.style.name
            }}</span>
            <span class="s-where">{{
              x.home === 'series'
                ? t('publish.export.design.inSeries')
                : t('publish.export.design.inBook')
            }}</span>
          </button>
        </div>
      </template>
      <p v-if="builtin" class="hint">
        {{
          t('publish.export.design.copyNote', {
            where: workspace.series
              ? t('publish.export.design.whereSeries')
              : t('publish.export.design.whereBook'),
          })
        }}
      </p>
      <div class="row-actions">
        <template v-if="!builtin">
          <button type="button" class="link" @click="renaming = true">
            {{ t('publish.export.design.renameStyle') }}
          </button>
          <button type="button" class="link" @click="removing = true">
            {{ t('publish.export.design.deleteStyle') }}
          </button>
        </template>
        <button
          type="button"
          class="link"
          data-testid="style-gallery-open"
          @click="openExtras('styles')"
        >
          {{ t('extras.browseStyles') }}
        </button>
        <button type="button" class="link" data-testid="style-share-open" @click="emit('gallery')">
          {{ t('extras.shareStyle') }}
        </button>
      </div>
    </section>

    <!-- Fonts -->
    <section class="shiro-island" data-testid="style-fonts">
      <h3 class="t-section-title">{{ t('publish.export.design.fonts') }}</h3>
      <p class="kicker">{{ t('publish.export.design.pairings') }}</p>
      <div class="cards pairs" role="radiogroup" :aria-label="t('publish.export.design.pairings')">
        <button
          v-for="p in FONT_PAIRINGS"
          :key="p.id"
          type="button"
          role="radio"
          class="card pair"
          :aria-checked="pairingOn(p)"
          :class="{ on: pairingOn(p) }"
          :data-pairing="p.id"
          @click="change({ fonts: { heading: p.heading, body: p.body } })"
        >
          <span class="p-head" :style="{ fontFamily: sampleFamily(p.heading) }">{{
            p.heading
          }}</span>
          <span class="p-body" :style="{ fontFamily: sampleFamily(p.body) }"
            >{{ p.body === p.heading ? '' : `${p.body}. `
            }}{{ t('publish.export.design.sample') }}</span
          >
        </button>
      </div>
      <button
        type="button"
        class="link"
        :aria-expanded="eachFont"
        data-testid="choose-each-font"
        @click="eachFont = !eachFont"
      >
        {{ t('publish.export.design.chooseEach') }}
      </button>
      <div v-if="eachFont" class="each">
        <label v-for="k in ['heading', 'body'] as const" :key="k" class="opt">
          <span>{{ t(`publish.export.design.${k}`) }}</span>
          <ShiroSelect
            :value="current.fonts[k]"
            :aria-label="t(`publish.export.design.${k}`)"
            :data-testid="`font-${k}`"
            @change="change({ fonts: { ...current.fonts, [k]: $event } })"
          >
            <optgroup v-if="families.own.length" :label="t('publish.export.design.imported')">
              <option v-for="f in families.own" :key="f" :value="f">{{ f }}</option>
            </optgroup>
            <optgroup :label="t('publish.export.design.fonts')">
              <option v-for="f in families.library" :key="f" :value="f">{{ f }}</option>
            </optgroup>
          </ShiroSelect>
        </label>
        <ul v-if="pub.fonts.length" class="imported">
          <li v-for="f in pub.fonts" :key="f.path">
            <span :style="{ fontFamily: sampleFamily(f.family) }"
              >{{ f.family }} {{ f.subfamily }}</span
            >
            <small :class="{ bad: f.embedding === 'restricted' }">{{
              t(`publish.export.design.licence.${f.embedding}`)
            }}</small>
          </li>
        </ul>
        <button
          type="button"
          class="shiro-button"
          data-testid="import-font"
          @click="fontInput?.click()"
        >
          {{ t('publish.export.design.importFont') }}
        </button>
        <input
          ref="fontInput"
          type="file"
          accept=".ttf,.otf,font/ttf,font/otf"
          hidden
          @change="onFont"
        />
        <p class="hint">{{ t('publish.export.design.importHint') }}</p>
        <p v-if="pub.fontError" class="hint error" role="alert">
          {{
            pub.fontError === 'licence'
              ? t('publish.export.design.fontLicence')
              : t('publish.export.design.fontType')
          }}
        </p>
      </div>
    </section>

    <!-- Chapter opening -->
    <section class="shiro-island" data-testid="style-openings">
      <h3 class="t-section-title">{{ t('publish.export.design.opening') }}</h3>
      <div
        class="cards openings"
        role="radiogroup"
        :aria-label="t('publish.export.design.opening')"
      >
        <!-- eslint-disable vue/no-v-html -->
        <button
          v-for="o in OPENINGS"
          :key="o"
          type="button"
          role="radio"
          class="card opening"
          :aria-checked="current.opening === o"
          :class="{ on: current.opening === o }"
          :data-opening="o"
          @click="change({ opening: o })"
        >
          <span class="mini" v-html="openingSvg(o)" />
          <span class="o-name">{{ t(`publish.export.design.openings.${o}`) }}</span>
        </button>
        <!-- eslint-enable vue/no-v-html -->
      </div>
    </section>

    <!-- Between scenes -->
    <section class="shiro-island" data-testid="style-ornaments">
      <h3 class="t-section-title">{{ t('publish.export.design.sceneBreak') }}</h3>
      <div
        class="cards ornaments"
        role="radiogroup"
        :aria-label="t('publish.export.design.sceneBreak')"
      >
        <!-- eslint-disable vue/no-v-html -->
        <button
          v-for="o in ORNAMENTS"
          :key="o.id"
          type="button"
          role="radio"
          class="card orn"
          :aria-checked="current.ornament === o.id"
          :class="{ on: current.ornament === o.id }"
          :title="t(`publish.export.design.ornaments.${o.id}`)"
          :aria-label="t(`publish.export.design.ornaments.${o.id}`)"
          :data-ornament="o.id"
          @click="chooseOrnament(o.id)"
          v-html="ornamentSvgInline(o)"
        />
        <!-- eslint-enable vue/no-v-html -->
      </div>
      <div class="opt">
        <label class="check-row">
          <input type="radio" :checked="!current.ornament" @change="chooseOrnament(null)" />
          <span>{{ t('publish.export.design.textBreak') }}</span>
        </label>
        <ShiroSelect
          class="inline"
          :value="current.sceneBreak ?? pub.settings.sceneBreak"
          :aria-label="t('publish.export.design.textBreak')"
          :disabled="!!current.ornament"
          @change="change({ sceneBreak: $event })"
        >
          <option v-for="b in TEXT_BREAKS" :key="b" :value="b">
            {{ b || t('publish.export.blankLine') }}
          </option>
        </ShiroSelect>
      </div>
    </section>

    <!-- Heading image and first lines -->
    <section class="shiro-island">
      <h3 class="t-section-title">{{ t('publish.export.design.headingImage') }}</h3>
      <p class="hint">{{ t('publish.export.design.headingImageHint') }}</p>
      <div class="row-actions">
        <span v-if="current.headingImage" class="path">{{
          current.headingImage.replace(/^series:/, '')
        }}</span>
        <button type="button" class="shiro-button" @click="imageInput?.click()">
          {{ t('publish.export.design.chooseImage') }}
        </button>
        <button
          v-if="current.headingImage"
          type="button"
          class="link"
          @click="pub.setHeadingImage(null)"
        >
          {{ t('publish.export.design.removeImage') }}
        </button>
        <input
          ref="imageInput"
          type="file"
          accept="image/png,image/jpeg,image/svg+xml"
          hidden
          @change="onImage"
        />
      </div>
      <h3 class="t-section-title sub-title">{{ t('publish.export.design.firstLines') }}</h3>
      <label class="opt"
        ><span>{{ t('publish.export.dropCaps') }}</span
        ><input
          type="checkbox"
          :checked="current.dropCaps ?? pub.settings.dropCaps"
          @change="change({ dropCaps: !(current.dropCaps ?? pub.settings.dropCaps) })"
      /></label>
      <label class="opt"
        ><span>{{ t('publish.export.smallCaps') }}</span
        ><input
          type="checkbox"
          :checked="current.smallCaps ?? pub.settings.smallCaps"
          @change="change({ smallCaps: !(current.smallCaps ?? pub.settings.smallCaps) })"
      /></label>
    </section>

    <!-- Every element (2C) -->
    <section class="shiro-island" data-testid="style-elements">
      <h3 class="t-section-title">{{ t('publish.export.design.elements') }}</h3>
      <p class="hint">{{ t('publish.export.design.elementsHint') }}</p>
      <div class="chips" role="radiogroup" :aria-label="t('publish.export.design.elements')">
        <button
          v-for="id in ELEMENTS"
          :key="id"
          type="button"
          role="radio"
          class="chip"
          :aria-checked="picked === id"
          :class="{ on: picked === id }"
          :data-element="id"
          @click="picked = id"
        >
          {{ t(`publish.export.design.element.${id}`) }}
        </button>
      </div>
      <div class="element" :data-editing="picked">
        <label class="opt">
          <span>{{ t('publish.export.design.font') }}</span>
          <ShiroSelect
            :value="fontOf(el)"
            :aria-label="t('publish.export.design.font')"
            @change="setEl({ font: $event })"
          >
            <option value="heading">
              {{ t('publish.export.design.fontHeading') }} ({{ current.fonts.heading }})
            </option>
            <option value="body">
              {{ t('publish.export.design.fontBody') }} ({{ current.fonts.body }})
            </option>
            <option v-for="f in [...families.own, ...families.library]" :key="f" :value="f">
              {{ f }}
            </option>
          </ShiroSelect>
        </label>
        <label class="opt">
          <span>{{ t('publish.export.design.size') }}</span>
          <ShiroSelect
            :value="String(el.size ?? 1)"
            :aria-label="t('publish.export.design.size')"
            data-testid="element-size"
            @change="setEl({ size: Number($event) })"
          >
            <option v-for="n in withValue(SIZES, el.size ?? 1)" :key="n" :value="String(n)">
              {{ Math.round(n * 100) }} %
            </option>
          </ShiroSelect>
        </label>
        <label class="opt">
          <span>{{ t('publish.export.design.align') }}</span>
          <ShiroSelect
            :value="el.align ?? 'left'"
            :aria-label="t('publish.export.design.align')"
            @change="setEl({ align: $event as TextAlign })"
          >
            <option v-for="a in ALIGNS" :key="a" :value="a">
              {{ t(`publish.export.design.aligns.${a}`) }}
            </option>
          </ShiroSelect>
        </label>
        <label class="opt">
          <span>{{ t('publish.export.design.case') }}</span>
          <ShiroSelect :value="el.case ?? 'normal'" @change="setEl({ case: $event as TextCase })">
            <option v-for="c in CASES" :key="c" :value="c">
              {{ t(`publish.export.design.cases.${c}`) }}
            </option>
          </ShiroSelect>
        </label>
        <label class="opt"
          ><span>{{ t('publish.export.design.italic') }}</span
          ><input type="checkbox" :checked="!!el.italic" @change="setEl({ italic: !el.italic })"
        /></label>
        <label class="opt"
          ><span>{{ t('publish.export.design.bold') }}</span
          ><input type="checkbox" :checked="!!el.bold" @change="setEl({ bold: !el.bold })"
        /></label>
        <label class="opt">
          <span>{{ t('publish.export.design.tracking') }}</span>
          <ShiroSelect
            :value="String(el.tracking ?? 0)"
            @change="setEl({ tracking: Number($event) })"
          >
            <option v-for="n in withValue(TRACKS, el.tracking)" :key="n" :value="String(n)">
              {{ n }} em
            </option>
          </ShiroSelect>
        </label>
        <label v-for="k in ['above', 'below'] as const" :key="k" class="opt">
          <span>{{ t(`publish.export.design.${k}`) }}</span>
          <ShiroSelect :value="String(el[k] ?? 0)" @change="setEl({ [k]: Number($event) })">
            <option v-for="n in withValue(SPACES, el[k])" :key="n" :value="String(n)">
              {{ t('publish.export.design.lines', { n }) }}
            </option>
          </ShiroSelect>
        </label>
        <label v-if="picked === 'body'" class="opt">
          <span>{{ t('publish.export.design.indent') }}</span>
          <ShiroSelect
            :value="String(el.indent ?? 1.5)"
            @change="setEl({ indent: Number($event) })"
          >
            <option
              v-for="n in withValue([0, 0.5, 1, 1.5, 2, 3], el.indent ?? 1.5)"
              :key="n"
              :value="String(n)"
            >
              {{ n }} em
            </option>
          </ShiroSelect>
        </label>
        <button v-if="own" type="button" class="link" @click="pub.changeElement(picked, null)">
          {{ t('publish.export.design.resetElement') }}
        </button>
      </div>
    </section>

    <NameDialog
      v-model:open="renaming"
      :title="t('publish.export.design.renameStyle')"
      :label="t('publish.export.design.style')"
      :initial="current.name"
      @submit="pub.renameStyle($event)"
    />
    <ConfirmDialog
      v-model:open="removing"
      :title="t('publish.export.design.deleteStyleConfirm', { name: current.name })"
      :action="t('publish.export.design.deleteStyle')"
      @confirm="pub.deleteStyle(current.id)"
    />
  </div>
</template>

<style scoped>
.ja-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 6px 0;
  font: var(--type-ui-body);
}
.ja-row b,
.ja-row small {
  display: block;
}
.ja-row b {
  font-weight: 500;
}
.ja-select {
  flex: none;
  min-width: 112px;
}
.ja-grid {
  display: flex;
  gap: 16px;
  padding: 6px 0;
  font: var(--type-ui-meta);
}
.ja-grid .shiro-input {
  width: 72px;
  margin-left: 6px;
}
.design {
  display: contents;
}
.kicker {
  margin: 10px 0 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
  gap: 6px;
}
.cards.pairs {
  grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
  margin-bottom: 8px;
}
.cards.ornaments {
  grid-template-columns: repeat(auto-fill, minmax(56px, 1fr));
}
.card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 10px 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  text-align: center;
  cursor: pointer;
}
.card:hover {
  background: var(--hover);
}
.card.on {
  background: var(--ink);
  color: var(--on-ink);
}
.s-label {
  font-size: 20px;
  line-height: 1;
}
.s-title {
  font-size: 15px;
}
.s-body,
.s-where {
  font-size: 11px;
  line-height: 14px;
  opacity: 0.75;
}
.pair {
  align-items: flex-start;
  text-align: left;
}
.p-head {
  font-size: 16px;
  line-height: 20px;
}
.p-body {
  font-size: 12px;
  line-height: 16px;
  opacity: 0.8;
}
.opening .mini {
  display: block;
  width: 56px;
  height: 58px;
}
.opening .mini :deep(svg) {
  width: 100%;
  height: 100%;
}
.o-name {
  font: var(--type-ui-meta);
}
.orn {
  height: 44px;
  justify-content: center;
}
.orn :deep(svg) {
  width: 32px;
  height: 20px;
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
.check-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.hint {
  margin: 6px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.hint.error,
.bad {
  color: var(--danger);
}
.row-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 10px;
}
.path {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}
.link {
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.each {
  margin-top: 8px;
}
.imported {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 8px 0;
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
}
.imported small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.sub-title {
  margin-top: 18px;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 10px 0;
}
.chip {
  padding: 4px 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  cursor: pointer;
}
.chip.on {
  background: var(--ink);
  color: var(--on-ink);
}
</style>
