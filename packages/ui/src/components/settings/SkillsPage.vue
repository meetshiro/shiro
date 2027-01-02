<script setup lang="ts">
import AiButton from '../base/AiButton.vue'
import AiMark from '../base/AiMark.vue'
import { BUILTIN_SKILLS, BUILTIN_STRUCTURE_SKILLS, skillFolderName, type Skill } from '@shiro/ai'
import { CloudError } from '@shiro/core'
import { Ellipsis } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useSkillLabels } from '../../composables/useSkillLabels'
import { useSkillsStore, type SkillDraft } from '../../stores/skills'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import LearnVoice from './skills/LearnVoice.vue'
import SkillPage from './skills/SkillPage.vue'
import SkillImport from './skills/SkillImport.vue'
import SkillReview from './skills/SkillReview.vue'

// Settings, AI, Skills (AI System section 9): Official (shipped with Shiro), Installed from the
// gallery and Mine (the writer's library; on this device while signed out). Skills are always the
// writer's, never a project's: what Shiro keeps of one book (its style, its characters' voices) is
// not listed here. New, import, edit, duplicate, export, delete and submit; the gallery and the
// admins' review queue open in place. "Learn your voice" drafts a voice skill from the open
// project's scenes, kept in the library.
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const skills = useSkillsStore()
const workspace = useWorkspaceStore()
const label = useSkillLabels()

const view = computed(() => {
  const v = route.query.view
  return v === 'gallery' || (v === 'review' && skills.admin) ? v : 'library'
})
function go(v: 'library' | 'gallery' | 'review') {
  const { view: _old, ...rest } = route.query
  void _old
  // Skills are one category of the plugin gallery (plugins spec section 10.1).
  if (v === 'gallery')
    void router.push({
      name: 'settings',
      params: { section: 'plugins' },
      query: { ...rest, view: 'gallery', type: 'skill' },
    })
  else router.replace({ query: v === 'library' ? rest : { ...rest, view: v } })
}
// An old link to the skills gallery goes to the one gallery.
watch(
  () => route.query.view,
  (v) => v === 'gallery' && go('gallery'),
  { immediate: true },
)

onMounted(async () => {
  // Opened from a project (the composer's menu, a link): its skills are the ones shown.
  const from = route.query.from
  if (typeof from === 'string' && workspace.currentId !== from) await workspace.open(from)
  if (skills.signedIn && skills.reachable) {
    void skills.loadLibrary().then(() => skills.checkUpdates())
    void skills.loadSubmissions()
  }
})

// An agent saves to the library from outside the app (Claude over the connector): while this page
// is open the library is read again every few seconds, so its skill appears without a reload,
// marked New and with who added it, first in Mine.
const unfollow = skills.follow()
onBeforeUnmount(unfollow)

const installed = computed(() => skills.installed)
const mine = computed(() => {
  const own = skills.account.filter((s) => !s.gallery)
  return [...own.filter((s) => skills.isNew(s)), ...own.filter((s) => !skills.isNew(s))]
})
/** "Added by Claude" or "Changed by Claude", for a skill an agent saved. */
function byLine(s: Skill): string | null {
  const a = skills.agentOf(s)
  if (!a) return null
  return a.made
    ? t('settings.skills.addedBy', { name: a.by })
    : t('settings.skills.changedBy', { name: a.by })
}
const updateFor = (s: Skill) => skills.updates.find((u) => u.listing === s.gallery?.listing)

const message = ref<string | null>(null)
const error = ref<string | null>(null)
function failed(e: unknown) {
  error.value =
    (e as Error).message === 'offline' ? t('settings.skills.offline') : t('settings.skills.failed')
}

// ---------------------------------------------------------------- editor and import

const editorOpen = ref(false)
const editing = ref<Skill | null>(null)
const start = ref<SkillDraft | null>(null)
/** Made anew each time the page opens, so it starts from what it is given. */
const opened = ref(0)
const importOpen = ref(false)
const learnOpen = ref(false)

// The skill opens as a page in place of the list (pick 1D), named in the address (`?skill=`) so
// Back closes it and a reload opens it again: `account:name`, `new` for a new one.
const keyOf = (s: Skill | null) => (s ? `${s.where}:${s.name}` : 'new')
function show(s: Skill | null) {
  editorOpen.value = true
  opened.value++
  const skill = keyOf(s)
  if (route.query.skill !== skill) void router.push({ query: { ...route.query, skill } })
}
function closePage() {
  editorOpen.value = false
  if (route.query.skill === undefined) return
  const { skill: _s, ...rest } = route.query
  void _s
  void router.replace({ query: rest })
}
/** The address names a skill: open it, or a new one. */
function fromAddress() {
  const k = route.query.skill
  if (typeof k !== 'string') {
    if (editorOpen.value) editorOpen.value = false
    return
  }
  if (editorOpen.value) return
  if (k === 'new') return create()
  const [where, ...rest] = k.split(':')
  const name = rest.join(':')
  const s = skills.account.find((x) => x.where === where && x.name === name && !x.gallery)
  // Skills still loading: it opens once they are there.
  if (s) edit(s)
}
watch(() => route.query.skill, fromAddress)
watch(() => skills.account.length, fromAddress)
onMounted(fromAddress)

function create() {
  editing.value = null
  start.value = null
  show(null)
}
function edit(s: Skill) {
  skills.markSeen(s)
  editing.value = s
  start.value = null
  show(s)
}
// A learned voice goes to the library, where actions use it; learning it again replaces it.
function learned(d: SkillDraft) {
  editing.value = skills.account.find((s) => s.name === d.name && !s.gallery) ?? null
  start.value = d
  show(editing.value)
}
function duplicate(s: Skill) {
  const title = t('settings.skills.copyOf', { title: label.title(s) })
  editing.value = null
  start.value = {
    name: skills.freeName(skillFolderName(title) || `${s.name}-2`),
    title,
    ...(s.titleFr ? { titleFr: s.titleFr } : {}),
    description: s.description,
    ...(s.descriptionFr ? { descriptionFr: s.descriptionFr } : {}),
    kind: s.kind,
    languages: [...s.languages],
    short: s.short,
    body: s.body,
    ...(s.inspiredBy ? { inspiredBy: s.inspiredBy } : {}),
    ...(s.files ? { files: { ...s.files } } : {}),
    ...(s.pov ? { pov: [...s.pov] } : {}),
    ...(s.banned ? { banned: [...s.banned] } : {}),
    ...(s.fingerprint ? { fingerprint: s.fingerprint } : {}),
  }
  show(null)
}

async function exportZip(s: Skill) {
  error.value = null
  const r = await skills.exportZip(s).catch(failed)
  if (r) message.value = t('settings.skills.exported', { name: r })
}
async function exportFolder(s: Skill) {
  error.value = null
  const r = await skills.exportFolder(s).catch(failed)
  if (r) message.value = t('settings.skills.exported', { name: r })
}
async function update(s: Skill) {
  error.value = null
  await skills.update(s).catch(failed)
}

// ---------------------------------------------------------------- delete and submit

const deleting = ref<Skill | null>(null)
const deleteOpen = computed({
  get: () => !!deleting.value,
  set: (v: boolean) => {
    if (!v) deleting.value = null
  },
})
async function confirmDelete() {
  const s = deleting.value
  deleting.value = null
  if (s) await skills.remove(s).catch(failed)
}

const submitting = ref<Skill | null>(null)
const submitOpen = computed({
  get: () => !!submitting.value,
  set: (v: boolean) => {
    if (!v) submitting.value = null
  },
})
const submitProblems = ref<{ code: string; detail?: string; file?: string }[]>([])
async function confirmSubmit() {
  const s = submitting.value
  if (!s) return
  submitProblems.value = []
  try {
    const r = await skills.submit(s)
    submitting.value = null
    message.value =
      r.listing.status === 'pending'
        ? t('settings.skills.submit.waiting')
        : t('settings.skills.submit.sent')
  } catch (e) {
    if (e instanceof CloudError && e.code === 'checks') submitProblems.value = [{ code: 'refused' }]
    else failed(e)
    if (!(e instanceof CloudError)) submitting.value = null
  }
}

// Structures are craft skills too, but they are chosen in Settings › Project › Structure: one line
// here points there instead of a dozen entries (docs/structures).
const structureNames = new Set(BUILTIN_STRUCTURE_SKILLS.map((s) => s.name))
const official = BUILTIN_SKILLS.filter((s) => !structureNames.has(s.name))
// The writer's own first: they are the ones they look for.
const sections = computed(() => [
  {
    id: 'mine',
    skills: mine.value,
    empty: skills.signedIn ? t('settings.skills.empty.mine') : t('settings.skills.empty.signedOut'),
  },
  { id: 'installed', skills: installed.value, empty: t('settings.skills.empty.installed') },
  { id: 'official', skills: official, empty: '' },
])
</script>

<template>
  <SkillPage v-if="editorOpen" :key="opened" :editing="editing" :start="start" @close="closePage" />
  <template v-else>
    <div class="bar">
      <template v-if="view === 'library'">
        <button type="button" class="action primary" data-testid="skill-new" @click="create">
          {{ t('settings.skills.new') }}
        </button>
        <AiButton
          data-testid="skill-learn"
          :disabled="!workspace.vault"
          :title="workspace.vault ? undefined : t('settings.skills.learn.noProject')"
          @click="learnOpen = true"
        >
          {{ t('settings.skills.learn.open') }}
        </AiButton>
        <button type="button" class="action" data-testid="skill-import" @click="importOpen = true">
          {{ t('settings.skills.import') }}
        </button>
        <button type="button" class="action" data-testid="skill-browse" @click="go('gallery')">
          {{ t('settings.skills.browse') }}
        </button>
        <button v-if="skills.admin" type="button" class="action" @click="go('review')">
          {{ t('settings.skills.review.title') }}
        </button>
      </template>
      <button v-else type="button" class="action" @click="go('library')">
        {{ t('settings.skills.back') }}
      </button>
    </div>
    <p v-if="message" class="ok" role="status">{{ message }}</p>
    <p v-if="error" class="err" role="alert">{{ error }}</p>

    <SkillReview v-if="view === 'review'" />
    <template v-else>
      <p class="intro">{{ t('settings.skills.intro') }}</p>
      <div class="shiro-islands">
        <section v-for="sec in sections" :key="sec.id" class="shiro-island">
          <h3 class="t-section-title">{{ t(`settings.skills.sections.${sec.id}`) }}</h3>
          <p v-if="sec.id === 'official'" class="shiro-island-hint" data-testid="skill-structures">
            {{ t('settings.skills.structures', { n: BUILTIN_STRUCTURE_SKILLS.length }) }}
            <!-- Over a book, its Structure is one click away; from Home there is no book to open. -->
            <button
              v-if="route.name === 'lens-settings'"
              type="button"
              class="link"
              data-testid="skill-structures-open"
              @click="router.push({ name: 'settings', params: { section: 'structure' } })"
            >
              {{ t('settings.openPage', { page: t('publish.sections.structure') }) }}
            </button>
          </p>
          <p v-if="!sec.skills.length" class="none">{{ sec.empty }}</p>
          <section
            v-for="s in sec.skills"
            :key="`${sec.id}-${s.where}-${s.name}`"
            class="skill"
            :aria-label="label.title(s)"
            :data-testid="`skill-${sec.id}`"
          >
            <AiMark :size="16" :stroke-width="1.8" aria-hidden="true" />
            <div class="what">
              <b
                >{{ label.title(s) }}
                <span class="kind">{{ t(`shiro.skill.kind.${s.kind}`) }}</span>
                <span v-if="s.pov?.length" class="kind">{{
                  t('settings.skills.povOf', { names: s.pov.join(', ') })
                }}</span
                ><span v-if="skills.isNew(s)" class="fresh" data-testid="skill-new-mark">{{
                  t('settings.skills.fresh')
                }}</span></b
              >
              <small>{{ label.description(s) }}</small>
              <small v-if="byLine(s)" class="by" data-testid="skill-by">{{ byLine(s) }}</small>
              <small v-if="s.inspiredBy" class="inspired">{{
                t('settings.skills.inspired', { name: s.inspiredBy })
              }}</small>
              <small v-if="updateFor(s)" class="update">{{
                t('settings.skills.updateHint')
              }}</small>
            </div>
            <div class="controls">
              <button v-if="updateFor(s)" type="button" class="action primary" @click="update(s)">
                {{ t('settings.skills.update', { n: updateFor(s)!.to }) }}
              </button>
              <DropdownMenuRoot>
                <DropdownMenuTrigger
                  class="more tap"
                  :aria-label="t('settings.skills.more', { name: label.title(s) })"
                >
                  <Ellipsis :size="16" :stroke-width="1.8" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
                    <DropdownMenuItem
                      v-if="sec.id !== 'official'"
                      class="shiro-menu-item"
                      @select="edit(s)"
                    >
                      {{ t('settings.skills.edit') }}
                    </DropdownMenuItem>
                    <DropdownMenuItem class="shiro-menu-item" @select="duplicate(s)">
                      {{ t('settings.skills.duplicate') }}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      v-if="sec.id === 'mine' && skills.signedIn"
                      class="shiro-menu-item"
                      @select="submitting = s"
                    >
                      {{ t('settings.skills.submitTo') }}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator class="shiro-menu-sep" />
                    <DropdownMenuItem class="shiro-menu-item" @select="exportZip(s)">
                      {{ t('settings.skills.exportZip') }}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      v-if="skills.canExportFolder"
                      class="shiro-menu-item"
                      @select="exportFolder(s)"
                    >
                      {{ t('settings.skills.exportFolder') }}
                    </DropdownMenuItem>
                    <template v-if="sec.id !== 'official'">
                      <DropdownMenuSeparator class="shiro-menu-sep" />
                      <DropdownMenuItem class="shiro-menu-item danger" @select="deleting = s">
                        {{
                          sec.id === 'installed'
                            ? t('settings.skills.uninstall')
                            : t('settings.skills.delete')
                        }}
                      </DropdownMenuItem>
                    </template>
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </DropdownMenuRoot>
            </div>
          </section>
        </section>

        <section v-if="skills.signedIn && skills.submissions.length" class="shiro-island">
          <h3 class="t-section-title">{{ t('settings.skills.submit.title') }}</h3>
          <section
            v-for="l in skills.submissions"
            :key="l.id"
            class="skill"
            data-testid="skill-submission"
          >
            <div class="what">
              <b>{{ l.title }}</b>
              <small>
                {{ t(`settings.skills.submit.status.${l.status}`) }} ·
                {{ t('settings.skills.submit.version', { n: l.version }) }}
                <template v-if="l.pendingVersion">
                  · {{ t('settings.skills.submit.pendingVersion', { n: l.pendingVersion }) }}
                </template>
              </small>
              <small v-if="l.note">{{ l.note }}</small>
            </div>
          </section>
        </section>
      </div>
    </template>
  </template>
  <SkillImport v-model:open="importOpen" />
  <LearnVoice v-model:open="learnOpen" @learned="learned" />

  <ConfirmDialog
    v-model:open="deleteOpen"
    :title="
      deleting?.gallery
        ? t('settings.skills.uninstallTitle', { name: deleting ? label.title(deleting) : '' })
        : t('settings.skills.deleteTitle', { name: deleting ? label.title(deleting) : '' })
    "
    :message="
      deleting?.gallery
        ? t('settings.skills.uninstallHint')
        : skills.signedIn
          ? t('settings.skills.deleteLibrary')
          : t('settings.skills.deleteDevice')
    "
    :action="deleting?.gallery ? t('settings.skills.uninstall') : t('settings.skills.delete')"
    danger
    @confirm="confirmDelete"
  />

  <DialogRoot v-model:open="submitOpen">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent v-if="submitting" class="shiro-dialog">
        <DialogTitle class="shiro-dialog-title">{{
          t('settings.skills.submit.confirmTitle', { name: label.title(submitting) })
        }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t('settings.skills.submit.confirmHint')
        }}</DialogDescription>
        <p v-if="submitProblems.length" class="err" role="alert">
          {{ t('settings.skills.submit.refused') }}
        </p>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
          <button type="button" class="shiro-button primary" @click="confirmSubmit">
            {{ t('settings.skills.submit.send') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: -8px;
}
.intro,
.none {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.none {
  font: var(--type-ui-body);
}
.skill {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 10px 0;
  color: var(--ink-muted);
}
/* A long list of like items. */
.what {
  flex: 1;
  min-width: 0;
}
.what b {
  display: block;
  font: var(--type-ui-body);
  color: var(--ink);
}
.what small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.kind {
  margin-left: 4px;
  font: var(--type-overline);
  color: var(--ink-faint);
}
.inspired {
  font-style: italic;
}
.fresh {
  margin-left: 6px;
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--ai-soft);
  font: var(--type-overline);
  color: var(--ai);
}
.what small.by {
  color: var(--ai);
}
.update {
  color: var(--ai);
}
.controls {
  display: flex;
  align-items: center;
  gap: 8px;
}
.more {
  display: inline-flex;
  padding: 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.more:hover {
  background: var(--hover);
}
.danger {
  color: var(--danger);
}
.ok {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--success);
}
.err {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.action:disabled {
  opacity: 0.5;
}
.action.primary {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
</style>
