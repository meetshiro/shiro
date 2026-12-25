<script setup lang="ts">
import { sourceArticle, sourcePage, thirdLens } from '@shiro/core'
import type { SpellChecker } from '@shiro/editor'
import { ArrowLeftRight, ExternalLink, GitCompare, Link, X } from 'lucide-vue-next'
import { computed, provide, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { OPEN_ENTRY } from '../../composables/useWorld'
import { BESIDE_WIDTH, useUiStore, type Beside } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import IconButton from '../base/IconButton.vue'
import ResizeGrip from '../base/ResizeGrip.vue'
import EntryPage from '../world/EntryPage.vue'
import BesideDoc from './BesideDoc.vue'
import AlternativeDoc from './AlternativeDoc.vue'
import CompareBody from './CompareBody.vue'
import { useCompareStore } from '../../stores/compare'
import type { ComparePane } from './CompareDialog.vue'
import { useAlternativesStore } from '../../stores/alternatives'
import { useAgentNewsStore } from '../../stores/agentNews'
import { useShiroStore } from '../../stores/shiro'
import { useProjectRole } from '../../composables/useProjectRole'
import BesideMedia from './BesideMedia.vue'
import SourcePdf from './SourcePdf.vue'
import NoteLinksDialog from './NoteLinksDialog.vue'

// The pane beside the text in Write: another scene, a note, a World or Research entry, or a file
// from a media board. It scrolls on its own (no sync-scroll) and stays pinned while the scene in
// Write changes. Its width is the writer's, on this device.
const props = defineProps<{
  beside: Beside
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  spell: SpellChecker | null
  /** The main view shows the same scene: the pane reads it but leaves the editing there. */
  readOnly?: boolean
  /** Following the scrolled-to scene, which has no alternative to show: that scene's id. */
  noneFor?: string | null
  /** A comparison shown in the pane: a scene's History, a conflict, or a take against the book. */
  compare?: ComparePane | null
  canRestore?: boolean
  refresh?: unknown
  /** A take compared side by side: the book's text, its differences marked in the take. */
  bookText?: string | null
}>()
const emit = defineEmits<{
  unpin: []
  open: [id: string]
  pick: []
  newAlternative: []
  show: [what: Beside]
  insert: [markdown: string, done: (ok: boolean) => void]
  closeCompare: []
  pickCompared: [key: string]
  /** The take compared, as the writer types in it, for the book's side to mark. */
  takeText: [markdown: string]
  /** A line for the screen reader and the status line: what Use in book did. */
  say: [text: string]
}>()
const { t, te } = useI18n()
const router = useRouter()
const workspace = useWorkspaceStore()
const ui = useUiStore()

const node = computed(() => {
  void workspace.version
  return props.beside.kind === 'doc' ? (workspace.vault?.node(props.beside.id) ?? null) : null
})
const entry = computed(() => {
  void workspace.worldVersion
  return props.beside.kind === 'entry' ? (workspace.world?.get(props.beside.id) ?? null) : null
})
const pdf = computed(() => {
  void workspace.worldVersion
  const b = props.beside
  return b.kind === 'pdf' || b.kind === 'clip' ? (workspace.world?.get(b.entry) ?? null) : null
})
const alts = useAlternativesStore()
const alternative = computed(() => {
  void workspace.version
  const b = props.beside
  if (b.kind !== 'alternative') return null
  const a = alts.listFor(b.scene).find((x) => x.id === b.alternative)
  const scene = workspace.vault?.node(b.scene)
  return a && scene ? { alt: a, scene } : null
})
/**
 * Use in book, from the pane: the alternative read or compared here takes the place of the text in
 * the book, as the drawer's and the strip under the title's Use in book do. Only where the writer
 * may change the scene and Shiro has not locked it.
 */
const role = useProjectRole()
const shiro = useShiroStore()
const agentNews = useAgentNewsStore()
const canUse = computed(() => {
  const a = alternative.value
  return (
    !!a &&
    !a.alt.inBook &&
    !comparing.value &&
    role.can(a.scene.path) === 'edit' &&
    !shiro.isLocked(a.scene.id)
  )
})
const using = ref(false)
async function useInBook() {
  const a = alternative.value
  if (!a || using.value) return
  using.value = true
  try {
    const used = await alts.use(a.scene.id, a.alt.id)
    if (used) {
      emit('say', t('alternatives.used', { name: a.alt.name, words: used.words, was: used.was }))
      // It is in the book now, where Write shows it: what the agent made there has been acted on.
      agentNews.markSeen(a.scene.id)
      emit('unpin')
    }
  } catch {
    emit('say', t('alternatives.failed'))
  } finally {
    using.value = false
  }
}
/** The scene on screen, when it has no alternative to show here. */
const noneScene = computed(() => {
  void workspace.version
  return props.noneFor ? (workspace.vault?.node(props.noneFor) ?? null) : null
})
const media = computed(() => {
  void workspace.worldVersion
  const b = props.beside
  if (b.kind !== 'media') return null
  const board = workspace.world?.boards.find((x) => x.id === b.board)
  const item = board?.items.find((i) => i.id === b.item)
  return board && item ? { board, item } : null
})

const compareStore = useCompareStore()
const compareView = computed(() => compareStore.view)
/** A take compared with the book: side by side, both texts to write in, their differences marked. */
const takeCompared = computed(
  () =>
    props.compare?.id === 'alternative' &&
    props.beside.kind === 'alternative' &&
    !!alternative.value,
)
/** A History or conflict comparison, which takes the pane over until it is closed. */
const comparing = computed(() =>
  props.compare && props.compare.id !== 'alternative' ? props.compare : null,
)
const comparedScene = computed(() => {
  void workspace.version
  return comparing.value ? (workspace.vault?.node(comparing.value.scene) ?? null) : null
})
const title = computed(() => {
  // The World renames an entry in place: `entry` stays the same object, so its name is read again
  // at each change to the World.
  void workspace.worldVersion
  if (comparing.value) return t('write.compare.title')
  if (noneScene.value) return t('beside.noAlternative')
  if (node.value)
    return node.value.title || t(node.value.kind === 'note' ? 'notes.untitled' : 'write.untitled')
  if (alternative.value) return alternative.value.alt.name
  return entry.value?.name ?? pdf.value?.name ?? media.value?.item.caption ?? ''
})
const kind = computed(() => {
  if (comparing.value) return comparedScene.value?.title || t('write.untitled')
  if (noneScene.value)
    return t('beside.alternativesOf', { scene: noneScene.value.title || t('write.untitled') })
  if (node.value) return t(`beside.kinds.${node.value.kind === 'note' ? 'note' : 'scene'}`)
  if (alternative.value)
    return t('beside.alternativeOf', {
      scene: alternative.value.scene.title || t('write.untitled'),
    })
  if (entry.value)
    return te(`world.kind.${entry.value.kind}`)
      ? t(`world.kind.${entry.value.kind}`)
      : entry.value.kind
  if (pdf.value && props.beside.kind === 'clip')
    return sourceArticle(pdf.value) || sourcePage(pdf.value)
      ? t('research.clip.kind')
      : t('research.pdf.documentKind')
  if (pdf.value) return t('research.pdf.kind')
  if (media.value)
    return t('beside.inBoard', {
      kind: t(`beside.kinds.${media.value.item.type}`),
      board: media.value.board.name,
    })
  return ''
})

// A related entry opens here, not in World.
provide(OPEN_ENTRY, (id: string) => emit('show', { kind: 'entry', id }))

const doc = ref<InstanceType<typeof BesideDoc>>()
const linking = ref(false)
/** Opens what the pane shows where it lives: Write for a scene or note, World for the rest. */
async function openThere() {
  const project = workspace.current
  if (!project) return
  if (props.beside.kind === 'doc') {
    await doc.value?.flush()
    emit('open', props.beside.id)
    return
  }
  if (props.beside.kind === 'alternative') {
    // In Write, in place of the scene's text in the book.
    await alts.open(props.beside.scene, props.beside.alternative)
    emit('open', props.beside.scene)
    return
  }
  const b = props.beside
  const query =
    b.kind === 'entry'
      ? { entry: b.id }
      : b.kind === 'pdf' || b.kind === 'clip'
        ? { entry: b.entry }
        : { board: b.board }
  void router.push({
    name: 'lens',
    params: { projectId: project.id, lens: thirdLens(project.type) },
    query,
  })
}
const openLabel = computed(() =>
  props.beside.kind === 'doc' || props.beside.kind === 'alternative'
    ? t('beside.openInWrite')
    : t('beside.openIn', { lens: t(`lens.${thirdLens(workspace.current?.type ?? 'novel')}`) }),
)

// Its left edge is a grip (ResizeGrip); the width is remembered on this device.
</script>

<template>
  <aside
    class="beside pane-edge-start"
    :style="{ flexBasis: `${ui.besideWidth}px` }"
    :aria-label="t('beside.label', { title })"
    data-testid="beside-pane"
    :data-kind="comparing ? 'compare' : beside.kind"
  >
    <ResizeGrip
      side="start"
      :width="ui.besideWidth"
      :min="BESIDE_WIDTH.min"
      :max="BESIDE_WIDTH.max"
      :initial="BESIDE_WIDTH.default"
      quiet
      :label="t('beside.resize')"
      @update:width="ui.besideWidth = $event"
    />
    <header class="head">
      <div class="names">
        <p class="kind">{{ kind }}</p>
        <h2 :title="title">{{ title }}</h2>
      </div>
      <IconButton
        v-if="node?.kind === 'note' && !comparing"
        :label="t('notes.links')"
        :size="28"
        @click="linking = true"
      >
        <Link :size="14" :stroke-width="1.8" />
      </IconButton>
      <IconButton
        v-if="!comparing && alternative && beside.kind === 'alternative' && !alternative.alt.inBook"
        :label="t('alternatives.compare')"
        :size="28"
        :pressed="!!beside.compare"
        data-testid="beside-compare"
        @click="emit('show', { ...beside, compare: !beside.compare })"
      >
        <GitCompare :size="14" :stroke-width="1.8" />
      </IconButton>
      <button
        v-if="canUse"
        type="button"
        class="shiro-button small primary use"
        :disabled="using"
        data-testid="beside-use"
        @click="useInBook"
      >
        {{ t('alternatives.use') }}
      </button>
      <IconButton v-if="!comparing" :label="t('beside.change')" :size="28" @click="emit('pick')">
        <ArrowLeftRight :size="14" :stroke-width="1.8" />
      </IconButton>
      <IconButton v-if="!noneScene && !comparing" :label="openLabel" :size="28" @click="openThere">
        <ExternalLink :size="14" :stroke-width="1.8" />
      </IconButton>
      <IconButton
        :label="comparing ? t('write.close') : t('notes.unpin')"
        :size="28"
        data-testid="beside-close"
        @click="comparing ? emit('closeCompare') : emit('unpin')"
      >
        <X :size="14" :stroke-width="1.8" />
      </IconButton>
    </header>
    <div class="body" :class="{ fill: media?.item.type === 'pdf' || !!pdf }">
      <CompareBody
        v-if="compare && (comparing || (takeCompared && compareView === 'inline'))"
        :key="`compare-${compare.id}-${compare.scene}`"
        :base="compare.base"
        :versions="compare.versions"
        :current="compare.current"
        :current-label="compare.currentLabel"
        :forward="compare.forward"
        :can-restore="canRestore && !takeCompared"
        :hint="compare.hint"
        :restore-key="compare.restoreKey"
        :refresh="refresh"
        :controls-in="compare.id === 'conflict' ? null : { id: compare.id, scene: compare.scene }"
        :publish="!takeCompared"
        pane
        @update:base="emit('pickCompared', $event)"
        @close="emit('closeCompare')"
        @restore="compare.restore"
      />
      <div v-else-if="noneScene" class="none" data-testid="beside-no-alternative">
        <p>{{ t('beside.noAlternativeText') }}</p>
        <button type="button" class="link" @click="emit('newAlternative')">
          {{ t('alternatives.menuNew') }}
        </button>
      </div>
      <BesideDoc
        v-else-if="beside.kind === 'doc'"
        :id="beside.id"
        ref="doc"
        :key="beside.id"
        :lang="lang"
        :spell="spell"
        :read-only="readOnly"
      />
      <AlternativeDoc
        v-else-if="alternative"
        :key="alternative.alt.id"
        :compare-with="takeCompared && typeof bookText === 'string' ? { markdown: bookText } : null"
        @text="(md: string) => emit('takeText', md)"
        :scene="alternative.scene.id"
        :alternative="alternative.alt.id"
        :lang="lang"
        :spell="spell"
        :label="
          t('alternatives.besideLabel', {
            name: alternative.alt.name,
            scene: alternative.scene.title || t('write.untitled'),
          })
        "
        simple
      />
      <EntryPage v-else-if="entry" :key="entry.id" :entry="entry" class="entry" />
      <BesideMedia v-else-if="media" :key="media.item.id" :item="media.item" />
      <SourcePdf
        v-else-if="pdf && beside.kind === 'pdf'"
        :key="pdf.id"
        :entry="pdf"
        :page="beside.page"
        :at="beside.at"
        @insert="(md, done) => emit('insert', md, done)"
      />
      <SourcePdf
        v-else-if="pdf && beside.kind === 'clip'"
        :key="`clip-${pdf.id}`"
        :entry="pdf"
        doc="clip"
        :at="beside.at"
        @insert="(md, done) => emit('insert', md, done)"
      />
    </div>
    <NoteLinksDialog v-if="linking && node" v-model:open="linking" :note-id="node.id" />
  </aside>
</template>

<style scoped>
/* An alternative beside the text: the take tint, as on the sheet. */
.beside[data-kind='alternative'] {
  --beside-ground: color-mix(in srgb, var(--take) var(--take-wash), var(--sheet));
  background: color-mix(in srgb, var(--take) var(--take-wash), transparent);
}
.beside {
  position: relative;
  flex: 0 0 auto;
  min-width: 0;
  max-width: 60%;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
/* Write's header floats over the sheet's top right corner, which is the pane's when it is open:
   the pane's own header starts under it, so the two rows of buttons never meet. */
.head {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  padding: var(--sheet-header-h, 44px) 10px 8px 20px;
}
.names {
  flex: 1;
  min-width: 0;
}
.head .use {
  flex: none;
  margin: 0 6px 2px 8px;
}
.kind {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-overline);
  color: var(--ink-faint);
}
.head h2 {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: 500 20px/26px var(--font-serif);
  color: var(--ink);
}
.body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px 20px 0;
}
/* A PDF scrolls its own pages. */
.none p {
  margin: 0 0 12px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.none .link {
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-body);
  color: var(--ink);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.body.fill {
  overflow: hidden;
}
/* An entry's page, at the pane's width: a smaller portrait, the name under its kind, and labels
   above their values. */
.entry {
  gap: 20px;
}
.entry :deep(.strip) {
  grid-template-columns: 72px 1fr;
  column-gap: 16px;
}
.entry :deep(.main) {
  width: 72px;
  height: 90px;
}
.entry :deep(.kind-line) {
  flex-wrap: wrap;
  gap: 2px 12px;
}
.entry :deep(.name) {
  font: 500 28px/34px var(--font-serif);
}
.entry :deep(.row) {
  grid-template-columns: 1fr;
  gap: 2px;
}
</style>
