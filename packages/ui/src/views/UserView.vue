<script setup lang="ts">
import { ACCENTS } from '@shiro/core'
import { useMediaQuery } from '@vueuse/core'
import { ChevronLeft, Search, Shapes, X } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, defineAsyncComponent, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import SectionList from '../components/base/SectionList.vue'
import AccountFace from '../components/base/AccountFace.vue'
import EmptyState from '../components/base/EmptyState.vue'
import LanguageMenu from '../components/base/LanguageMenu.vue'
import ProgressPage from '../components/settings/ProgressPage.vue'
import SettingsTitle from '../components/settings/SettingsTitle.vue'
import { SETTINGS_ICONS } from '../components/settings/settingsIcons'
import { useOfflineStore } from '../stores/offline'
import { useBackend } from '../backend/types'
import { useOpenExtras } from '../extras/open'
import { matches } from '../composables/useShortcuts'
import { whenIdle } from '../composables/whenIdle'
import type { Locale } from '../i18n/locale'
import { loadMessages } from '../i18n/messages'
import { useAccountStore } from '../stores/account'
import { useAiStore } from '../stores/ai'
import { useAiHistoryStore } from '../stores/aiHistory'
import { useAppStoreStore } from '../stores/appStore'
import { useEncryptionStore } from '../stores/encryption'
import { useShortcutsStore } from '../stores/shortcuts'
import { ONE_PANE } from '../composables/phoneNav'
import { usePlatform } from '../platform'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'

// You: the writer's progress, account and settings, in a window over the page it was opened from
// (Home or a book), so it never reads as part of a book. The avatar opens it on Progress, Cmd+, on
// the settings; Esc, the close button or a click on the dimmed page goes back. A book's own
// settings are in its Publish lens.
const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const openExtras = useOpenExtras()

// Each page is its own chunk, so opening You loads only the page shown. Progress, where the avatar
// opens it, comes with You; the others follow when the browser is idle, so moving between pages
// does not wait on them either.
const pages = {
  AiOverview: () => import('../components/settings/AiOverview.vue'),
  ProvidersPage: () => import('../components/settings/ProvidersPage.vue'),
  AiTasks: () => import('../components/settings/AiTasks.vue'),
  AiHistoryPage: () => import('../components/settings/AiHistoryPage.vue'),
  ConnectorsPage: () => import('../components/settings/ConnectorsPage.vue'),
  McpPage: () => import('../components/settings/McpPage.vue'),
  PluginsPage: () => import('../components/settings/PluginsPage.vue'),
  StartPage: () => import('../components/settings/StartPage.vue'),
  RhythmPage: () => import('../components/settings/RhythmPage.vue'),
  NotificationsPage: () => import('../components/settings/NotificationsPage.vue'),
  SkillsPage: () => import('../components/settings/SkillsPage.vue'),
  WebhooksPage: () => import('../components/settings/WebhooksPage.vue'),
  AccountPlan: () => import('../components/settings/AccountPlan.vue'),
  AccountUsage: () => import('../components/settings/AccountUsage.vue'),
  GiftsPage: () => import('../components/settings/GiftsPage.vue'),
  AccountProfile: () => import('../components/settings/AccountProfile.vue'),
  BackupsPage: () => import('../components/settings/BackupsPage.vue'),
  EncryptionPage: () => import('../components/settings/EncryptionPage.vue'),
  EditorPrefs: () => import('../components/settings/EditorPrefs.vue'),
  AppearancePage: () => import('../components/settings/AppearancePage.vue'),
  PrivacyPage: () => import('../components/settings/PrivacyPage.vue'),
  OfflinePage: () => import('../components/settings/OfflinePage.vue'),
  PenNamesPage: () => import('../components/settings/PenNamesPage.vue'),
  ReadersPage: () => import('../components/settings/ReadersPage.vue'),
  ShortcutsPage: () => import('../components/settings/ShortcutsPage.vue'),
  AboutPage: () => import('../components/settings/AboutPage.vue'),
}
const AiOverview = defineAsyncComponent(pages.AiOverview)
const ProvidersPage = defineAsyncComponent(pages.ProvidersPage)
const AiTasks = defineAsyncComponent(pages.AiTasks)
const AiHistoryPage = defineAsyncComponent(pages.AiHistoryPage)
const ConnectorsPage = defineAsyncComponent(pages.ConnectorsPage)
const McpPage = defineAsyncComponent(pages.McpPage)
const PluginsPage = defineAsyncComponent(pages.PluginsPage)
const StartPage = defineAsyncComponent(pages.StartPage)
const RhythmPage = defineAsyncComponent(pages.RhythmPage)
const NotificationsPage = defineAsyncComponent(pages.NotificationsPage)
const SkillsPage = defineAsyncComponent(pages.SkillsPage)
const WebhooksPage = defineAsyncComponent(pages.WebhooksPage)
const AccountPlan = defineAsyncComponent(pages.AccountPlan)
const AccountUsage = defineAsyncComponent(pages.AccountUsage)
const GiftsPage = defineAsyncComponent(pages.GiftsPage)
const AccountProfile = defineAsyncComponent(pages.AccountProfile)
const BackupsPage = defineAsyncComponent(pages.BackupsPage)
const EncryptionPage = defineAsyncComponent(pages.EncryptionPage)
const EditorPrefs = defineAsyncComponent(pages.EditorPrefs)
const AppearancePage = defineAsyncComponent(pages.AppearancePage)
const PrivacyPage = defineAsyncComponent(pages.PrivacyPage)
const OfflinePage = defineAsyncComponent(pages.OfflinePage)
const PenNamesPage = defineAsyncComponent(pages.PenNamesPage)
const ReadersPage = defineAsyncComponent(pages.ReadersPage)
const ShortcutsPage = defineAsyncComponent(pages.ShortcutsPage)
const AboutPage = defineAsyncComponent(pages.AboutPage)
onMounted(() => {
  if (!workspace.loaded) void workspace.refresh()
  whenIdle(() => Object.values(pages).forEach((load) => void load().catch(() => {})))
})

// Grouped by where a setting applies. Backups are of projects on this computer, so only the
// desktop app lists them.
const backend = useBackend()
// Hosted models and Local models are tabs of Providers (picks 1A 4E, 2026-11-16) and keep their
// addresses, so the list lights Providers for them. Actions live on Models; their old address
// opens them there.
const reached: Record<string, string> = { keys: 'providers', models: 'providers', actions: 'tasks' }
const device = [
  'appearance',
  'language',
  'editor',
  'shortcuts',
  'backups',
  'encryption',
  'offline',
  'privacy',
  'about',
]
const groups = {
  you: [
    'profile',
    'notifications',
    'progress',
    'rhythm',
    'penNames',
    'readers',
    'usage',
    'plan',
    'gifts',
    'start',
  ],
  ai: ['ai', 'providers', 'tasks', 'skills', 'history'],
  connections: ['connectors', 'agents', 'webhooks', 'plugins'],
  device,
} as const
// Backups where this device can make them; Encryption (docs/sync/e2e.md) once Shiro Cloud offers
// encrypted books to the account.
// Gifts once signed in, outside phone store builds, which sell nothing.
const encryption = useEncryptionStore()
const account = useAccountStore()
// Offline where the app opens without a connection (the Mac and iPhone apps), signed in.
const offline = useOfflineStore()
// With AI off everywhere, Shiro AI keeps only Overview, which holds the switch on and off, and
// Requests while there are past requests to see or delete (picks A + E, then Overview,
// 2026-11-25). The other pages return when AI is turned back on.
const ai = useAiStore()
const shop = useAppStoreStore()
const history = useAiHistoryStore()
const AI_PAGES = ['ai', 'providers', 'tasks', 'keys', 'models', 'skills', 'history']
const hasHistory = computed(() => history.calls.length > 0 || history.days.length > 0)
watch(
  () => ai.off,
  (off) => {
    if (off) void history.summarize()
  },
  { immediate: true },
)
const listed = (s: string) =>
  (!ai.off || !AI_PAGES.includes(s) || s === 'ai' || (s === 'history' && hasHistory.value)) &&
  (s !== 'backups' || !!backend.backups) &&
  (s !== 'encryption' || encryption.available) &&
  (s !== 'offline' || offline.opensOffline) &&
  (s !== 'gifts' || (!!account.account && !backend.store)) &&
  (s !== 'usage' || !!account.account)
// The search above the list keeps the pages whose name, or a setting on them (settings.find.keywords),
// has a word starting with each word typed, accents and case aside: "dark" finds Appearance, "clé"
// finds Hosted models. A row found by a setting names it under the page. A group's own name keeps
// all its pages. Hosted models and Local models, reached from AI, list beside it while searching.
const query = ref('')
// Atop the list, under the search, as in the system's own settings: the writer's face, name and
// address, opening Profile, which then leaves the list. Signed out, the same row asks to sign in.
// While searching it steps aside and Profile is found like any page.
const who = computed(() => {
  const a = account.account
  if (!a) return { name: t('settings.who.signIn'), line: t('settings.who.signInHint') }
  return { name: a.name || a.email.split('@')[0]!, line: a.email }
})
const field = ref<HTMLInputElement>()
const fold = (s: string) => s.normalize('NFD').replace(ACCENTS, '').toLowerCase()
const words = computed(() =>
  fold(query.value)
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean),
)
/** Whether every word typed starts a word of `text`. */
const finds = (text: string) => {
  const own = fold(text).split(/[^\p{L}\p{M}\p{N}]+/u)
  return words.value.every((w) => own.some((o) => o.startsWith(w)))
}
/**
 * No search in a store's app leads to buying what it does not sell: extra credits never, plans only
 * where they are sold.
 */
const keywordKey = (s: string) =>
  (s === 'usage' && backend.store) || (s === 'plan' && !shop.offersPlans) ? `${s}Store` : s
const keywordsOf = (s: string) =>
  t(`settings.find.keywords.${keywordKey(s)}`)
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean)
/** With AI off, Overview answers for the hidden AI pages too: a search for them finds the switch. */
const keywords = (s: string) =>
  ai.off && s === 'ai'
    ? [...new Set(['ai', 'providers', 'tasks', 'keys', 'models', 'skills'].flatMap(keywordsOf))]
    : keywordsOf(s)
const searched = {
  ...groups,
  ai: ['ai', 'providers', 'tasks', 'keys', 'models', 'skills', 'history'],
} as const
const sections = computed(() => {
  const searching = words.value.length > 0
  return (Object.keys(groups) as (keyof typeof groups)[])
    .map((g) => {
      const title = t(`settings.groups.${g}`)
      const whole = searching && finds(`${title} ${t(`settings.groupHints.${g}`)}`)
      const items = (searching ? searched : groups)[g]
        .filter((s) => listed(s) && (searching || s !== 'profile' || !account.available))
        .flatMap((s) => {
          const label = t(`settings.sections.${s}`)
          const row = { id: s, label, icon: SETTINGS_ICONS[s] }
          if (!searching || whole || finds(label)) return [row]
          const all = keywords(s)
          if (!finds(`${label} ${all.join(' ')}`)) return []
          // The setting that answers the search best: one that has every word, else the first word.
          const note =
            all.find((k) => finds(k)) ??
            all.find((k) =>
              fold(k)
                .split(/[^\p{L}\p{M}\p{N}]+/u)
                .some((o) => o.startsWith(words.value[0]!)),
            )
          return [{ ...row, note }]
        })
      return { title, hint: t(`settings.groupHints.${g}`), items }
    })
    .filter((g) => g.items.length > 0)
})
/** Enter opens the first page found; Down goes to it in the list. */
function fieldKey(e: KeyboardEvent) {
  const first = sections.value[0]?.items[0]
  if (e.key === 'Enter' && first && !e.isComposing) {
    e.preventDefault()
    select(first.id)
  } else if (e.key === 'ArrowDown') {
    const row = field.value?.closest('.sections')?.querySelector<HTMLElement>('.nav-row')
    if (row) {
      e.preventDefault()
      row.focus()
    }
  }
}
/** Esc empties the search first; the next Esc closes You. */
function escape(e: KeyboardEvent) {
  if (!query.value) return
  e.preventDefault()
  query.value = ''
  field.value?.focus()
}
// Find's keys (Cmd+F unless the writer changed them), or / outside a field, go to the search. A
// letter typed outside a field starts a search with it, as a list in Finder or System Settings
// does; Space still presses the focused row or switch.
const shortcuts = useShortcutsStore()
const platform = usePlatform()
function findKey(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing) return
  const target = e.target as HTMLElement | null
  const typing = !!target?.closest(
    'input, textarea, select, [contenteditable="true"], [role="menu"], [role="listbox"]',
  )
  const bare = !typing && !e.metaKey && !e.ctrlKey && !e.altKey
  const slash = bare && e.key === '/'
  const letter = bare && !slash && e.key.length === 1 && e.key.trim() !== ''
  if (!slash && !letter && !matches(e, shortcuts.keys('find'), platform.mac)) return
  e.preventDefault()
  if (letter) query.value = e.key
  if (phone.value && !listing.value) toList()
  void nextTick(() => {
    field.value?.focus()
    if (!letter) field.value?.select()
  })
}
const section = computed(() => String(route.params.section || 'appearance'))
watch(
  [section, () => ai.off],
  ([s]) => {
    // Pages that moved keep their old address: Actions into Models, Reminders into Notifications.
    const moved: Record<string, string> = { actions: 'tasks', reminders: 'notifications' }
    // With AI off, the AI pages that are not listed open Overview, where the switch is.
    if (ai.off && ['providers', 'keys', 'models', 'tasks', 'skills'].includes(s)) moved[s] = 'ai'
    if (moved[s])
      void router.replace({
        name: route.name ?? 'settings',
        params: { ...route.params, section: moved[s] },
        query: route.query,
      })
  },
  { immediate: true },
)
/** Profile is the sign-in page's snowy pond across the whole page, signed in or out; its own pane
 *  carries the title when there is one. */
const bleed = computed(() => section.value === 'profile' && account.available)
// On a phone, and a tablet held upright, the list and the page take turns: the list first, unless a link named a page.
const phone = useMediaQuery(ONE_PANE)
const listing = computed(() => phone.value && !route.params.section)
function toList() {
  const params = { ...route.params }
  delete params.section
  void router.replace({ name: route.name ?? 'settings', params, query: route.query })
}
/** The book behind, when You was opened from one (Privacy links to its AI use report). */
const project = computed(() => {
  const id = route.name === 'lens-settings' ? String(route.params.projectId) : null
  if (!id) return null
  return workspace.current?.id === id
    ? workspace.current
    : (workspace.projects.find((p) => p.id === id) ?? null)
})

function select(id: string) {
  router.replace({
    name: route.name ?? 'settings',
    params: { ...route.params, section: id },
    query: route.query,
  })
}
/** Back to the page behind: the book's lens as it was, or Home. */
function close() {
  if (route.name === 'lens-settings')
    void router.replace({
      name: 'lens',
      params: { projectId: route.params.projectId, lens: route.params.lens },
      query: route.query,
    })
  else void router.replace({ name: 'home' })
}
/** Only a click on the dimmed page closes You: menus and popovers opened from it stay put. */
function outside(e: CustomEvent<{ originalEvent: PointerEvent }>) {
  const target = e.detail.originalEvent.target
  if (!(target instanceof Element && target.closest('.you-overlay'))) e.preventDefault()
}

/** The language changes once its strings are here (the other language loads when the app idles). */
async function setLocale(l: Locale) {
  await loadMessages(l)
  ui.locale = l
  locale.value = l
}
</script>

<template>
  <DialogRoot :open="true" @update:open="(open) => open || close()">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay you-overlay" />
      <DialogContent
        class="you"
        :class="{ phone }"
        :aria-describedby="undefined"
        data-testid="you"
        @pointer-down-outside="outside"
        @focus-outside.prevent
        @escape-key-down="escape"
        @open-auto-focus="(e: Event) => phone && e.preventDefault()"
        @keydown="findKey"
      >
        <!-- No visible title or Esc hint: the list names each page, and only the close button
             shows. The title stays for screen readers. -->
        <header class="head">
          <DialogTitle class="sr-only">{{ t('settings.title') }}</DialogTitle>
          <DialogClose v-if="!phone" class="close" :aria-label="t('settings.close')">
            <X :size="20" :stroke-width="1.8" aria-hidden="true" />
          </DialogClose>
        </header>
        <div class="settings">
          <SectionList
            v-if="!phone || listing"
            :class="{ 'pane-edge-end': !phone }"
            :label="t('settings.title')"
            :groups="sections"
            :active="
              listing
                ? ''
                : ((words.length && section !== 'actions' ? undefined : reached[section]) ??
                  section)
            "
            @select="select"
          >
            <template #top>
              <!-- Phone (Settings B, picked 2026-12-29): ‹ back to where You was opened from, then
                   the page's name in the serif, as a book page names itself. -->
              <div v-if="phone" class="phone-head">
                <DialogClose
                  class="phone-close"
                  :aria-label="t('settings.close')"
                  data-testid="settings-phone-close"
                >
                  <ChevronLeft :size="24" :stroke-width="1.8" aria-hidden="true" />
                </DialogClose>
                <h2 class="phone-title">{{ t('settings.title') }}</h2>
              </div>
              <div class="find">
                <label class="find-field">
                  <Search :size="15" :stroke-width="1.8" aria-hidden="true" />
                  <input
                    ref="field"
                    v-model="query"
                    type="search"
                    :placeholder="t('settings.find.placeholder')"
                    :aria-label="t('settings.find.label')"
                    :title="shortcuts.titled(t('settings.find.label'), 'find')"
                    autocomplete="off"
                    spellcheck="false"
                    data-testid="settings-search"
                    @keydown="fieldKey"
                  />
                  <kbd v-if="!query" class="keys-hint" aria-hidden="true">{{
                    shortcuts.show('find', platform.mac)
                  }}</kbd>
                </label>
                <p
                  v-if="!sections.length"
                  class="find-none"
                  role="status"
                  data-testid="settings-search-none"
                >
                  {{ t('settings.find.none', { q: query.trim() }) }}
                </p>
              </div>
              <a
                v-if="account.available && !words.length"
                href="#"
                class="nav-row who"
                :class="{ on: section === 'profile' && !listing }"
                :aria-current="section === 'profile' && !listing ? 'page' : undefined"
                data-testid="settings-account"
                @click.prevent="select('profile')"
              >
                <span class="face" :class="{ out: !account.account }" aria-hidden="true">
                  <AccountFace :icon="20" />
                </span>
                <span class="who-text">
                  <span class="who-name">{{ who.name }}</span>
                  <span class="who-line">{{ who.line }}</span>
                </span>
              </a>
              <!-- A phone has no rail to hold Extras: its way in from Home is here. -->
              <button
                v-if="phone && !words.length"
                type="button"
                class="nav-row extras-row"
                data-testid="you-extras"
                @click="openExtras()"
              >
                <Shapes :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span>{{ t('extras.title') }}</span>
              </button>
            </template>
          </SectionList>
          <div v-if="!listing" class="page settings-page page-in" :class="{ bleed }">
            <button
              v-if="phone"
              type="button"
              class="nav-back phone-back"
              :aria-label="t('shell.backToList')"
              @click="toList"
            >
              <ChevronLeft :size="24" :stroke-width="1.8" aria-hidden="true" />
            </button>
            <!-- Progress has its own heading, with the period beside it; Profile's sits on its glass;
                 an open skill's page leads with its own crumb back to Skills. -->
            <SettingsTitle
              v-if="
                section !== 'progress' && !bleed && !(section === 'skills' && route.query.skill)
              "
              :section="section === 'keys' || section === 'models' ? 'providers' : section"
            />

            <AppearancePage v-if="section === 'appearance'" />

            <template v-else-if="section === 'language'">
              <div class="row">
                <div>
                  <b>{{ t('settings.language.interface') }}</b>
                  <small>{{ t('settings.language.interfaceHint') }}</small>
                </div>
                <LanguageMenu
                  :model-value="locale as Locale"
                  :label="t('settings.language.interface')"
                  @update:model-value="setLocale"
                />
              </div>
            </template>

            <ProgressPage v-else-if="section === 'progress'" />
            <StartPage v-else-if="section === 'start'" />
            <RhythmPage v-else-if="section === 'rhythm'" />
            <NotificationsPage v-else-if="section === 'notifications'" />
            <EditorPrefs v-else-if="section === 'editor'" />
            <BackupsPage v-else-if="section === 'backups' && backend.backups" />
            <EncryptionPage v-else-if="section === 'encryption'" />
            <ShortcutsPage v-else-if="section === 'shortcuts'" />
            <PrivacyPage v-else-if="section === 'privacy'" :project="project" />
            <OfflinePage v-else-if="section === 'offline'" />
            <AboutPage v-else-if="section === 'about'" />
            <ProvidersPage
              v-else-if="section === 'providers' || section === 'keys' || section === 'models'"
              :section="section"
            />
            <AiOverview v-else-if="section === 'ai'" />
            <AiTasks v-else-if="section === 'tasks'" />
            <AiHistoryPage v-else-if="section === 'history'" />
            <SkillsPage v-else-if="section === 'skills'" />
            <ConnectorsPage v-else-if="section === 'connectors'" />
            <McpPage v-else-if="section === 'agents'" />
            <PluginsPage v-else-if="section === 'plugins'" />
            <AccountProfile v-else-if="section === 'profile'" />
            <PenNamesPage v-else-if="section === 'penNames'" />
            <ReadersPage v-else-if="section === 'readers'" />
            <AccountUsage v-else-if="section === 'usage'" />
            <AccountPlan v-else-if="section === 'plan'" />
            <GiftsPage v-else-if="section === 'gifts' && account.account && !backend.store" />
            <WebhooksPage v-else-if="section === 'webhooks'" />
            <EmptyState v-else :text="t('settings.soon')" />
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
/* The search: atop the list, staying in view while the list scrolls. */
.find {
  position: sticky;
  z-index: 1;
  top: -24px;
  margin: -24px 0 18px;
  padding: 24px 0 0;
  background: var(--sheet);
}
.find-field {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: 34px;
  padding: 0 10px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink-faint);
}
.find-field:focus-within {
  box-shadow: 0 0 0 2px var(--focus);
}
.find-field input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  outline: none;
}
.find-field input::placeholder {
  color: var(--ink-faint);
}
.find-field input::-webkit-search-cancel-button {
  display: none;
}
.find-none {
  margin: 14px 10px 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* The account, under the search: a larger row than the pages', its face then name and address. */
.who {
  --nav-h: 56px;
  gap: 12px;
  margin: 0 0 14px;
  padding: 8px 10px;
  color: var(--ink);
}
.who .face {
  overflow: hidden;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-body-strong);
  line-height: 1;
}
/* Signed out: a quiet silhouette, as the system shows before an account is added. */
.who .face.out {
  background: var(--sheet-sunken);
  color: var(--ink-faint);
}
.who-text {
  display: grid;
  flex: 1;
  min-width: 0;
}
.who-name,
.who-line {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.who-name {
  font: var(--type-ui-body-strong);
}
.who-line {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
/* Under the account, apart from the groups: it opens a window of its own. */
.extras-row {
  margin: 0 0 14px;
}
/* A window over the page behind, wide enough for the list and a page side by side. */
.you {
  position: fixed;
  z-index: 41;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: min(1120px, calc(100 * var(--vw) - 96px));
  height: min(800px, calc(100 * var(--vh) - 64px));
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-sheet);
  background: var(--sheet);
  color: var(--ink);
  font-family: var(--font-sans);
  box-shadow: var(--shadow-float);
  overflow: hidden;
}
/* No header row: the close button floats in the corner and the list and page start at the top. */
.head {
  position: absolute;
  z-index: 1;
  top: var(--space-3);
  right: var(--space-3);
}
.close {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
}
.close:hover {
  background: var(--hover);
}
.settings {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 28px;
}
/* The list and the page scroll apart, so the list stays put. The inset is the list's own padding,
   not the window's, so a row's focus ring has room inside the scroll edge instead of being cut. */
.settings > .sections {
  flex-basis: calc(var(--nav-width) + var(--nav-inset));
  padding: 24px 12px 24px var(--nav-inset);
  overflow-y: auto;
}
.page {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 20px;
  /* Clear of the close button in the corner. The 8px on the left (taken back by the margin) keeps
     rows whose hover fill bleeds past the text, like Actions', from being cut by the scroll edge. */
  margin-left: -8px;
  padding: 28px 64px 40px 8px;
  overflow-y: auto;
}
.page > * {
  max-width: 760px;
}
/* The signed-out Profile: its pond runs to the window's edges, under the close button. */
.page.bleed {
  margin-left: -28px;
  padding: 0;
}
.page.bleed > * {
  max-width: none;
}
h2 {
  margin: 0;
}
/* Phone, and a tablet held upright: the window fills the screen and the list sits above the page. */
.you.phone {
  width: calc(100 * var(--vw));
  height: calc(100 * var(--dvh));
  border-radius: 0;
}
.you.phone .head {
  top: calc(env(safe-area-inset-top, 0px) + var(--space-2));
  right: var(--space-2);
}
.you.phone .settings {
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-4);
  /* On a tablet, a phone's width of page in the middle of the paper, not rows a hand apart. */
  padding-inline: max(var(--space-4), calc((100% - 640px) / 2));
  overflow-y: auto;
}
.you.phone .settings > .sections {
  flex: none;
}
/* Clear of the close button in the corner. */
.you.phone .find {
  top: calc(-1 * var(--space-4));
  margin: calc(-1 * var(--space-4)) 44px var(--space-3) 0;
  padding: var(--space-4) 0 0;
}
.you.phone .find-field {
  height: 40px;
}
.you.phone .settings > .sections,
.you.phone .page {
  padding: 0;
  overflow: visible;
}
.you.phone .page,
.you.phone .page.bleed {
  margin-left: 0;
}
/* Phone (Settings B, picked 2026-12-29): on the paper, named in the serif; the account as a card;
   groups named in sentence case with no line under them; each page a tall row on a hairline with a
   chevron, and a page slides in from the right as on a phone. */
.you.phone {
  background: var(--paper);
}
.you.phone .settings {
  padding-top: calc(env(safe-area-inset-top, 0px) + var(--space-2));
}
.phone-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  margin-bottom: var(--space-3);
}
.phone-close,
.phone-back {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin-left: -12px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
}
.phone-title {
  margin: 0;
  font: 500 34px/1.05 var(--font-serif);
  color: var(--ink);
}
.you.phone .find {
  position: static;
  margin: 0 0 var(--space-4);
  padding: 0;
}
.you.phone .sections .who.nav-row {
  --nav-h: 64px;
  margin: 0 0 var(--space-2);
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--paper-raised);
}
.you.phone .sections .who-name {
  font: 500 19px/1.2 var(--font-serif);
}
.you.phone .sections :deep(.nav-group) {
  padding: 22px 0 4px;
}
.you.phone .sections :deep(.nav-group .t-section-title) {
  text-transform: none;
  letter-spacing: 0;
  font: var(--type-ui-meta);
  font-weight: 600;
  color: var(--ink-faint);
}
.you.phone .sections :deep(.nav-group-hint) {
  display: none;
}
.you.phone .sections :deep(.nav-row) {
  --nav-h: 50px;
  gap: 14px;
  padding-inline: 2px;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
  color: var(--ink);
  font: var(--type-ui-body);
  font-size: 16px;
}
.you.phone .sections :deep(.nav-row:not(.who):not(.external))::after {
  /* Drawn, not written: a written › would be read out as part of the row's name. */
  content: '';
  flex: none;
  width: 8px;
  height: 14px;
  margin-left: auto;
  background: var(--ink-faint);
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 14'%3E%3Cpath d='m1 1 6 6-6 6' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")
    center / contain no-repeat;
}
.you.phone .sections :deep(.nav-row:active) {
  background: var(--hover);
}
.you.phone .sections :deep(.nav-row .icon) {
  color: var(--ink-muted);
}
.you.phone .page {
  animation: settings-push var(--dur-page, 0.28s) var(--ease-out, ease-out);
}
@keyframes settings-push {
  from {
    transform: translateX(14%);
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .you.phone .page {
    animation: none;
  }
}
</style>
