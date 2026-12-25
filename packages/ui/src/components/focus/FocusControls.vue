<script setup lang="ts">
import {
  Droplets,
  Keyboard,
  KeyboardMusic,
  Feather,
  LaptopMinimal,
  Music,
  Paintbrush,
  Pause,
  Play,
  Plus,
  SkipForward,
  TreeDeciduous,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-vue-next'
import { computed, ref, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { FOCUS_FONTS, KEY_SETS, TYPING_EFFECTS, say, type KeySet } from '../../focus/collection'
import { ACCEPT } from '../../focus/myspace'
import { DRIVERS, SKY_HOLDS } from '../../focus/synthwave'
import { chosenFont, fontCss, fontLabel, fontPreviewCss } from '../../focus/fonts'
import {
  LOOK_DEFAULT,
  PAGE_SIZES,
  PAGE_TINTS,
  type FocusSection,
  type PageFont,
  type PageLook,
} from '../../focus/page'
import { focusAudio } from '../../focus/runtime'
import { whilePicking } from '../../focus/session'
import { useBackend } from '../../backend/types'
import { useFocusStore } from '../../stores/focus'
import { useUiStore } from '../../stores/ui'
import ShiroSelect from '../base/ShiroSelect.vue'
import FocusSprint from './FocusSprint.vue'
import FocusThumb from './FocusThumb.vue'
import TypewriterIcon from './TypewriterIcon.vue'

// One of focus's menus (docs/focus/README.md), from the tab on the page's edge or the ensō's
// ring: one or more parts of the settings, in order. Every change shows at once; nothing needs
// saving.

defineProps<{ sections: FocusSection[]; part: string; testid: string }>()
const emit = defineEmits<{ choose: [] }>()
const { t, locale } = useI18n()
const focus = useFocusStore()
const ui = useUiStore()
const choose = () => emit('choose')
const dark = computed(
  () =>
    ui.theme === 'ink' ||
    (ui.theme === 'system' && !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches),
)

const name = (l: { en: string; fr?: string } | undefined) => say(l, locale.value)
const collection = computed(() => focus.collection)
const mineOpen = computed(() => collection.value?.id === 'my-space')
const backend = useBackend()
/** The nook shows only its free part: the rest comes with a plan (never said on a store build). */
const inCloud = computed(
  () => !!collection.value && focus.narrowed.has(collection.value.id) && !backend.store,
)
const ownIds = computed(() => new Set(focus.mine.map((m) => m.id)))
const sceneOf = (c: NonNullable<typeof collection.value>) =>
  c.scenes.find((s) => s.id === focus.prefs.scenes[c.id]) ?? c.scenes[0] ?? null

const fileInput = ref<HTMLInputElement | null>(null)
const pickAs = ref<'background' | 'music'>('background')
const refused = ref<string[]>([])
function pick(as: 'background' | 'music') {
  pickAs.value = as
  refused.value = []
  if (fileInput.value) {
    fileInput.value.accept = ACCEPT[as]
    fileInput.value.value = ''
    whilePicking(fileInput.value)
    fileInput.value.click()
  }
}
async function onFiles(e: Event) {
  const files = [...((e.target as HTMLInputElement).files ?? [])]
  if (files.length) refused.value = await focus.addMine(files, pickAs.value)
}

const level = (k: 'music' | 'keys' | 'ambience' | 'veil', e: Event) =>
  focus.set({ [k]: Number((e.target as HTMLInputElement).value) / 100 })
const FADERS = [
  { k: 'music', label: 'focus.music', aria: 'focus.musicLevel' },
  { k: 'ambience', label: 'focus.ambience', aria: 'focus.ambienceLevel' },
  { k: 'keys', label: 'focusPanel.keys', aria: 'focus.keysLevel' },
  { k: 'veil', label: 'focusPanel.glass', aria: 'focusPanel.glassLevel' },
] as const
/** The track's name, or that it is downloading, or what plays while it cannot. */
const musicNote = computed(() => {
  const tr = focus.track
  if (!tr) return t('focus.noMusic')
  const state = focus.downloads[tr.id]
  if (state === 'loading') return t('focus.downloading', { name: name(tr.title) })
  if (state === 'failed') {
    const instead = focus.playing
    return instead
      ? t('focus.downloadFailed', { name: name(tr.title), instead: name(instead.title) })
      : t('focus.downloadFailedNone', { name: name(tr.title) })
  }
  return name(tr.title)
})
const KEY_ICONS: Record<KeySet, Component> = {
  typewriter: TypewriterIcon,
  mech: Keyboard,
  soft: LaptopMinimal,
  wood: TreeDeciduous,
  brush: Paintbrush,
  drops: Droplets,
  tuned: KeyboardMusic,
  felt: Feather,
  off: VolumeX,
}
const keyOptions = computed(() =>
  KEY_SETS.map((k) => ({
    value: k,
    label: t(`focus.keys.${k}`),
    short: t(`focus.keysShort.${k}`),
    icon: KEY_ICONS[k],
  })),
)
/** Each level's icon; the keys show the sound chosen. */
const FADER_ICONS = computed<Record<'music' | 'ambience' | 'keys' | 'veil', Component>>(() => ({
  music: Music,
  ambience: Waves,
  keys: KEY_ICONS[focus.keySet],
  veil: Waves,
}))
function setKeys(v: KeySet) {
  focus.set({ keySet: v === collection.value?.keys ? null : v })
  void focusAudio().preview(v)
}

// The page: its tint, font, size and corners, kept for this nook.
const look = computed<PageLook>(() => focus.look ?? LOOK_DEFAULT)
function setLook(patch: Partial<PageLook>) {
  focus.setLook(patch, LOOK_DEFAULT)
}
// The page's font: the nook's own until the writer picks one of the standard set, or the editor's.
const fontNow = computed(() => chosenFont(look.value.font, collection.value))
/** Each font, named and set in itself: the nook's own first, the editor's last. */
const fontOptions = computed(() => [
  ...(collection.value?.font
    ? [
        {
          value: 'nook' as PageFont,
          label: t('focusPanel.fontNook', { name: fontLabel(collection.value.font) }),
          css: fontCss(collection.value.font, collection.value.id),
        },
      ]
    : []),
  ...FOCUS_FONTS.map((f) => ({
    value: f as PageFont,
    label: fontLabel(f),
    css: fontPreviewCss(f),
  })),
  { value: 'editor' as PageFont, label: t('focusPanel.fontEditor'), css: '' },
])
function pickFont(f: PageFont) {
  setLook({ font: f === (collection.value?.font ? 'nook' : 'editor') ? null : f })
}
function resetPage() {
  focus.setLook(null, LOOK_DEFAULT)
  focus.setPlace(null)
}

const setEditor = (patch: { typewriter?: boolean; dim?: boolean }) => ui.setEditor(patch)
</script>

<template>
  <div class="focus-panel focus-pop" :data-name="part" :data-testid="testid">
    <template v-for="section in sections" :key="section">
      <!-- Font: the standard set, the nook's own, or the editor's, each shown in itself. -->
      <template v-if="section === 'font'">
        <small class="kicker">{{ t('focusPanel.font') }}</small>
        <div
          class="font-list"
          role="radiogroup"
          :aria-label="t('focusPanel.font')"
          data-testid="focus-font"
        >
          <button
            v-for="o in fontOptions"
            :key="o.value"
            type="button"
            role="radio"
            class="font-option"
            :aria-checked="fontNow === o.value"
            :style="o.css ? { fontFamily: o.css } : undefined"
            :data-testid="`focus-font-${o.value}`"
            @click="pickFont(o.value)"
          >
            {{ o.label }}
          </button>
        </div>
      </template>

      <!-- Size and what sits behind the text. -->
      <template v-else-if="section === 'size'">
        <small class="kicker">{{ t('focusPanel.size') }}</small>
        <div
          class="shiro-segmented small sizes"
          role="radiogroup"
          :aria-label="t('focusPanel.size')"
          data-testid="focus-size"
        >
          <button
            type="button"
            role="radio"
            :aria-checked="!look.size"
            data-testid="focus-size-editor"
            @click="setLook({ size: null })"
          >
            {{ t('focusPanel.sizeEditor') }}
          </button>
          <button
            v-for="z in PAGE_SIZES"
            :key="z"
            type="button"
            role="radio"
            :aria-checked="look.size === z"
            :data-testid="`focus-size-${z}`"
            @click="setLook({ size: z })"
          >
            {{ z }}
          </button>
        </div>
      </template>

      <!-- What sits behind the text, and the page's corners. -->
      <template v-else-if="section === 'look'">
        <small class="kicker">{{ t('focusPanel.behind') }}</small>
        <div class="row">
          <span class="label">{{ t('focusPanel.tint') }}</span>
          <div class="shiro-segmented small" role="radiogroup" :aria-label="t('focusPanel.tint')">
            <button
              v-for="x in PAGE_TINTS"
              :key="x"
              type="button"
              role="radio"
              :aria-checked="look.tint === x"
              :data-testid="`focus-tint-${x}`"
              @click="setLook({ tint: x })"
            >
              {{ t(`focusPanel.tints.${x}`) }}
            </button>
          </div>
        </div>
        <div class="mixer">
          <label v-for="f in FADERS.filter((x) => ['veil'].includes(x.k))" :key="f.k" class="fader">
            <input
              type="range"
              min="0"
              max="100"
              :value="Math.round(focus.prefs[f.k] * 100)"
              :aria-label="t(f.aria)"
              :disabled="f.k === 'keys' && focus.keySet === 'off'"
              :data-testid="f.k === 'veil' ? 'focus-veil' : `focus-${f.k}-level`"
              @input="level(f.k, $event)"
            />
            <span>{{ t(f.label) }}</span>
          </label>
        </div>
        <div class="row">
          <span class="label">{{ t('focusPanel.corners') }}</span>
          <input
            type="range"
            min="0"
            max="24"
            :value="look.radius"
            :aria-label="t('focusPanel.corners')"
            data-testid="focus-corners"
            @input="setLook({ radius: Number(($event.target as HTMLInputElement).value) })"
          />
        </div>
        <p class="hint">{{ t('focusPanel.pageHint') }}</p>
        <button
          type="button"
          class="shiro-link quiet-link"
          data-testid="focus-page-reset"
          @click="resetPage"
        >
          {{ t('focusPanel.resetPage') }}
        </button>
      </template>

      <!-- The backdrop: the nook, the ones picked lately, its scenes. The ensō's column names the
           nook and lists them all itself, and asks for the scenes alone. -->
      <template v-else-if="section === 'backdrop' || section === 'scenes'">
        <!-- The nook, and the ones picked lately for a quick switch. -->
        <div v-if="section === 'backdrop'" class="nook">
          <span class="nook-cover">
            <FocusThumb
              v-if="focus.scene"
              :key="focus.scene.id"
              :scene="focus.scene"
              :dark="dark"
            />
          </span>
          <span class="label">
            <small class="kicker">{{ t('focusPanel.nook') }}</small>
            <b data-testid="focus-nook-name">{{
              collection ? name(collection.name) : t('focusPanel.chooser.none')
            }}</b>
          </span>
          <button
            type="button"
            class="shiro-button small"
            :title="t('focusPanel.changeNook')"
            data-testid="focus-change"
            @click="choose"
          >
            {{ t('focusPanel.change') }}
          </button>
        </div>
        <div v-if="section === 'backdrop' && focus.recent.length" class="recents">
          <small class="kicker">{{ t('focusPanel.recent') }}</small>
          <div class="recent-row">
            <button
              v-for="c in focus.recent.slice(0, 4)"
              :key="c.id"
              type="button"
              class="recent"
              :aria-label="name(c.name)"
              :title="name(c.name)"
              :data-testid="`focus-recent-${c.id}`"
              @click="focus.pickCollection(c.id)"
            >
              <FocusThumb v-if="sceneOf(c)" :scene="sceneOf(c)!" :dark="dark" />
            </button>
          </div>
        </div>

        <template v-if="collection">
          <div class="scenes" role="radiogroup" :aria-label="t('focus.scenes')">
            <button
              v-if="mineOpen"
              type="button"
              class="scene add"
              :title="t('focus.addBackgroundHint')"
              data-testid="focus-add-background"
              @click="pick('background')"
            >
              <Plus :size="16" :stroke-width="1.8" />
              <span>{{ t('focus.addBackground') }}</span>
            </button>
            <div v-for="s in collection.scenes" :key="s.id" class="scene-cell">
              <button
                type="button"
                class="scene"
                role="radio"
                :aria-checked="focus.scene?.id === s.id"
                :aria-label="name(s.name)"
                :title="s.description ? `${name(s.name)}. ${name(s.description)}` : name(s.name)"
                :data-testid="`focus-scene-${s.id}`"
                @click="focus.pickScene(s.id)"
              >
                <FocusThumb :scene="s" :dark="dark" />
              </button>
              <button
                v-if="ownIds.has(s.id)"
                type="button"
                class="remove"
                :aria-label="t('focus.remove', { name: name(s.name) })"
                :title="t('focus.remove', { name: name(s.name) })"
                @click="focus.removeMine(s.id)"
              >
                <X :size="12" :stroke-width="2" />
              </button>
            </div>
          </div>
          <p v-if="refused.length" class="refused" role="alert">
            {{ t('focus.refused', { names: refused.join(', ') }) }}
          </p>
          <div v-if="inCloud" class="in-cloud" data-testid="focus-in-cloud">
            <p>{{ t('focusPanel.inCloudMore') }}</p>
            <button
              v-if="!backend.store"
              type="button"
              class="shiro-button small"
              data-testid="focus-see-plans"
              @click="ui.plans = {}"
            >
              {{ t('extras.seePlans') }}
            </button>
          </div>

          <!-- The drive: who is at the wheel, and whether the night turns or holds. -->
          <section v-if="collection.id === 'synthwave'" class="section" data-testid="focus-drive">
            <small class="kicker">{{ t('focus.drive.title') }}</small>
            <div class="row">
              <span class="label">{{ t('focus.drive.driver') }}</span>
              <div
                class="shiro-segmented small"
                role="radiogroup"
                :aria-label="t('focus.drive.driver')"
              >
                <button
                  v-for="x in DRIVERS"
                  :key="x"
                  type="button"
                  role="radio"
                  :aria-checked="focus.prefs.driver === x"
                  :data-testid="`focus-driver-${x}`"
                  @click="focus.set({ driver: x })"
                >
                  {{ t(`focus.drive.drivers.${x}`) }}
                </button>
              </div>
            </div>
            <div class="row">
              <span class="label">{{ t('focus.drive.sky') }}</span>
              <div
                class="shiro-segmented small"
                role="radiogroup"
                :aria-label="t('focus.drive.sky')"
              >
                <button
                  v-for="x in SKY_HOLDS"
                  :key="x"
                  type="button"
                  role="radio"
                  :aria-checked="focus.prefs.sky === x"
                  :data-testid="`focus-sky-${x}`"
                  @click="focus.set({ sky: x })"
                >
                  {{ t(`focus.drive.skies.${x}`) }}
                </button>
              </div>
            </div>
          </section>

          <!-- The train: how fast it goes, and whether the writing pushes it. At the station it waits. -->
          <section
            v-if="collection.id === 'midnight-train' && focus.scene?.id !== 'station'"
            class="section"
            data-testid="focus-train"
          >
            <small class="kicker">{{ t('focus.train.title') }}</small>
            <div class="row">
              <span class="label">{{ t('focus.train.speed') }}</span>
              <input
                type="range"
                min="0"
                max="100"
                :value="Math.round(focus.prefs.trainSpeed * 100)"
                :aria-label="t('focus.train.speed')"
                data-testid="focus-train-speed"
                @input="
                  focus.set({
                    trainSpeed: Number(($event.target as HTMLInputElement).value) / 100,
                  })
                "
              />
            </div>
            <div class="row">
              <span class="label">{{ t('focus.train.follows') }}</span>
              <button
                type="button"
                role="switch"
                class="switch"
                :aria-checked="focus.prefs.trainFollows"
                :aria-label="t('focus.train.follows')"
                data-testid="focus-train-follows"
                @click="focus.set({ trainFollows: !focus.prefs.trainFollows })"
              />
            </div>
            <div class="row">
              <span class="label">{{ t('focus.train.sway') }}</span>
              <button
                type="button"
                role="switch"
                class="switch"
                :aria-checked="focus.prefs.trainSway"
                :aria-label="t('focus.train.sway')"
                data-testid="focus-train-sway"
                @click="focus.set({ trainSway: !focus.prefs.trainSway })"
              />
            </div>
          </section>
        </template>
      </template>

      <!-- Music and the nook's own sound. -->
      <template v-else-if="section === 'sound'">
        <!-- The title, and Hush as a speaker beside it. -->
        <div class="sound-head">
          <small class="kicker">{{ t('focusPanel.sound') }}</small>
          <button
            type="button"
            class="toggle hush"
            :aria-pressed="focus.prefs.hushed"
            :aria-label="focus.prefs.hushed ? t('focus.soundBack') : t('focus.hush')"
            :title="focus.prefs.hushed ? t('focus.soundBack') : t('focus.hush')"
            data-testid="focus-hush"
            @click="focus.set({ hushed: !focus.prefs.hushed })"
          >
            <VolumeX v-if="focus.prefs.hushed" :size="15" :stroke-width="1.8" />
            <Volume2 v-else :size="15" :stroke-width="1.8" />
          </button>
        </div>
        <!-- Music, ambience and the keys, each on its own level, named by an icon. -->
        <div class="mixer spread">
          <label
            v-for="f in FADERS.filter((x) =>
              (collection ? ['music', 'ambience', 'keys'] : ['keys']).includes(x.k),
            )"
            :key="f.k"
            class="fader"
            :title="t(f.label)"
          >
            <input
              type="range"
              min="0"
              max="100"
              :value="Math.round(focus.prefs[f.k] * 100)"
              :aria-label="t(f.aria)"
              :disabled="f.k === 'keys' && focus.keySet === 'off'"
              :data-testid="`focus-${f.k}-level`"
              @input="level(f.k, $event)"
            />
            <component :is="FADER_ICONS[f.k]" :size="16" :stroke-width="1.8" class="fader-icon" />
          </label>
        </div>
        <template v-if="collection">
          <div class="row">
            <button
              type="button"
              class="toggle"
              :aria-label="focus.prefs.musicOn ? t('focus.pauseMusic') : t('focus.playMusic')"
              :title="focus.prefs.musicOn ? t('focus.pauseMusic') : t('focus.playMusic')"
              :disabled="!focus.track"
              data-testid="focus-music-toggle"
              @click="focus.set({ musicOn: !focus.prefs.musicOn })"
            >
              <Pause v-if="focus.prefs.musicOn" :size="14" :stroke-width="1.8" />
              <Play v-else :size="14" :stroke-width="1.8" />
            </button>
            <span class="label">
              <small data-testid="focus-track">{{ musicNote }}</small>
              <button
                v-if="focus.track && focus.downloads[focus.track.id] === 'failed'"
                type="button"
                class="shiro-link quiet-link"
                data-testid="focus-retry"
                @click="focus.downloadState(focus.track.id, null)"
              >
                {{ t('focus.retry') }}
              </button>
            </span>
            <button
              v-if="(collection.music.length ?? 0) > 1"
              type="button"
              class="toggle"
              :aria-label="t('focus.nextTrack')"
              :title="t('focus.nextTrack')"
              @click="focus.nextTrack()"
            >
              <SkipForward :size="14" :stroke-width="1.8" />
            </button>
          </div>
          <button
            v-if="mineOpen"
            type="button"
            class="shiro-link quiet-link"
            @click="pick('music')"
          >
            {{ t('focus.addMusic') }}
          </button>
        </template>
        <!-- The keystroke sound: each one plays a few typed words when picked. -->
        <small class="kicker">{{ t('focus.keySounds') }}</small>
        <div
          class="key-list"
          role="radiogroup"
          :aria-label="t('focus.keySounds')"
          data-testid="focus-keys"
        >
          <button
            v-for="o in keyOptions"
            :key="o.value"
            type="button"
            role="radio"
            class="key-option"
            :aria-checked="focus.keySet === o.value"
            :aria-label="o.label"
            :title="o.label"
            :data-testid="`focus-keys-${o.value}`"
            @click="setKeys(o.value)"
          >
            <component :is="o.icon" :size="18" :stroke-width="1.6" />
            <span>{{ o.short }}</span>
          </button>
        </div>
      </template>

      <!-- How letters arrive on the page. -->
      <template v-else-if="section === 'keys'">
        <div v-if="collection" class="row">
          <span class="label">{{ t('focus.typing') }}</span>
          <ShiroSelect
            class="compact-select"
            :model-value="focus.effect"
            :aria-label="t('focus.typing')"
            data-testid="focus-effect"
            @update:model-value="
              focus.set({
                effect: $event === collection.typing ? null : ($event as typeof focus.effect),
              })
            "
          >
            <option v-for="e in TYPING_EFFECTS" :key="e" :value="e">
              {{ t(`focus.effects.${e}`) }}
            </option>
          </ShiroSelect>
        </div>
      </template>

      <!-- A sprint and today's goal. -->
      <template v-else-if="section === 'sprint'">
        <FocusSprint />
      </template>

      <!-- Writing: how the text moves, and focus itself. -->
      <template v-else>
        <small class="kicker">{{ t('focusPanel.writing') }}</small>
        <div class="row">
          <span class="label">{{ t('focusPanel.typewriter') }}</span>
          <button
            type="button"
            role="switch"
            class="switch"
            :aria-checked="ui.editor.typewriter"
            :aria-label="t('focusPanel.typewriter')"
            data-testid="focus-typewriter"
            @click="setEditor({ typewriter: !ui.editor.typewriter })"
          />
        </div>
        <div class="row">
          <span class="label">{{ t('focusPanel.dim') }}</span>
          <button
            type="button"
            role="switch"
            class="switch"
            :aria-checked="ui.editor.dim"
            :aria-label="t('focusPanel.dim')"
            data-testid="focus-dim"
            @click="setEditor({ dim: !ui.editor.dim })"
          />
        </div>
        <div class="row">
          <span class="label">{{ t('focusPanel.fullscreen') }}</span>
          <button
            type="button"
            role="switch"
            class="switch"
            :aria-checked="focus.prefs.fullscreen"
            :aria-label="t('focusPanel.fullscreen')"
            data-testid="focus-fullscreen"
            @click="focus.set({ fullscreen: !focus.prefs.fullscreen })"
          />
        </div>
        <div class="row">
          <span class="label">{{ t('focusPanel.resume') }}</span>
          <button
            type="button"
            role="switch"
            class="switch"
            :aria-checked="focus.prefs.resume"
            :aria-label="t('focusPanel.resume')"
            data-testid="focus-resume"
            @click="focus.set({ resume: !focus.prefs.resume })"
          />
        </div>
      </template>
    </template>
    <input ref="fileInput" type="file" multiple hidden @change="onFiles" />
  </div>
</template>

<style>
.focus-panel {
  z-index: 30;
  width: 380px;
  max-width: calc(100 * var(--vw) - 32px);
  max-height: calc(100 * var(--vh) - 100px);
  overflow-y: auto;
  padding: var(--space-3) var(--space-4) var(--space-4);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--sheet) 90%, transparent);
  backdrop-filter: blur(20px) saturate(1.1);
  -webkit-backdrop-filter: blur(20px) saturate(1.1);
  color: var(--ink);
  box-shadow: var(--shadow-float);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  font: var(--type-ui-body);
}
.focus-panel .bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.focus-panel .bar .save {
  margin-right: auto;
}
.focus-panel .chip-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--ink) 6%, transparent);
  color: var(--ink);
  font: var(--type-ui-meta);
  white-space: nowrap;
}
.focus-panel .chip-button:hover {
  background: var(--hover);
}
.focus-panel .chip-button[aria-pressed='true'] {
  background: var(--ink);
  color: var(--on-ink, var(--sheet));
}
.focus-panel .kicker {
  font: var(--type-ui-meta);
  font-weight: 500;
  color: var(--ink-faint);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.focus-panel .nook {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
}
.focus-panel .nook-cover {
  display: block;
  aspect-ratio: 16 / 10;
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: var(--sheet-sunken);
}
.focus-panel .nook .label b {
  font: var(--type-ui-body-strong);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.focus-panel .recents {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.focus-panel .recent-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.focus-panel .recent,
.focus-panel .scene {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  box-shadow: 0 0 0 1.5px transparent;
  transition: box-shadow 0.15s var(--ease);
}
.focus-panel .recent:hover,
.focus-panel .scene:hover {
  box-shadow: 0 0 0 1.5px var(--line-strong);
}
.focus-panel .scene[aria-checked='true'] {
  box-shadow: 0 0 0 2px var(--ink);
}
.focus-panel .scenes {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
}
.focus-panel .scene-cell {
  position: relative;
}
.focus-panel .scene.add {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  aspect-ratio: 16 / 10;
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.focus-panel .scene.add span {
  display: none;
}
.focus-panel .scene.add:hover {
  color: var(--ink);
}
.focus-panel .remove {
  position: absolute;
  top: 2px;
  right: 2px;
  display: none;
  place-items: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  color: var(--ink);
}
.focus-panel .scene-cell:hover .remove,
.focus-panel .remove:focus-visible {
  display: grid;
}
.focus-panel .refused {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
.focus-panel .in-cloud {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.focus-panel .in-cloud p {
  flex: 1;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.focus-panel .section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-3);
}
.focus-panel .mixer {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: var(--space-2);
  padding: var(--space-2) 0;
}
.focus-panel .fader {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.focus-panel .fader input[type='range'] {
  writing-mode: vertical-lr;
  direction: rtl;
  width: 24px;
  height: 84px;
  margin: 0;
  accent-color: var(--ink);
}
.focus-panel .row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 32px;
}
.focus-panel .label {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.focus-panel .label small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* The sprint's note runs under its row, the width of the panel. */
.focus-panel .row.sprint {
  flex-wrap: wrap;
}
.focus-panel .row.sprint .label {
  display: contents;
}
.focus-panel .row.sprint .label > span {
  flex: 1;
}
.focus-panel .row.sprint .label small {
  order: 9;
  flex-basis: 100%;
  white-space: normal;
}
.focus-panel input[type='range'] {
  accent-color: var(--ink);
}
.focus-panel .row > input[type='range'] {
  width: 120px;
}
.focus-panel .toggle {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ink) 7%, transparent);
  color: var(--ink);
}
.focus-panel .toggle:hover {
  background: var(--hover);
}
.focus-panel .toggle:disabled {
  opacity: 0.4;
}
.focus-panel .compact-select {
  width: 168px;
  flex: none;
}
.focus-panel .quiet-link {
  align-self: flex-start;
  font: var(--type-ui-meta);
}
.focus-panel .hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.focus-panel .disclose {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
}
.focus-panel .chev {
  color: var(--ink-faint);
  transition: transform 0.15s var(--ease);
}
.focus-panel .chev.open {
  transform: rotate(90deg);
}
</style>

<style>
/* Each font named in itself, one per line, the chosen one marked. */
.focus-pop .font-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 360px;
  overflow-y: auto;
}
.focus-pop .font-option {
  padding: 6px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font-size: 17px;
  line-height: 1.3;
  text-align: left;
  cursor: pointer;
}
.focus-pop .font-option:hover {
  background: color-mix(in srgb, var(--ink) 6%, transparent);
}
.focus-pop .font-option[aria-checked='true'] {
  background: color-mix(in srgb, var(--ink) 10%, transparent);
}
.focus-panel .sound-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.focus-panel .hush[aria-pressed='true'] {
  background: var(--ink);
  color: var(--sheet);
}
.focus-panel .mixer.spread {
  grid-template-columns: none;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
}
.focus-panel .fader-icon {
  color: var(--ink-muted);
}
.focus-pop .key-list {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.focus-pop .key-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 10px 4px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--ink) 5%, transparent);
  color: var(--ink);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.focus-pop .key-option span {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.focus-pop .key-option:hover {
  background: color-mix(in srgb, var(--ink) 10%, transparent);
}
.focus-pop .key-option[aria-checked='true'] {
  background: var(--ink);
  color: var(--sheet);
}
.focus-pop .sizes {
  align-self: flex-start;
}
</style>
