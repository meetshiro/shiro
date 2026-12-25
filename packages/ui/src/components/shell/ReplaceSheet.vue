<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  findInPages,
  findInVault,
  replaceAllInPages,
  replaceAllInVault,
  replaceIn,
  findPattern,
  type FindOptions,
  type FindResult,
  type FindScope,
  type Snapshot,
} from '@shiro/core'
import { DialogClose, DialogContent, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useBoardStore } from '../../stores/board'
import { useShiroStore } from '../../stores/shiro'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// Project-wide find and replace, in a sheet at the right. Results are grouped by document;
// Replace all takes a snapshot of every scene it changes first, so one Restore undoes it.
const { t, n } = useI18n()
const ui = useUiStore()
const route = useRoute()
const router = useRouter()
const workspace = useWorkspaceStore()
const boardStore = useBoardStore()
const shiro = useShiroStore()

const find = ref('')
const replacement = ref('')
const caseSensitive = ref(false)
const wholeWord = ref(false)
const regex = ref(false)
const scopeKind = ref<'manuscript' | 'chapter' | 'scene' | 'notes' | 'all'>('manuscript')
const done = ref('')

const findField = ref<HTMLInputElement>()
/** A scene or note handed over to look in alone (from Cmd+K), until the sheet closes. */
const picked = ref<string | null>(null)
const sceneId = computed(
  () =>
    picked.value ??
    (typeof route.query.scene === 'string' ? route.query.scene : workspace.lastScene),
)
/** The picked document's title, when it is not the one open: the scope names it. */
const pickedTitle = computed(() => {
  const id = picked.value
  if (!id || id === route.query.scene) return ''
  return workspace.vault?.node(id)?.title || t('write.untitled')
})
const chapterId = computed(() =>
  sceneId.value ? workspace.vault?.parentOf(sceneId.value)?.id : undefined,
)

const scope = computed<FindScope>(() => {
  if (scopeKind.value === 'scene' && sceneId.value) return { kind: 'scene', id: sceneId.value }
  if (scopeKind.value === 'chapter' && chapterId.value)
    return { kind: 'folder', id: chapterId.value }
  if (scopeKind.value === 'notes') return { kind: 'notes' }
  if (scopeKind.value === 'all') return { kind: 'all' }
  return { kind: 'manuscript' }
})
const options = computed<FindOptions>(() => ({
  query: find.value,
  caseSensitive: caseSensitive.value,
  wholeWord: wholeWord.value,
  regex: regex.value,
  scope: scope.value,
}))
const invalid = computed(() => !!find.value && regex.value && !findPattern(options.value))
/**
 * A Carnet looks in every one of its pages (docs/specs/2026-12-06-carnet.md, "Links and search"):
 * no manuscript, chapters or notes to choose among, and no snapshots, the history keeping each
 * page's text before.
 */
const carnet = computed(() => !!workspace.world?.carnet)
const results = computed<FindResult[]>(() => {
  void workspace.version
  void workspace.worldVersion
  if (!find.value) return []
  if (carnet.value) return workspace.world ? findInPages(workspace.world, options.value) : []
  return workspace.vault ? findInVault(workspace.vault, options.value) : []
})
const total = computed(() => results.value.reduce((s, r) => s + r.matches.length, 0))
watch([find, replacement, options], () => (done.value = ''))
// Handed over from another search (the find bar, Cmd+K): start with its words, its options and
// where it looked. Open already, the sheet takes them in place.
watch(
  () => ui.replaceStart,
  (s) => {
    if (!s) return
    ui.replaceStart = null
    find.value = s.query
    if (s.replacement !== undefined) replacement.value = s.replacement
    caseSensitive.value = !!s.caseSensitive
    wholeWord.value = !!s.wholeWord
    regex.value = !!s.regex
    // The search that handed over may give focus back to where it came from as it closes
    // (Cmd+K): the words are taken here, so the field keeps it.
    requestAnimationFrame(() => requestAnimationFrame(() => findField.value?.focus()))
    if (typeof s.scope === 'object') {
      picked.value = s.scope.doc
      scopeKind.value = 'scene'
    } else if (s.scope) {
      picked.value = null
      scopeKind.value = s.scope
    }
  },
  { immediate: true },
)
watch(
  () => ui.replaceOpen,
  (o) => {
    if (o) return
    // Closed: the next time, "This scene" is the one open again.
    if (picked.value && scopeKind.value === 'scene') scopeKind.value = 'manuscript'
    picked.value = null
  },
)

/**
 * What the last replace changed, each with the snapshot taken first (a page: its text before):
 * Undo puts them back.
 */
const undoable = ref<{ id: string; snapshot?: Snapshot; before?: string }[]>([])
async function replaceOne(r: FindResult, i: number) {
  const v = workspace.vault
  const m = r.matches[i]
  if (!v || !m) return
  const w = workspace.world
  if (carnet.value && w) {
    const before = w.get(r.id)?.body
    if (before === undefined) return
    const next = replaceIn(before, options.value, replacement.value, m)
    if (next === before) return
    const saved = await w.savePage(r.id, next)
    undoable.value = [{ id: saved.entry.id, before }]
    workspace.touchWorld()
    workspace.textChange++
    return
  }
  if (shiro.isLocked(r.id)) return void (done.value = t('replace.locked', { title: r.title }))
  const body = v.bodyOf(r.id)
  const next = replaceIn(body, options.value, replacement.value, m)
  if (next === body) return
  const snapshot = await v.takeSnapshot(r.id, t('replace.snapshotName', { find: find.value }))
  await v.saveScene(r.id, next)
  undoable.value = [{ id: r.id, snapshot }]
  workspace.touch()
  workspace.textChange++
}
async function replaceAll() {
  const v = workspace.vault
  if (!v || !total.value) return
  const w = workspace.world
  if (carnet.value && w) {
    const changed: { id: string; before: string }[] = []
    const count = await replaceAllInPages(w, options.value, replacement.value, {
      changed: (id, before) => changed.push({ id, before }),
    })
    undoable.value = changed
    workspace.touchWorld()
    workspace.textChange++
    done.value = t('replace.replaced', { n: n(count, 'count') }, count)
    return
  }
  const changed: { id: string; snapshot: Snapshot }[] = []
  let skipped = 0
  const count = await replaceAllInVault(
    v,
    options.value,
    replacement.value,
    t('replace.snapshotName', { find: find.value }),
    {
      // Locked scenes are left as they are, and said so.
      skip: (id) => shiro.isLocked(id) && ++skipped > 0,
      changed: (id, snapshot) => changed.push({ id, snapshot }),
    },
  )
  undoable.value = changed
  workspace.touch()
  workspace.textChange++
  done.value = [
    t('replace.replaced', { n: n(count, 'count') }, count),
    ...(skipped ? [t('replace.skippedLocked', { n: skipped }, skipped)] : []),
  ].join(' ')
}
/** The project's saved replacements: pairs run all at once (a renamed character, house style). */
interface SavedPair {
  find: string
  replace: string
  caseSensitive?: boolean
  wholeWord?: boolean
}
const pairs = ref<SavedPair[]>([])
watch(
  () => workspace.vault,
  (v) => (pairs.value = ((v?.project.replacements as SavedPair[] | undefined) ?? []).slice()),
  { immediate: true },
)
async function savePairs(list: SavedPair[]) {
  pairs.value = list
  await workspace.vault?.saveProject({ replacements: list })
}
function keepPair() {
  if (!find.value.trim() || regex.value) return
  const p: SavedPair = {
    find: find.value,
    replace: replacement.value,
    ...(caseSensitive.value ? { caseSensitive: true } : {}),
    ...(wholeWord.value ? { wholeWord: true } : {}),
  }
  void savePairs([...pairs.value.filter((x) => x.find !== p.find), p])
}
/** Runs every saved pair over the scope, one after another; Undo replace puts it all back. */
async function runPairs() {
  const v = workspace.vault
  if (!v || !pairs.value.length) return
  const changed: { id: string; snapshot: Snapshot }[] = []
  let count = 0
  for (const p of pairs.value)
    count += await replaceAllInVault(
      v,
      { query: p.find, caseSensitive: p.caseSensitive, wholeWord: p.wholeWord, scope: scope.value },
      p.replace,
      t('replace.snapshotList'),
      {
        skip: (id) => shiro.isLocked(id),
        // The first snapshot of a document is the one to go back to.
        changed: (id, snapshot) =>
          !changed.some((c) => c.id === id) && changed.push({ id, snapshot }),
      },
    )
  undoable.value = changed
  workspace.touch()
  workspace.textChange++
  done.value = t('replace.replaced', { n: n(count, 'count') }, count)
}
/** Puts back every document the last replace changed, from the snapshots it took. */
async function undoReplace() {
  const v = workspace.vault
  if (!v || !undoable.value.length) return
  const w = workspace.world
  for (const u of undoable.value)
    if (u.before !== undefined && w?.get(u.id)) await w.savePage(u.id, u.before)
    else if (u.snapshot && v.node(u.id)) await v.saveScene(u.id, await v.readSnapshot(u.snapshot))
  const n = undoable.value.length
  undoable.value = []
  workspace.touch()
  workspace.textChange++
  done.value = t('replace.undone', { n }, n)
}
async function saveCollection() {
  const v = workspace.vault
  if (!v || !find.value.trim()) return
  const list = await v.readCollections()
  const c = {
    id: crypto.randomUUID(),
    name: find.value.trim(),
    kind: 'smart' as const,
    filter: { text: find.value.trim() },
  }
  await v.saveCollections([...list, c])
  boardStore.collections = [...list, c]
  boardStore.collectionId = c.id
  ui.replaceOpen = false
  void router.push({ name: 'lens', params: { projectId: workspace.currentId!, lens: 'board' } })
}
/** Opens a document at a match: the occurrence clicked, not the first one with the same words. */
function open(r: FindResult, i = 0) {
  if (carnet.value) {
    void router.push({
      name: 'lens',
      params: { projectId: workspace.currentId!, lens: 'world' },
      query: { entry: r.id },
    })
    return
  }
  const m = r.matches[i]
  const same = r.matches.slice(0, i).filter((x) => x.text.toLowerCase() === m?.text.toLowerCase())
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId!, lens: 'write' },
    query: { scene: r.id, q: m?.text ?? '', qi: String(same.length) },
  })
}
</script>

<template>
  <!-- Not modal: the text stays open to edit while the sheet is up. -->
  <DialogRoot v-model:open="ui.replaceOpen" :modal="false">
    <DialogPortal>
      <DialogContent
        class="sheet"
        :aria-describedby="undefined"
        @interact-outside="(e: Event) => e.preventDefault()"
      >
        <DialogTitle class="shiro-dialog-title">{{ t('replace.title') }}</DialogTitle>
        <label class="shiro-field">
          {{ t('replace.find') }}
          <input
            ref="findField"
            v-model="find"
            class="shiro-input"
            name="find"
            spellcheck="false"
            autofocus
          />
        </label>
        <label class="shiro-field">
          {{ t('replace.with') }}
          <input v-model="replacement" class="shiro-input" name="replacement" spellcheck="false" />
        </label>
        <div class="opts">
          <label
            ><input v-model="caseSensitive" type="checkbox" />
            {{ t('replace.caseSensitive') }}</label
          >
          <label><input v-model="wholeWord" type="checkbox" /> {{ t('replace.wholeWord') }}</label>
          <label><input v-model="regex" type="checkbox" /> {{ t('replace.regex') }}</label>
        </div>
        <label v-if="!carnet" class="shiro-field">
          {{ t('replace.scope') }}
          <ShiroSelect v-model="scopeKind" name="scope">
            <option value="manuscript">{{ t('replace.scopes.manuscript') }}</option>
            <option v-if="chapterId" value="chapter">{{ t('replace.scopes.chapter') }}</option>
            <option v-if="sceneId" value="scene">
              {{
                pickedTitle
                  ? t('replace.scopes.named', { title: pickedTitle })
                  : t('replace.scopes.scene')
              }}
            </option>
            <option value="notes">{{ t('replace.scopes.notes') }}</option>
            <option value="all">{{ t('replace.scopes.all') }}</option>
          </ShiroSelect>
        </label>
        <div class="actions">
          <button type="button" class="shiro-button primary" :disabled="!total" @click="replaceAll">
            {{ t('replace.replaceAll') }}
          </button>
          <button
            v-if="!carnet"
            type="button"
            class="shiro-button"
            :disabled="!find.trim() || regex"
            :title="t('replace.keepPairHint')"
            @click="keepPair"
          >
            {{ t('replace.keepPair') }}
          </button>
          <button
            v-if="undoable.length"
            type="button"
            class="shiro-button"
            data-testid="undo-replace"
            @click="undoReplace"
          >
            {{ t('replace.undo') }}
          </button>
          <button
            v-if="!carnet"
            type="button"
            class="shiro-button"
            :disabled="!find.trim() || regex"
            @click="saveCollection"
          >
            {{ t('replace.saveCollection') }}
          </button>
        </div>
        <details v-if="pairs.length && !carnet" class="pairs" data-testid="saved-replacements">
          <summary>{{ t('replace.saved', { n: pairs.length }) }}</summary>
          <ul>
            <li v-for="p in pairs" :key="p.find">
              <span
                ><b>{{ p.find }}</b> → {{ p.replace || t('replace.nothing') }}</span
              >
              <button
                type="button"
                class="shiro-button small"
                :aria-label="t('replace.forgetPair', { find: p.find })"
                @click="savePairs(pairs.filter((x) => x !== p))"
              >
                {{ t('replace.forget') }}
              </button>
            </li>
          </ul>
          <button type="button" class="shiro-button primary" @click="runPairs">
            {{ t('replace.runAll', { n: pairs.length }) }}
          </button>
        </details>
        <p class="summary" role="status">
          <template v-if="done">{{ done }}</template>
          <template v-else-if="invalid">{{ t('replace.invalid') }}</template>
          <template v-else-if="find && !total">{{ t('replace.none') }}</template>
          <template v-else-if="total"
            >{{ t('replace.matches', { n: n(total, 'count') }, total) }}
            {{ t('replace.inDocs', { n: results.length }, results.length) }}</template
          >
        </p>
        <div class="results">
          <section v-for="r in results" :key="r.id" class="doc">
            <h3>
              <button
                type="button"
                class="doc-title"
                :aria-label="t('replace.open', { title: r.title })"
                @click="open(r)"
              >
                {{ r.title }}
              </button>
              <span class="mono-count">{{ r.matches.length }}</span>
            </h3>
            <div v-for="(m, i) in r.matches.slice(0, 50)" :key="m.from" class="match">
              <button type="button" class="ctx" @click="open(r, i)">
                {{ m.context.slice(0, m.at) }}<mark>{{ m.text }}</mark
                >{{ m.context.slice(m.at + m.text.length) }}
              </button>
              <button
                type="button"
                class="shiro-button small"
                :aria-label="t('replace.replaceOneLabel', { title: r.title })"
                @click="replaceOne(r, i)"
              >
                {{ t('replace.replaceOne') }}
              </button>
            </div>
          </section>
        </div>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button">{{ t('replace.close') }}</DialogClose>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.pairs {
  margin: var(--space-2) 0;
  font: var(--type-ui-body);
}
.pairs ul {
  margin: 6px 0;
  padding: 0;
  list-style: none;
}
.pairs li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 0;
}
.sheet {
  position: fixed;
  z-index: 41;
  top: 12px;
  right: 12px;
  bottom: 12px;
  width: min(440px, calc(100 * var(--vw) - 24px));
  display: flex;
  flex-direction: column;
  padding: var(--space-5);
  border-radius: var(--radius-sheet);
  background: var(--sheet);
  color: var(--ink);
  box-shadow: var(--shadow-float);
}
.opts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  margin-bottom: var(--space-4);
  font: var(--type-ui-body);
}
.opts label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.actions {
  display: flex;
  gap: var(--space-2);
}
.summary {
  min-height: 20px;
  margin: var(--space-3) 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.results {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 0 calc(-1 * var(--space-2));
  padding: 0 var(--space-2);
}
.doc h3 {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 12px 0 4px;
}
.doc-title {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--ink);
  font: 500 15px/20px var(--font-serif);
  text-align: left;
}
.doc-title:hover {
  text-decoration: underline;
}
.match {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
}
.ctx {
  flex: 1;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  min-width: 0;
  font: 400 13px/19px var(--font-serif);
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
mark {
  background: var(--vermilion-soft);
  color: var(--ink);
}
.small {
  height: 26px;
  padding: 0 10px;
  font-size: 13px;
}
</style>
