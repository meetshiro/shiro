<script setup lang="ts">
import { PLATFORMS, PLATFORM_NAMES, platformText, type Platform } from '@shiro/core'
import { useLocalStorage } from '@vueuse/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'

// Copy for a site (docs/japanese): a scene or its chapter in the notation a
// Japanese publishing site reads, with what the site would refuse said before it is pasted. The
// text is made on this device; nothing is sent to the site.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ scene: string | null }>()
const emit = defineEmits<{ say: [message: string] }>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()

const SPACINGS = ['none', 'speech', 'all'] as const
const site = useLocalStorage<Platform>('shiro.site', 'kakuyomu')
const spacing = useLocalStorage<(typeof SPACINGS)[number]>('shiro.site-spacing', 'none')
const part = useLocalStorage<'scene' | 'chapter'>('shiro.site-part', 'chapter')
const nameOf = (p: Platform) => (p === 'plain' ? t('japanese.site.plain') : PLATFORM_NAMES[p])

const chapter = computed(() =>
  props.scene ? (workspace.vault?.chapterOf(props.scene) ?? null) : null,
)
const source = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!open.value || !v || !props.scene) return ''
  const ids =
    part.value === 'chapter' && chapter.value
      ? v.scenes(chapter.value).map((s) => s.id)
      : [props.scene]
  return ids
    .map((id) => v.bodyOf(id).replace(/^\n+|\s+$/g, ''))
    .filter(Boolean)
    .join('\n\n***\n\n')
})
const out = computed(() =>
  platformText(source.value, PLATFORMS.includes(site.value) ? site.value : 'plain', {
    spacing: spacing.value,
  }),
)
const issues = computed(() =>
  out.value.issues.map((i) =>
    t(`japanese.site.${i.kind === 'chapter' ? 'chapterLong' : i.kind}`, {
      text: i.kind === 'chapter' ? n(Number(i.text)) : i.text,
      max: n(i.max ?? 0),
    }),
  ),
)
async function copy() {
  try {
    await navigator.clipboard.writeText(out.value.text)
    emit('say', t('japanese.site.copied', { site: nameOf(site.value) }))
    open.value = false
  } catch {
    emit('say', t('write.copyFailed'))
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog site-copy" data-testid="site-copy">
        <DialogTitle class="shiro-dialog-title">{{ t('japanese.site.title') }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t('japanese.site.about')
        }}</DialogDescription>
        <div class="fields">
          <label for="site-copy-site">{{ t('japanese.site.site') }}</label>
          <ShiroSelect id="site-copy-site" v-model="site" data-testid="site-copy-site">
            <option v-for="p in PLATFORMS" :key="p" :value="p">{{ nameOf(p) }}</option>
          </ShiroSelect>
          <label for="site-copy-part">{{ t('japanese.site.part') }}</label>
          <ShiroSelect id="site-copy-part" v-model="part">
            <option value="scene">{{ t('japanese.site.scene') }}</option>
            <option v-if="chapter" value="chapter">{{ t('japanese.site.chapter') }}</option>
          </ShiroSelect>
          <label for="site-copy-spacing">{{ t('japanese.site.spacing') }}</label>
          <ShiroSelect id="site-copy-spacing" v-model="spacing">
            <option v-for="s in SPACINGS" :key="s" :value="s">
              {{ t(`japanese.site.${s}`) }}
            </option>
          </ShiroSelect>
        </div>
        <ul v-if="issues.length" class="issues" role="status" data-testid="site-copy-issues">
          <li v-for="i in issues" :key="i">{{ i }}</li>
        </ul>
        <textarea
          v-if="out.text.trim()"
          class="shiro-input text"
          readonly
          lang="ja"
          rows="9"
          :value="out.text"
          :aria-label="t('japanese.site.preview')"
          data-testid="site-copy-text"
        />
        <p v-else class="quiet">{{ t('japanese.site.nothing') }}</p>
        <div class="foot">
          <span class="quiet">{{
            t('japanese.site.characters', { n: n(out.characters) }, out.characters)
          }}</span>
          <DialogClose class="shiro-button">{{ t('scene.cancel') }}</DialogClose>
          <button
            type="button"
            class="shiro-button primary"
            :disabled="!out.text.trim()"
            data-testid="site-copy-go"
            @click="copy"
          >
            {{ t('japanese.site.copy') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.site-copy {
  width: min(560px, calc(100 * var(--vw) - 32px));
}
.fields {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  align-items: center;
  gap: 8px 16px;
  margin: 12px 0;
  font: var(--type-ui-body);
}
.issues {
  margin: 0 0 12px;
  padding: 8px 12px;
  list-style: none;
  max-height: 120px;
  overflow-y: auto;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-meta);
}
.text {
  width: 100%;
  resize: vertical;
}
.quiet {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.foot .quiet {
  margin-right: auto;
}
</style>
