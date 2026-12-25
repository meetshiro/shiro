<script setup lang="ts">
import { Check, ChevronDown, Plus, X } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { FONT_GROUPS, editorFontLabel, editorFontPreview } from '../../fonts/editor'
import { ACCEPT_FONTS } from '../../fonts/own'
import { useFontsStore } from '../../stores/fonts'
import { useNoticesStore } from '../../stores/notices'
import type { EditorFont } from '../../stores/ui'

// One manuscript font, picked from a list where each name is set in itself: the standard set by
// kind, then the writer's own, then a way to add one from this computer. With `same`, the list
// starts with "Same as Write" (the empty value), for the Revise and Read font.
const props = defineProps<{
  modelValue: EditorFont | ''
  label: string
  same?: boolean
  testid?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [EditorFont | ''] }>()
const { t } = useI18n()
const fonts = useFontsStore()
const notices = useNoticesStore()
const open = ref(false)

const shown = computed(() =>
  props.modelValue ? editorFontLabel(props.modelValue, fonts.nameOf) : t('display.sameAsWrite'),
)
const shownCss = computed(() =>
  props.modelValue ? editorFontPreview(props.modelValue) : undefined,
)

function choose(f: EditorFont | '') {
  emit('update:modelValue', f)
  open.value = false
}

const file = ref<HTMLInputElement>()
async function added(e: Event) {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  const r = await fonts.add(f)
  if ('refused' in r) {
    notices.say({
      text: t(`display.fontRefused.${r.refused}`, { name: f.name }),
      colour: 'vermilion',
    })
    return
  }
  choose(`own:${r.id}`)
  notices.say(t('display.fontAdded', { name: fonts.nameOf(r.id) ?? f.name }))
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger class="font-trigger" :aria-label="`${label}: ${shown}`" :data-testid="testid">
      <span class="name" :style="shownCss ? { fontFamily: shownCss } : undefined">{{ shown }}</span>
      <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent class="font-pop" align="start" :side-offset="4" :collision-padding="12">
        <div class="list" role="radiogroup" :aria-label="label">
          <button
            v-if="same"
            type="button"
            role="radio"
            class="font"
            :aria-checked="modelValue === ''"
            data-font=""
            @click="choose('')"
          >
            <span>{{ t('display.sameAsWrite') }}</span>
            <Check v-if="modelValue === ''" :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <template v-for="g in FONT_GROUPS" :key="g.group">
            <p class="kicker">{{ t(`display.fontGroups.${g.group}`) }}</p>
            <button
              v-for="f in g.fonts"
              :key="f"
              type="button"
              role="radio"
              class="font"
              :aria-checked="modelValue === f"
              :data-font="f"
              @click="choose(f)"
            >
              <span :style="{ fontFamily: editorFontPreview(f) }">{{
                editorFontLabel(f, fonts.nameOf)
              }}</span>
              <Check v-if="modelValue === f" :size="14" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </template>
          <template v-if="fonts.own.length">
            <p class="kicker">{{ t('display.fontGroups.own') }}</p>
            <div v-for="o in fonts.own" :key="o.id" class="own">
              <button
                type="button"
                role="radio"
                class="font"
                :aria-checked="modelValue === `own:${o.id}`"
                :data-font="`own:${o.id}`"
                @click="choose(`own:${o.id}`)"
              >
                <span :style="{ fontFamily: editorFontPreview(`own:${o.id}`) }">{{ o.name }}</span>
                <Check
                  v-if="modelValue === `own:${o.id}`"
                  :size="14"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                class="remove"
                :aria-label="t('display.removeFont', { name: o.name })"
                :title="t('display.removeFont', { name: o.name })"
                @click="fonts.remove(o.id)"
              >
                <X :size="14" :stroke-width="1.8" aria-hidden="true" />
              </button>
            </div>
          </template>
        </div>
        <button type="button" class="add" @click="file?.click()">
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('display.addFont') }}
        </button>
        <input ref="file" type="file" :accept="ACCEPT_FONTS" hidden @change="added" />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.font-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-width: 0;
  height: 32px;
  padding: 0 10px 0 12px;
  border: 0;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--ink) 6%, transparent);
  color: var(--ink);
  cursor: pointer;
}
.font-trigger:hover {
  background: color-mix(in srgb, var(--ink) 9%, transparent);
}
.font-trigger:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.font-trigger .name {
  font-size: 15px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.font-trigger svg {
  flex: none;
  color: var(--ink-muted);
}
</style>

<style>
.font-pop {
  z-index: 60;
  width: 240px;
  max-height: min(420px, var(--reka-popover-content-available-height, 420px));
  display: flex;
  flex-direction: column;
  padding: 6px;
  border-radius: var(--radius-md);
  background: var(--lift);
  color: var(--ink);
  box-shadow: var(--shadow-float);
}
.font-pop .list {
  overflow-y: auto;
  display: grid;
  gap: 1px;
  min-height: 0;
}
.font-pop .kicker {
  margin: 8px 8px 4px;
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.font-pop .font {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 30px;
  padding: 3px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.font-pop .font > span {
  font-size: 16px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.font-pop .font:hover,
.font-pop .font:focus-visible {
  background: var(--nav-selected, color-mix(in srgb, var(--ink) 7%, transparent));
  outline: none;
}
.font-pop .font svg {
  flex: none;
  color: var(--ai);
}
.font-pop .own {
  display: flex;
  align-items: center;
}
.font-pop .own .remove {
  flex: none;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-faint);
  opacity: 0;
  cursor: pointer;
}
.font-pop .own:hover .remove,
.font-pop .own .remove:focus-visible {
  opacity: 1;
}
.font-pop .own .remove:hover {
  color: var(--danger);
}
.font-pop .add {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  padding: 8px;
  border: 0;
  border-top: 1px solid var(--line);
  border-radius: 0;
  background: transparent;
  color: var(--ai);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.font-pop .add:hover {
  text-decoration: underline;
}
</style>
