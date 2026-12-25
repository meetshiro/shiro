<script setup lang="ts">
import {
  canFile,
  entryKindsOn,
  noteFolders,
  type CaptureDestination,
  type InboxItem,
} from '@shiro/core'
import { onKeyStroke } from '@vueuse/core'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useInboxStore } from '../../stores/inbox'
import { useWorkspaceStore } from '../../stores/workspace'
import MarkdownText from '../base/MarkdownText.vue'
import InboxPreview from './InboxPreview.vue'

// The sorting pass (inbox pick 6C): one item at a time, large, a single key to send it on. S a
// scene, N a note, W World or Research, B a media board, I another Inbox, Backspace discards,
// the arrows go on or back. A key that needs a place opens a short numbered list.
const props = defineProps<{ items: InboxItem[] }>()
const emit = defineEmits<{ close: []; said: [text: string] }>()
const { t } = useI18n()
const inbox = useInboxStore()
const workspace = useWorkspaceStore()

/** The items when the pass began, in order: those still waiting are shown, one after another. */
const order = ref(props.items.map((i) => i.path))
const at = ref(0)
const sorted = ref(0)
const waiting = computed(() =>
  order.value.map((p) => props.items.find((i) => i.path === p)).filter((i): i is InboxItem => !!i),
)
const item = computed(() => waiting.value[Math.min(at.value, waiting.value.length - 1)] ?? null)
watch(
  () => waiting.value.length,
  (n) => {
    if (at.value >= n) at.value = Math.max(0, n - 1)
  },
)

// ---------------------------------------------------------------- the keys

interface Choice {
  label: string
  run: () => Promise<unknown>
}
type Key = 'S' | 'N' | 'W' | 'B' | 'I'
const asking = ref<{ key: Key; title: string; choices: Choice[] } | null>(null)
const pick = ref(0)

const fileTo = (dest: CaptureDestination) => async () => {
  const i = item.value
  if (!i) return
  const done = await inbox.file(i, dest)
  if (done) {
    sorted.value++
    emit('said', t(`inbox.filed.${done.kind}`, { title: done.title }))
  }
}

const chapters = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return []
  const f = v.bookFolders({ parts: false }).map((x) => ({ id: x.node.id, title: x.title }))
  return f.length ? f : [{ id: v.manuscript.id, title: t('inbox.manuscript') }]
})

const keys = computed(() => {
  const i = item.value
  const v = workspace.vault
  const w = workspace.world
  const out: { key: Key; label: string; choices: () => Choice[] }[] = []
  if (!i) return out
  // A Carnet has no scenes or notes: an item goes in as a page, in one of its folders.
  const carnet = workspace.current?.type === 'carnet'
  if (v && w && carnet)
    out.push({
      key: 'W',
      label: t('inbox.to.page'),
      choices: () =>
        ['', ...w.folders()].map((f) => ({
          label: f || t('inbox.carnetRoot'),
          run: fileTo({ to: 'entry', kind: 'custom', folder: f }),
        })),
    })
  if (v && !carnet && canFile(i, 'scene'))
    out.push({
      key: 'S',
      label: t('inbox.to.scene'),
      choices: () =>
        chapters.value.map((c) => ({ label: c.title, run: fileTo({ to: 'scene', parent: c.id }) })),
    })
  if (v && !carnet && canFile(i, 'note'))
    out.push({
      key: 'N',
      label: t('inbox.to.note'),
      choices: () =>
        noteFolders(v.notes).map((n) => ({
          label: n.depth ? n.node.title : t('inbox.notes'),
          run: fileTo({ to: 'note', parent: n.node.id }),
        })),
    })
  if (v && w && !carnet)
    out.push({
      key: 'W',
      label: t('inbox.to.entry'),
      choices: () =>
        entryKindsOn(v.project, v.series).map((k) => ({
          label: t(`world.kind.${k}`),
          run: fileTo({ to: 'entry', kind: k }),
        })),
    })
  if (w && canFile(i, 'board') && w.boards.length)
    out.push({
      key: 'B',
      label: t('inbox.to.board'),
      choices: () =>
        w.boards.map((b) => ({ label: b.name, run: fileTo({ to: 'board', board: b.id }) })),
    })
  const unsorted = inbox.unsorted.some((x) => x.path === i.path)
  const places = [
    ...(inbox.personalFs && !unsorted ? [{ id: 'unsorted', title: t('inbox.unsorted') }] : []),
    ...workspace.projects
      .filter((p) => !p.e2e && (unsorted || p.id !== workspace.current?.id))
      .map((p) => ({ id: p.id, title: p.title || t('inbox.untitled') })),
  ]
  if (places.length)
    out.push({
      key: 'I',
      label: t('inbox.to.inbox'),
      choices: () =>
        places.map((p) => ({
          label: p.title,
          run: async () => {
            if (await inbox.moveToInbox(i, p.id).catch(() => false)) {
              sorted.value++
              emit('said', t('inbox.movedTo', { title: i.title, where: p.title }))
            }
          },
        })),
    })
  return out
})

async function press(k: Key) {
  const found = keys.value.find((x) => x.key === k)
  if (!found) return
  const choices = found.choices()
  if (choices.length === 1) return run(choices[0]!)
  asking.value = { key: k, title: found.label, choices }
  pick.value = 0
}
const busy = ref(false)
async function run(c: Choice) {
  if (busy.value) return
  busy.value = true
  asking.value = null
  try {
    await c.run()
  } catch (e) {
    emit('said', (e as Error).message)
  } finally {
    busy.value = false
  }
}
async function discard() {
  const i = item.value
  if (!i || busy.value) return
  busy.value = true
  try {
    await inbox.discard(i)
    sorted.value++
    emit('said', t('inbox.discarded', { title: i.title }))
  } finally {
    busy.value = false
  }
}
const step = (d: number) => {
  at.value = Math.min(Math.max(at.value + d, 0), Math.max(waiting.value.length - 1, 0))
}

onKeyStroke((e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return
  const a = asking.value
  if (a) {
    e.preventDefault()
    if (e.key === 'Escape' || e.key === 'Backspace') asking.value = null
    else if (e.key === 'ArrowDown') pick.value = Math.min(pick.value + 1, a.choices.length - 1)
    else if (e.key === 'ArrowUp') pick.value = Math.max(pick.value - 1, 0)
    else if (e.key === 'Enter') void run(a.choices[pick.value]!)
    else if (/^[1-9]$/.test(e.key) && a.choices[Number(e.key) - 1])
      void run(a.choices[Number(e.key) - 1]!)
    return
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
  } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    e.preventDefault()
    step(1)
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    e.preventDefault()
    step(-1)
  } else if (e.key === 'Backspace' || e.key === 'Delete') {
    e.preventDefault()
    void discard()
  } else {
    const k = e.key.toUpperCase() as Key
    if (keys.value.some((x) => x.key === k)) {
      e.preventDefault()
      void press(k)
    }
  }
})

const box = ref<HTMLElement>()
onMounted(() => void nextTick(() => box.value?.focus()))
</script>

<template>
  <div class="pass-veil" @click.self="emit('close')">
    <section
      ref="box"
      class="pass"
      role="dialog"
      aria-modal="true"
      :aria-label="t('inbox.pass.title')"
      tabindex="-1"
      data-testid="inbox-pass"
    >
      <header class="pass-head">
        <span v-if="item">{{ t('inbox.pass.of', { n: at + 1, all: waiting.length }) }}</span>
        <span class="grow" />
        <button type="button" class="link" @click="emit('close')">
          {{ t('inbox.pass.done') }} <kbd>Esc</kbd>
        </button>
      </header>

      <template v-if="item">
        <h2 class="pass-title">{{ item.preview?.title || item.title }}</h2>
        <MarkdownText
          v-if="item.body.trim() && item.body.trim() !== item.title"
          class="pass-body"
          :text="item.body"
        />
        <InboxPreview :item="item" size="reader" />

        <div
          v-if="asking"
          class="choices"
          role="listbox"
          :aria-label="asking.title"
          data-testid="inbox-pass-choices"
        >
          <p class="choices-title">{{ asking.title }}</p>
          <button
            v-for="(c, i) in asking.choices"
            :key="i"
            type="button"
            role="option"
            class="choice"
            :aria-selected="pick === i"
            @mouseenter="pick = i"
            @click="run(c)"
          >
            <kbd v-if="i < 9">{{ i + 1 }}</kbd
            >{{ c.label }}
          </button>
        </div>
        <div v-else class="keys">
          <button
            v-for="k in keys"
            :key="k.key"
            type="button"
            class="key"
            :data-testid="`inbox-pass-${k.key}`"
            @click="press(k.key)"
          >
            <kbd>{{ k.key }}</kbd
            >{{ k.label }}
          </button>
          <button type="button" class="key" data-testid="inbox-pass-discard" @click="discard">
            <kbd>⌫</kbd>{{ t('inbox.discard') }}
          </button>
          <button type="button" class="key" @click="step(1)">
            <kbd>→</kbd>{{ t('inbox.pass.later') }}
          </button>
        </div>
      </template>
      <div v-else class="done" data-testid="inbox-pass-done">
        <p class="pass-title">{{ t('inbox.pass.allDone') }}</p>
        <p class="pass-body">{{ t('inbox.pass.sorted', sorted) }}</p>
        <button type="button" class="shiro-button primary" @click="emit('close')">
          {{ t('inbox.pass.done') }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.pass-veil {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 24px;
  background: var(--scrim);
}
.pass {
  width: min(560px, 100%);
  max-height: calc(100 * var(--vh) - 48px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-5);
  border-radius: var(--radius-sheet);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  outline: none;
}
.pass-head {
  display: flex;
  align-items: center;
  color: var(--ink-faint);
  font: var(--type-ui-meta);
}
.grow {
  flex: 1;
}
.link {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.pass-title {
  margin: 0;
  font: var(--type-book-title);
}
.pass-body {
  margin: 0;
  font: 400 17px/27px var(--font-serif);
  overflow-wrap: anywhere;
  max-height: 240px;
  overflow-y: auto;
}
.keys {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  padding-top: var(--space-2);
}
.key,
.choice {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.key:hover,
.choice[aria-selected='true'] {
  background: var(--hover);
}
kbd {
  min-width: 20px;
  padding: 0 5px;
  border-radius: var(--radius-sm);
  background: var(--sheet);
  box-shadow:
    inset 0 0 0 1px var(--line),
    0 1px 0 var(--line);
  color: var(--ink-muted);
  font: var(--type-ui-label);
  text-align: center;
}
.choices {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: var(--space-2);
}
.choices-title {
  margin: 0 0 4px;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.pass :deep(.pictures img),
.pass :deep(.pdf img) {
  max-height: 280px;
  object-fit: cover;
}
.done {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  align-items: flex-start;
}
</style>
