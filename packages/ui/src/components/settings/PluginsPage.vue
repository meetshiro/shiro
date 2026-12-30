<script setup lang="ts">
import type { SkillListing } from '@shiro/core'
import {
  needsReview,
  pluginLayers,
  type Permission,
  type PluginManifest,
  type PluginPackage,
} from '@shiro/sdk'
import { Puzzle } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useOpenExtras } from '../../extras/open'
import { impliedBeyond, layerCounts, permissionLabels } from '../plugins/summary'
import { usePluginsStore, type InstalledPlugin, MY_TEMPLATES_PREFIX } from '../../stores/plugins'
import { useWorkspaceStore } from '../../stores/workspace'
import { useConfirm } from '../../composables/useConfirm'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import MyTemplates from '../templates/MyTemplates.vue'

// Settings, Plugins (plugins spec sections 10 and 11.1): installed plugins with their layers and
// permissions, on or off for the account and this project; the gallery of skills and plugins;
// and, for authors, installing from a link or a folder.
const { t, locale, d } = useI18n()
const { asking, askOpen, ask, confirmAsk } = useConfirm()
// An app from a phone store runs only the plugins built into it: no link, no folder, no update.
const store = !!useBackend().store
// Before the watcher below: it reads the store as it is set up.
const plugins = usePluginsStore()
// A listing that would replace a plugin of the writer's own: asked, never done without a word.
watch(
  () => plugins.clash,
  (c) => {
    if (!c) return
    plugins.clash = null
    ask({
      title: t('settings.plugins.exists.title', { name: c.listing.title }),
      message: c.message,
      action: t('settings.plugins.exists.replace'),
      cancel: t('settings.plugins.exists.keep'),
      run: () => plugins.installListing(c.listing, { replace: true }),
    })
  },
)
const workspace = useWorkspaceStore()
const route = useRoute()
const router = useRouter()
const fr = computed(() => locale.value === 'fr')

// Browsing moved to Extras (docs/extras.md): the Gallery tab, and every old link to it
// (?view=gallery, with type=skill from the skills pages), open Extras on Tools or Shiro AI.
// Turning plugins on or off, their permissions and their projects stay here.
const openExtras = useOpenExtras()
function toExtras() {
  const { view: _v, type, ...rest } = route.query
  void _v
  void router.replace({ query: { ...rest, extras: type === 'skill' ? 'ai' : 'tools' } })
}
watch(
  () => route.query.view,
  (v) => v === 'gallery' && toExtras(),
)
onMounted(async () => {
  // Once this page's dialog is up, so Extras opens over it and takes the pointer.
  if (route.query.view === 'gallery') toExtras()
  const from = route.query.from
  if (typeof from === 'string' && workspace.currentId !== from) await workspace.open(from)
  void plugins.checkUpdates()
})

const name = (m: PluginManifest) => (fr.value && m.nameFr) || m.name
const describe = (m: PluginManifest) => (fr.value && m.descriptionFr) || m.description
const perms = (list: readonly string[]) => permissionLabels(list, t)
const layers = (m: PluginManifest) => pluginLayers(m).map((l) => t(`settings.plugins.layers.${l}`))

// ---------------------------------------------------------------- installing, after a look

const confirming = ref<
  | { kind: 'package'; pkg: PluginPackage; origin: 'link' | 'file'; source: string }
  | { kind: 'listing'; listing: SkillListing; manifest: PluginManifest | null }
  | { kind: 'project'; plugin: InstalledPlugin }
  | null
>(null)
const confirmOpen = computed({
  get: () => !!confirming.value,
  set: (v: boolean) => {
    if (!v) confirming.value = null
  },
})
const shown = computed<{
  name: string
  permissions: readonly string[]
  /** What its actions may do by their kind, beyond its own permissions. */
  implied: string[]
  layers: string[]
  hosts: string[]
  review: boolean
} | null>(() => {
  const c = confirming.value
  if (!c) return null
  const m =
    c.kind === 'package' ? c.pkg.manifest : c.kind === 'project' ? c.plugin.manifest : c.manifest
  if (!m)
    return c.kind === 'listing'
      ? {
          name: c.listing.title,
          permissions: [],
          implied: [],
          layers: [],
          hosts: [],
          review: false,
        }
      : null
  const files = c.kind === 'package' ? c.pkg.files : c.kind === 'project' ? c.plugin.files : null
  return {
    name: name(m),
    permissions: m.permissions,
    implied: impliedBeyond(m, files),
    layers: layerCounts(m, t),
    hosts: m.hosts ?? [],
    // Nothing from a link or a file was reviewed by anyone (plugins spec section 10.2).
    review: c.kind === 'package',
  }
})
async function confirm() {
  const c = confirming.value
  confirming.value = null
  if (!c) return
  if (c.kind === 'package') await plugins.install(c.pkg, c.origin, c.source)
  else if (c.kind === 'listing') await plugins.installListing(c.listing)
  else plugins.approve(c.plugin)
}

const link = ref('')
async function fromLink() {
  const url = link.value.trim()
  if (!url) return
  const pkg = await plugins.preview(url)
  if (pkg) confirming.value = { kind: 'package', pkg, origin: 'link', source: url }
}

const fileError = ref<string | null>(null)
const folder = ref<HTMLInputElement>()
/** A plugin folder: `shiro-plugin.json` and the files it names, or a bare skill folder. */
async function picked(ev: Event) {
  const input = ev.target as HTMLInputElement
  const list = [...(input.files ?? [])]
  input.value = ''
  fileError.value = null
  const rel = (f: File) => (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name
  const files: Record<string, string> = {}
  for (const f of list) if (!/node_modules|\.git\//.test(rel(f))) files[rel(f)] = await f.text()
  const pkg = plugins.packageFromFiles(files)
  if (typeof pkg === 'string') fileError.value = pkg
  else confirming.value = { kind: 'package', pkg, origin: 'file', source: 'file' }
}

// ---------------------------------------------------------------- what is installed

// The writer's own plugins first; the ones that ship with Shiro (the Structure board) after them, so
// "No plugins yet." still speaks of the writer's.
const mine = computed(() => plugins.installed)
const fromProject = computed(() =>
  plugins.inProject.filter((p) => !plugins.installed.some((x) => x.manifest.id === p.manifest.id)),
)
/** Plugins that ship with Shiro, unless a copy of the same id that runs here replaces them. */
const builtins = computed(() =>
  plugins.builtins.filter(
    (p) =>
      !plugins.installed.some((x) => x.manifest.id === p.manifest.id && !x.held) &&
      !plugins.inProject.some((x) => x.manifest.id === p.manifest.id && !x.held),
  ),
)
const updateOf = (id: string) => plugins.updates.find((u) => u.id === id)
const submitted = ref<string | null>(null)
async function submit(p: InstalledPlugin) {
  const r = await plugins.submit(p.manifest.id).catch(() => null)
  submitted.value = r
    ? t(`settings.plugins.submitted.${r.listing.status === 'pending' ? 'review' : 'live'}`)
    : null
}
const inProject = (p: InstalledPlugin) =>
  plugins.inProject.some((x) => x.manifest.id === p.manifest.id)
</script>

<template>
  <p class="intro">{{ t('settings.plugins.intro') }}</p>
  <p v-if="store" class="intro" data-testid="plugins-store-only">
    {{ t('settings.plugins.storeOnly') }}
  </p>
  <p class="extras-way">
    {{ t(store ? 'extras.openHintStore' : 'extras.openHint') }}
    <button
      type="button"
      class="shiro-button small"
      data-testid="plugins-open-extras"
      @click="openExtras('tools')"
    >
      {{ t('extras.open') }}
    </button>
  </p>

  <div class="shiro-islands">
    <section class="shiro-island">
      <p v-if="!store && !mine.length && !fromProject.length" class="none">
        {{ t('settings.plugins.noneInstalled') }}
      </p>
      <div
        v-for="p in [...mine, ...fromProject, ...builtins]"
        :key="`${p.origin} ${p.manifest.id}`"
        class="plugin"
        :data-testid="p.origin === 'builtin' ? 'plugin-builtin' : 'plugin-installed'"
        :data-plugin="p.manifest.id"
      >
        <Puzzle :size="20" :stroke-width="1.8" class="icon" aria-hidden="true" />
        <div class="body">
          <b>{{ name(p.manifest) }}</b>
          <span class="version">{{ p.manifest.version }}</span>
          <span v-for="l in layers(p.manifest)" :key="l" class="chip">{{ l }}</span>
          <span v-if="p.listing" class="chip">{{ t('settings.plugins.origin.gallery') }}</span>
          <span v-else-if="p.manifest.id.startsWith(MY_TEMPLATES_PREFIX)" class="chip">{{
            t('settings.plugins.origin.mine')
          }}</span>
          <span v-else class="chip">{{ t(`settings.plugins.origin.${p.origin}`) }}</span>
          <p>{{ describe(p.manifest) }}</p>
          <p v-if="p.blocked" class="err" role="alert">{{ t('settings.plugins.blocked') }}</p>
          <p v-else-if="p.removed" class="warn">{{ t('settings.plugins.removedListing') }}</p>
          <p v-if="p.held" class="note held" data-testid="plugin-held">
            {{ t('settings.plugins.held') }}
          </p>
          <p
            v-if="
              !p.held &&
              plugins.projectUpdates.some((u) => u.id === p.manifest.id) &&
              p.origin === 'project'
            "
            class="warn"
          >
            {{
              t('settings.plugins.projectUpdate', {
                to: plugins.projectUpdates.find((u) => u.id === p.manifest.id)!.to,
              })
            }}
            <button
              type="button"
              class="shiro-button"
              @click="plugins.updateProjectCopy(p.manifest.id)"
            >
              {{ t('settings.plugins.updateProject') }}
            </button>
          </p>
          <small>
            {{ t('settings.plugins.by', { author: p.manifest.author }) }}
            <template v-if="p.installedAt">
              ·
              {{
                t('settings.plugins.since', { date: d(new Date(p.installedAt), 'short') })
              }}</template
            >
            · {{ perms(p.manifest.permissions).join(', ') }}
          </small>
          <small v-if="p.manifest.hosts?.length">{{
            t('settings.plugins.hosts', { hosts: p.manifest.hosts.join(', ') })
          }}</small>
          <small>
            <a :href="p.manifest.repository" target="_blank" rel="noopener">{{
              t('settings.plugins.source')
            }}</a>
          </small>
          <small
            v-if="
              !p.held &&
              (p.manifest.permissions.includes('ai') || p.manifest.permissions.includes('media'))
            "
          >
            {{
              plugins.usage[p.manifest.id]?.cap
                ? t('settings.plugins.creditsCapped', {
                    n: plugins.usedBy(p.manifest.id),
                    cap: plugins.usage[p.manifest.id]!.cap,
                  })
                : t('settings.plugins.credits', { n: plugins.usedBy(p.manifest.id) })
            }}
            <label class="cap">
              {{ t('settings.plugins.cap') }}
              <input
                type="number"
                min="0"
                step="10"
                :value="plugins.usage[p.manifest.id]?.cap ?? ''"
                :placeholder="t('settings.plugins.noCap')"
                data-testid="plugin-cap"
                @change="
                  (e) => {
                    const v = (e.target as HTMLInputElement).value
                    plugins.setCap(p.manifest.id, v === '' ? null : Math.max(0, Number(v)))
                  }
                "
              />
            </label>
          </small>
          <p v-if="plugins.paused.includes(p.manifest.id)" class="err" role="alert">
            {{ t('settings.plugins.paused') }}
            <button type="button" class="shiro-button" @click="plugins.resume(p.manifest.id)">
              {{ t('settings.plugins.resume') }}
            </button>
          </p>
          <p v-if="plugins.error?.id === p.manifest.id" class="err" role="alert">
            {{ plugins.error.message }}
          </p>
        </div>
        <div class="controls">
          <template v-if="p.origin === 'project' && !p.held && !plugins.scriptAllowed(p)">
            <button
              type="button"
              class="shiro-button primary"
              @click="confirming = { kind: 'project', plugin: p }"
            >
              {{ t('settings.plugins.turnOn') }}
            </button>
          </template>
          <template v-else-if="p.origin !== 'project' && !p.held">
            <label class="toggle">
              <span>{{ t('settings.plugins.on') }}</span>
              <button
                type="button"
                role="switch"
                class="switch"
                :aria-checked="p.enabled"
                :aria-label="t('settings.plugins.onFor', { name: p.manifest.name })"
                @click="plugins.setEnabled(p.manifest.id, !p.enabled)"
              />
            </label>
            <label v-if="workspace.current" class="toggle">
              <span>{{
                t('settings.plugins.inProject', { project: workspace.current.title })
              }}</span>
              <button
                type="button"
                role="switch"
                class="switch"
                :aria-checked="!p.offIn.includes(workspace.current.id)"
                :aria-label="
                  t('settings.plugins.inProjectFor', {
                    name: p.manifest.name,
                    project: workspace.current.title,
                  })
                "
                @click="plugins.setInProject(p.manifest.id, p.offIn.includes(workspace.current.id))"
              />
            </label>
          </template>
          <div class="links">
            <button
              v-if="updateOf(p.manifest.id)"
              type="button"
              class="link"
              @click="plugins.update(p.manifest.id, updateOf(p.manifest.id)!.morePermissions)"
            >
              {{
                updateOf(p.manifest.id)!.morePermissions
                  ? t('settings.plugins.updateAgree')
                  : t('settings.plugins.update')
              }}
            </button>
            <button
              v-if="
                workspace.vault &&
                !p.held &&
                p.origin !== 'project' &&
                p.origin !== 'builtin' &&
                !inProject(p)
              "
              type="button"
              class="link"
              @click="plugins.addToProject(p.manifest.id)"
            >
              {{ t('settings.plugins.addToProject') }}
            </button>
            <button
              v-if="workspace.vault && (p.origin === 'project' || inProject(p))"
              type="button"
              class="link"
              @click="plugins.removeFromProject(p.manifest.id)"
            >
              {{ t('settings.plugins.removeFromProject') }}
            </button>
            <button
              v-if="p.origin === 'file' && p.cloudId && !p.held"
              type="button"
              class="link"
              @click="submit(p)"
            >
              {{ t('settings.plugins.submit') }}
            </button>
            <button
              v-if="p.origin !== 'project' && p.origin !== 'builtin'"
              type="button"
              class="link danger"
              @click="
                ask({
                  title: t('confirm.removeTitle', { name: p.manifest.name }),
                  message: t('confirm.plugin'),
                  action: t('confirm.remove'),
                  run: () => plugins.remove(p.manifest.id),
                })
              "
            >
              {{ t('settings.plugins.remove') }}
            </button>
          </div>
        </div>
      </div>
      <p v-if="submitted" class="note" role="status">{{ submitted }}</p>
    </section>

    <MyTemplates />

    <section v-if="!store" class="shiro-island" data-testid="plugins-developers">
      <h3 class="t-section-title">{{ t('settings.plugins.developers') }}</h3>
      <div class="row">
        <div>
          <b>{{ t('settings.plugins.fromLink') }}</b>
          <small>{{ t('settings.plugins.fromLinkHint') }}</small>
        </div>
        <form class="link-form" @submit.prevent="fromLink">
          <input
            v-model="link"
            class="shiro-input"
            type="url"
            :aria-label="t('settings.plugins.fromLink')"
            placeholder="https://…/shiro-plugin.json"
          />
          <button type="submit" class="shiro-button" :disabled="!link.trim() || !!plugins.busy">
            {{ t('settings.plugins.look') }}
          </button>
        </form>
      </div>
      <p v-if="plugins.error && plugins.error.id === link.trim()" class="err" role="alert">
        {{ t('settings.plugins.failed', { error: plugins.error.message }) }}
      </p>
      <div class="row">
        <div>
          <b>{{ t('settings.plugins.fromFolder') }}</b>
          <small>{{ t('settings.plugins.fromFolderHint') }}</small>
        </div>
        <button type="button" class="shiro-button" @click="folder?.click()">
          {{ t('settings.plugins.chooseFolder') }}
        </button>
        <input
          ref="folder"
          type="file"
          webkitdirectory
          multiple
          hidden
          data-testid="plugin-folder"
          :aria-label="t('settings.plugins.chooseFolder')"
          @change="picked"
        />
      </div>
      <p v-if="fileError" class="err" role="alert">{{ fileError }}</p>
      <p class="note">{{ t('settings.plugins.makeOne') }}</p>
    </section>
  </div>

  <DialogRoot v-model:open="confirmOpen">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent v-if="shown" class="shiro-dialog">
        <DialogTitle class="shiro-dialog-title">{{
          confirming?.kind === 'project'
            ? t('settings.plugins.confirmProject', { name: shown.name })
            : t('settings.plugins.confirm', { name: shown.name })
        }}</DialogTitle>
        <DialogDescription v-if="shown.layers.length" class="hint">
          {{ t('settings.plugins.brings', { layers: shown.layers.join(', ') }) }}
        </DialogDescription>
        <p class="hint">{{ t('settings.plugins.confirmHint') }}</p>
        <ul class="perms">
          <template v-if="shown.permissions.length || !shown.implied.length">
            <li v-for="p in perms(shown.permissions as Permission[])" :key="p">{{ p }}</li>
          </template>
          <li v-for="p in shown.implied" :key="`implied-${p}`" class="implied">
            {{ t('settings.plugins.implied', { what: perms([p])[0] }) }}
          </li>
          <li v-if="shown.hosts.length">
            {{ t('settings.plugins.hosts', { hosts: shown.hosts.join(', ') }) }}
          </li>
        </ul>
        <p v-if="shown.review" class="warn">
          {{
            confirming?.kind === 'package' && needsReview(confirming.pkg.manifest)
              ? t('settings.plugins.unreviewedCode')
              : t('settings.plugins.unreviewed')
          }}
        </p>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button">{{ t('scene.cancel') }}</DialogClose>
          <button type="button" class="shiro-button primary" @click="confirm">
            {{
              confirming?.kind === 'project'
                ? t('settings.plugins.turnOn')
                : t('settings.plugins.install')
            }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
    <ConfirmDialog
      v-model:open="askOpen"
      :title="asking?.title ?? ''"
      :message="asking?.message"
      :action="asking?.action ?? ''"
      :cancel="asking?.cancel"
      danger
      @confirm="confirmAsk"
    />
  </DialogRoot>
</template>

<style scoped>
.intro,
.none,
.note {
  margin: 0 0 16px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.extras-way {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  margin: 0 0 16px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.plugin {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding: 14px 0;
}
/* A long list of like items. */
.shiro-island .plugin {
  padding: 12px 0;
  border-bottom: 0;
}
.shiro-island .body b {
  font: var(--type-ui-body);
}
.shiro-island .chip {
  background: var(--lift);
}
.shiro-island .note:last-child {
  margin: 4px 0;
  font: var(--type-ui-meta);
}
.icon {
  flex: none;
  margin-top: 2px;
  color: var(--ink-muted);
}
.body {
  flex: 1;
  min-width: 220px;
}
.body b {
  font: var(--type-ui-body-strong);
  color: var(--ink);
  margin-right: 6px;
}
.body p {
  margin: 4px 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.body small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.version {
  margin-right: 6px;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.chip {
  display: inline-block;
  margin: 0 4px 2px 0;
  padding: 0 7px;
  border-radius: var(--radius-pill);
  background: var(--paper-sunken);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.chip.strong {
  background: var(--ai-soft);
  color: var(--ai);
}
.controls {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}
.toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.links {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
}
.link:hover {
  color: var(--ink);
  text-decoration: underline;
}
.link.danger:hover {
  color: var(--danger);
}
.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
}
.link-form {
  display: flex;
  gap: 6px;
}
.link-form input {
  width: min(320px, 60 * var(--vw));
}
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.filters input {
  flex: 1;
  min-width: 160px;
}
.err {
  margin: 6px 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.hint {
  margin: 0 0 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.perms {
  margin: 0 0 12px;
  padding-left: 18px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.warn {
  margin: 0 0 12px;
  font: var(--type-ui-body);
  color: var(--danger);
}
.cap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: 8px;
}
.cap input {
  width: 72px;
  height: 24px;
  padding: 0 6px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-sm);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.back {
  margin-bottom: 12px;
}
.title-link {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.title-link:hover b {
  text-decoration: underline;
}
.check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-body);
  color: var(--ink);
}
</style>
