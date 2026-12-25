<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { langOf } from '@shiro/core'
import { isPageKind, starterMindMap, type EntryKind } from '@shiro/core'
import {
  Clapperboard,
  FilePlus2,
  FileText,
  FolderPlus,
  Globe,
  ImagePlus,
  Images,
  LayoutDashboard,
  NotebookPen,
  Plus,
} from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorld } from '../../composables/useWorld'
import { useAiStore } from '../../stores/ai'
import type { DropScan } from '../../drop/scan'
import { starterBlock } from '../../diagrams/mermaid'
import { useNewDoc } from '../../composables/useNewDoc'
import NameDialog from '../base/NameDialog.vue'
import { customKindIcon, KIND_ICONS } from './kindIcons'
import SplitNew, { type NewIds } from '../base/SplitNew.vue'
import type { NewGroup, NewThing } from '../base/newThings'
import SourceDialog from './SourceDialog.vue'

// World and Research's New, at the top of their outline (the shared SplitNew, as Write's). However
// many kinds the book's extensions bring, the menu keeps the same few rows: the main button makes
// at once what fits where the writer is (New character on a character, New page at the root); the
// arrow opens a search over every type, four pinned types, one flyout per group (More pages, the
// Notebook's kinds, Boards, Create with Shiro) and Browse all types, the gallery of all of them.
// Its last rows, Upload files and Upload a folder, bring in from the computer what a drop would,
// for writers who do not drag: at the root, as the drop zone under the outline takes them.
const emit = defineEmits<{ upload: [scan: DropScan] }>()
const { t, locale } = useI18n()
const IDS: NewIds = {
  bar: 'world-new-bar',
  main: 'new-page',
  more: 'world-new',
  menu: 'world-new-menu',
  search: 'world-new-search',
  group: 'new-group',
  browse: 'new-browse',
  files: 'new-upload-files',
  folder: 'new-upload-folder',
  filesInput: 'upload-files-input',
  folderInput: 'upload-folder-input',
}
const lang = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() => langOf(locale.value))
const w = useWorld()
const ai = useAiStore()
const adding = ref(false)
const namingFolder = ref(false)
const namingKind = ref(false)
const said = ref('')
async function makeFolder(name: string) {
  const folder = await w.createFolder(name)
  if (folder) said.value = t('world.folder.made', { name: folder })
}
/**
 * Where a Carnet's New makes things (docs/specs/2026-12-06-carnet.md): the folder selected, else
 * beside the page open, else the root. Never a kind's folder. Undefined in a book, whose kinds
 * keep their folders.
 */
const where = computed<{ folder?: string; shelf?: string; root?: boolean } | undefined>(() => {
  if (!w.carnet.value) return undefined
  const s = w.selection.value
  if (s.type === 'folder' && s.key.startsWith('own:')) return { folder: s.key.slice(4) }
  const e = w.entry.value
  if (s.type === 'entry' && e?.folder) return { folder: e.folder, shelf: e.shelf }
  return { root: true }
})
/** The same place as a path under the root, for a media board. */
const whereDir = computed(() =>
  where.value?.folder ? [where.value.folder, where.value.shelf].filter(Boolean).join('/') : '',
)
function newEntry(kind: EntryKind) {
  if (kind === 'source') adding.value = true
  else void w.create(kind, where.value ?? {})
}
const { newNote } = useNewDoc()
const makePage = () => void w.create('custom', where.value ?? { root: true })
const makeBoard = () => void w.createBoard(where.value ? whereDir.value : undefined)

const kindThings = computed<NewThing[]>(() => [
  ...w.kinds.value
    .filter((k) => k !== 'custom')
    .map((k) => ({
      id: k,
      label: t(`world.kind.${k}`),
      icon: KIND_ICONS[k],
      testid: `new-${k}`,
      run: () => newEntry(k),
    })),
  // The writer's own kinds (docs/book, "The Notebook"), then one more made on purpose.
  ...w.customKinds.value.map((k) => ({
    id: `kind:${k.id}`,
    label: k.name,
    icon: customKindIcon(k),
    testid: `new-kind-${k.id}`,
    run: () => void w.createOf(k, where.value),
  })),
  {
    id: 'new-kind',
    label: t('world.customKind.new'),
    icon: Plus,
    testid: 'new-custom-kind',
    run: () => (namingKind.value = true),
  },
])

const diagramThings = computed<NewThing[]>(() => [
  {
    id: 'diagram',
    label: t('world.kind.diagram'),
    icon: KIND_ICONS.diagram,
    testid: 'new-diagram',
    run: () =>
      void w.create(
        'diagram',
        where.value ?? {},
        () => `${starterBlock('flowchart', lang.value)}\n`,
      ),
  },
  {
    id: 'mindmap',
    label: t('world.kind.mindmap'),
    icon: KIND_ICONS.mindmap,
    testid: 'new-mindmap',
    run: () =>
      void w.create('mindmap', where.value ?? {}, (name) => starterMindMap(name, lang.value)),
  },
])

const groups = computed<NewGroup[]>(() => [
  {
    id: 'pages',
    label: t('world.newMenu.morePages'),
    icon: FileText,
    items: [
      // A page with no kind, loose at the World's root (pick 2A): Turn into gives it one later.
      {
        id: 'page',
        label: t('world.newPage'),
        icon: FilePlus2,
        testid: 'new-blank-page',
        run: makePage,
      },
      // A note of the book's, as Write's Notes makes, opened in a tab of its own. Not in a
      // Carnet, where every page is a note.
      ...(w.carnet.value
        ? []
        : [
            {
              id: 'note',
              label: t('notes.note'),
              icon: NotebookPen,
              testid: 'new-world-note',
              run: () => void newNote(),
            },
          ]),
    ],
  },
  {
    id: 'kinds',
    label: t(w.carnet.value ? 'carnet.kinds' : w.research.value ? 'lens.research' : 'lens.world'),
    icon: Globe,
    items: kindThings.value,
  },
  {
    id: 'boards',
    label: t('world.newMenu.boards'),
    icon: LayoutDashboard,
    items: [
      // Pages of their own (options D1 C, M1 A): a diagram starts from a flowchart to change, a
      // mind map from its centre and three branches, a whiteboard empty. Diagrams and mind maps
      // only when the book has them on (Settings › Notebook).
      ...(w.diagrams.value || w.carnet.value ? diagramThings.value : []),
      // A whiteboard: a freeform board of its own, cards and arrows in a JSON Canvas file. Not
      // the Board, which shows the chapters and scenes.
      {
        id: 'whiteboard',
        label: t('world.kind.whiteboard'),
        icon: KIND_ICONS.whiteboard,
        testid: 'new-whiteboard',
        run: () => void w.create('whiteboard', where.value ?? {}),
      },
      {
        id: 'media',
        label: t('world.kind.media'),
        icon: Images,
        testid: 'new-media',
        run: makeBoard,
      },
      {
        id: 'folder',
        label: t('world.folder.new'),
        icon: FolderPlus,
        testid: 'new-folder',
        run: () => (namingFolder.value = true),
      },
    ],
  },
  // Made with Shiro (docs/world/create.md): a draft page each. Gone when AI is off for the book.
  ...(ai.toolsOff
    ? []
    : [
        {
          id: 'shiro',
          label: t('create.menu'),
          icon: AiMark,
          items: [
            {
              id: 'create-image',
              label: t('create.image'),
              icon: ImagePlus,
              testid: 'new-create-image',
              run: () => w.openCreate('image'),
            },
            {
              id: 'create-short',
              label: t('create.short'),
              icon: Clapperboard,
              testid: 'new-create-short',
              run: () => w.openCreate('video'),
            },
          ],
        },
      ]),
])

// Four types at hand: a page, the book's first two people-or-places kinds, a whiteboard.
const pinned = computed<NewThing[]>(() => {
  const all = groups.value.flatMap((g) => g.items)
  const kinds = kindThings.value.filter((k) => !k.id.startsWith('kind:') && k.id !== 'new-kind')
  const first = ['character', 'place', 'source', 'claim', 'idea']
    .map((id) => kinds.find((k) => k.id === id))
    .filter((k): k is NewThing => !!k)
  const two = [...first, ...kinds.filter((k) => !first.includes(k))].slice(0, 2)
  return [all.find((i) => i.id === 'page'), ...two, all.find((i) => i.id === 'whiteboard')].filter(
    (i): i is NewThing => !!i,
  )
})

/**
 * What the main button makes follows where the writer is: on a character, or in Characters, it is
 * New character; in a folder of their own, New in that folder; on a media board, New board.
 * Anywhere else (World's home, a page at the root, the map) it is New page, at the root.
 */
const here = computed<{ label: string; short: string; testid: string; run: () => void }>(() => {
  // A Carnet: always a page, where the writer is (the folder in the label when there is one).
  if (w.carnet.value)
    return {
      label: where.value?.folder
        ? t('world.home.newOf', { name: where.value.shelf?.split('/').pop() || where.value.folder })
        : t('world.newMenu.page'),
      short: t('world.newPage'),
      testid: 'page',
      run: makePage,
    }
  const s = w.selection.value
  if (s.type === 'board')
    return {
      label: t('world.newName.media'),
      short: t('world.kind.media'),
      testid: 'media',
      run: makeBoard,
    }
  const e = w.entry.value
  const key =
    s.type === 'folder'
      ? s.key
      : e && e.folder !== ''
        ? w.outline.value.some((g) => g.key === `own:${e.folder}`)
          ? `own:${e.folder}`
          : e.kind
        : null
  const g = key ? w.outline.value.find((o) => o.key === key) : undefined
  if (!g || (g.kind === 'custom' && !g.own)) {
    // Nothing to follow (World's home, the map, Checks, a page with no kind): the book's first
    // kind, so New lands on a character's title page in fiction. Page stays in the menu.
    const first = w.kinds.value.find((k) => k !== 'custom' && !isPageKind(k))
    if (first) {
      const thing = groups.value.flatMap((x) => x.items).find((i) => i.id === first)
      return {
        label: t(`world.newName.${first}`),
        short: t(`world.kind.${first}`),
        testid: first,
        run: thing?.run ?? (() => newEntry(first)),
      }
    }
    return {
      label: t('world.newMenu.page'),
      short: t('world.newPage'),
      testid: 'page',
      run: makePage,
    }
  }
  if (g.custom) {
    const k = g.custom
    return {
      label: t('world.home.newOf', { name: k.name }),
      short: k.name,
      testid: g.key,
      run: () => void w.createOf(k),
    }
  }
  if (g.own) {
    const folder = g.own
    return {
      label: t('world.home.newOf', { name: folder }),
      short: folder,
      testid: g.key,
      run: () => void w.create('custom', { folder }),
    }
  }
  // A kind's folder: as its row in the menu makes it (a source asks first, a diagram has a starter).
  const thing = groups.value.flatMap((x) => x.items).find((i) => i.id === g.kind)
  return {
    label: t(`world.newName.${g.kind}`),
    short: t(`world.kind.${g.kind}`),
    testid: g.kind,
    run: thing?.run ?? (() => newEntry(g.kind)),
  }
})
</script>

<template>
  <div class="world-new">
    <SplitNew
      :here="here"
      :pinned="pinned"
      :pinned-label="t('world.newMenu.pinned')"
      :groups="groups"
      upload
      :ids="IDS"
      @upload="(scan: DropScan) => emit('upload', scan)"
    />
    <SourceDialog v-model:open="adding" @created="w.openEntry" />
    <NameDialog
      v-model:open="namingFolder"
      :title="t('world.folder.new')"
      :label="t('world.shelf.name')"
      @submit="makeFolder"
    />
    <NameDialog
      v-model:open="namingKind"
      :title="t('world.customKind.new')"
      :label="t('world.customKind.name')"
      @submit="(name: string) => void w.createKind(name)"
    />
    <p v-if="said" class="sr-only" role="status">{{ said }}</p>
  </div>
</template>

<style scoped>
.world-new {
  flex: none;
  margin: 0 0 14px;
}
</style>
