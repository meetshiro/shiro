<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, watch, watchEffect } from 'vue'
import { loadMessages, setCountUnit, setSceneWord } from './i18n/messages'
import { useBookNames, useCountUnit } from './composables/useBookNames'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import CreditCard from './components/shell/CreditCard.vue'
import PlansSheet from './components/shell/PlansSheet.vue'
import RoleRefused from './components/shell/RoleRefused.vue'
import UnsavedStop from './components/shell/UnsavedStop.vue'
import UpdateCard from './components/shell/UpdateCard.vue'
import ConfirmEmailCard from './components/shell/ConfirmEmailCard.vue'
import CrashCard from './components/shell/CrashCard.vue'
import { crashReports } from './crash/reports'
import ConfirmEmailDialog from './components/settings/ConfirmEmailDialog.vue'
import RedeemDialog from './components/shell/RedeemDialog.vue'
import BlockDialog from './components/shell/BlockDialog.vue'
import WhatsNewPile from './components/shell/WhatsNewPile.vue'
import CommandPalette from './components/shell/CommandPalette.vue'
import PluginSurface from './components/shell/PluginSurface.vue'
import AiConsent from './components/shell/AiConsent.vue'
import ToolConsent from './components/shell/ToolConsent.vue'
import PanelHost from './components/plugins/PanelHost.vue'
import ActionRun from './components/actions/ActionRun.vue'
import ExtrasDialog from './components/extras/ExtrasDialog.vue'
import TemplateShareDialog from './components/templates/TemplateShareDialog.vue'
import ForYouNotices from './components/shell/ForYouNotices.vue'
import NoticeStack from './components/shell/NoticeStack.vue'
import RhythmNotices from './components/shell/RhythmNotices.vue'
import SetupNotices from './components/shell/SetupNotices.vue'
import PaymentMoments from './components/shell/PaymentMoments.vue'
import SecretAccessDialog from './components/shell/SecretAccessDialog.vue'
import DropMist from './components/shell/DropMist.vue'
import DragHint from './components/shell/DragHint.vue'
import FirstRun from './components/onboarding/FirstRun.vue'
import { useKeyboardInset } from './composables/useKeyboardInset'
import LensTour from './components/onboarding/LensTour.vue'
import TipLight from './components/onboarding/TipLight.vue'
import { useOnboardingStore } from './stores/onboarding'
import { useSettingUpStore } from './stores/settingUp'
import { useChecklistTracking } from './onboarding/checklist'
import { useTips } from './onboarding/tips'
import { requestSecretAccess } from './secrets/gate'
import { useNoticesStore } from './stores/notices'
import { useBackend } from './backend/types'
import { useShortcuts } from './composables/useShortcuts'
import { whenIdle } from './composables/whenIdle'
import { crossFade } from './composables/viewTransition'
import { keepFocusThatMovedOn } from './composables/focusReturn'
import { usePlatform } from './platform'
import { useAccountStore } from './stores/account'
import { useAiStore } from './stores/ai'
import { useAgentsStore } from './stores/agents'
import { useBackupsStore } from './stores/backups'
import { followSealedLocks } from './stores/sealedTraces'
import { watchKeys } from './composables/keysSeen'
import { useBlocksStore } from './stores/blocks'
import { useUiStore } from './stores/ui'
import { useFontsStore } from './stores/fonts'
import { flipTheme } from './theme'
import { chatVars } from './manuscript'
// Pop-ups read places in the zoomed interface's own pixels: imported here, where the zoom is set.
import './uiZoom'
import { useDocumentTitle } from './composables/useDocumentTitle'
import { useDeskFeed } from './desk/feed'
import { useCaptureLinks, useWidgetFeed } from './phone/feed'
import {
  useHandoff,
  useNativeKeys,
  useNativeLinks,
  usePush,
  useSpotlight,
  useGoalHaptic,
  useSprintActivity,
} from './native/feed'
import { useNativeHaptics } from './native/haptics'

// You is its own chunk, fetched once the app is idle so the first click on the avatar opens it at
// once rather than waiting on the download.
const loadUserView = () => import('./views/UserView.vue')
const UserView = defineAsyncComponent(loadUserView)
// The dialogs of end-to-end encrypted books (docs/sync/e2e.md): loaded with the first one asked
// for, or once Shiro Cloud offers encrypted books to the account.
const EncryptionDialogs = defineAsyncComponent(
  () => import('./components/encryption/EncryptionDialogs.vue'),
)
const ui = useUiStore()
watchKeys()
const blocks = useBlocksStore()
const { locale, t } = useI18n()
// A book whose scenes are sections (non-fiction, or the writer's choice in Settings › Book ›
// Names) says "section" wherever the interface would say "scene".
const bookNames = useBookNames()
watchEffect(() => setSceneWord(bookNames.value.scene))
const countUnit = useCountUnit()
watchEffect(() => setCountUnit(countUnit.value))
const platform = usePlatform()
const router = useRouter()
const route = useRoute()
/**
 * The sign-in page, a chat app's connect screen and the page that runs an app's passkey: nothing
 * of the app's own over them.
 */
const doorway = computed(
  () => route.name === 'sign-in' || route.name === 'connect' || route.name === 'passkey',
)
/**
 * The writing desk's windows in the desktop app (docs/desk), the capture window and the sprint
 * pill: a small window with one thing in it. Nothing of the app's shell is drawn there, and the
 * work an app window does in the background (backups, serving agents) is not done twice.
 */
const desk = route.name === 'capture' || route.name === 'pill'
const backend = useBackend()
// Lock now and signing out erase what the app kept of encrypted books outside their copies.
followSealedLocks(backend.cloud)
// The browser tab and the desktop window say where the writer is, ending "- Shiro".
useDocumentTitle()
/** You opens over Home or a book: its routes are children of theirs. */
const you = computed(() => route.name === 'settings' || route.name === 'lens-settings')
const agents = useAgentsStore()
const ai = useAiStore()
// The first run asks its questions once, before anything else (docs/onboarding).
const onboarding = useOnboardingStore()
const settingUp = useSettingUpStore()
// The on-screen keyboard, everywhere: sheets at the bottom (Shiro, the Inbox) stay above it.
useKeyboardInset()
if (!desk) useChecklistTracking()
const firstRunAccountId = computed(() => backend.cloud?.state.account?.id)
const finishingFirstRun = ref(false)
watch([doorway, firstRunAccountId], () => (finishingFirstRun.value = false))
// Wait for the session to resolve, and keep the wizard open while its closing scene plays.
const firstRun = computed(
  () =>
    !desk &&
    !doorway.value &&
    (!backend.cloud || backend.cloud.state.ready) &&
    (onboarding.needed || finishingFirstRun.value),
)
// Tips when Shiro opens, when a book opens, and the first time something becomes useful.
// None over With AI's sheet (its steps, the outline, the beats): the writer is in the middle of it.
// Home and Settings after its ✕ are not (the book stays open behind them).
if (!desk) useTips(() => firstRun.value || settingUp.sheetIn(route.params.projectId))
// Agents on this computer reach the open project through the local server, when it is on.
const account = useAccountStore()
// Backups of local projects run in the desktop shell; this keeps their status and the cloud copy.
const backups = useBackupsStore()
// Menus and dialogs close with an animation; focus that has moved on meanwhile is kept.
keepFocusThatMovedOn()
onMounted(() => {
  if (!desk) {
    void backups.start()
    void agents.serve(router)
  }
  // A saved session is checked once; guests never reach Shiro's servers.
  void account.restore()
  if (!desk) whenIdle(() => void loadUserView().catch(() => {}))
})
// An app window keeps the desk's tray and pill fed, and does what the tray asks (a sprint).
if (!desk) useDeskFeed(router)
// The phone: capture links (its home-screen widgets, Shortcuts), and the widgets' line.
useCaptureLinks(router)
useWidgetFeed()
// The iPhone and iPad app's own parts (native/): nothing anywhere else.
useNativeHaptics(backend.native)
useNativeLinks(router)
useHandoff(router)
useSpotlight()
useSprintActivity()
useGoalHaptic()
useNativeKeys(router)
usePush()

// A gift email's link (`?redeem=CODE`, on Plan and usage in older emails): the code dialog opens
// with the code typed in, over whatever page the link opened.
watch(
  () => route.query.redeem,
  (code) => {
    if (typeof code === 'string' && code) ui.redeem = { code }
  },
  { immediate: true },
)

// Signed in, with the session token in a keychain macOS has not opened: one notice, never the
// dialog on its own. Continue explains and opens it; the account is not signed out meanwhile.
const notices = useNoticesStore()
watch(
  () => !!backend.cloud?.state.locked && !!backend.cloud.state.account,
  (locked) => {
    if (!locked) return notices.dismissKey('secrets')
    notices.say({
      key: 'secrets',
      text: t('secrets.notice'),
      sticky: true,
      action: { label: t('secrets.continue'), run: () => void requestSecretAccess() },
    })
  },
  { immediate: true },
)

useShortcuts(
  () => ({
    // A desk window has no palette to open; its own keys are in its view.
    ...(desk ? {} : { palette: () => (ui.paletteOpen = !ui.paletteOpen) }),
    'theme-flip': () => flipTheme(ui),
    // Cmd+W closes a tab in a book (ProjectView); elsewhere it closes the window, as on a Mac.
    ...(route.params.projectId ? {} : { 'tab-close': () => void backend.closeWindow?.() }),
  }),
  platform.mac,
)

// The app starts in the saved language, already loaded; a change waits for the new one's strings.
watch(
  () => ui.locale,
  async (l) => {
    if (!l || l === locale.value) return
    await loadMessages(l)
    if (ui.locale === l) locale.value = l
  },
  { immediate: true },
)
// Paper to Ink, a tint, high contrast: the whole screen cross-fades into its new colours rather
// than flashing (composables/viewTransition.ts). The first paint takes them at once.
function paint() {
  const html = document.documentElement
  html.dataset.theme = ui.theme
  if (ui.contrast === 'high') html.dataset.contrast = ui.contrast
  else delete html.dataset.contrast
  if (ui.tint !== 'none') html.dataset.tint = ui.tint
  else delete html.dataset.tint
  if (ui.inkDepth === 'black') html.dataset.depth = 'black'
  else delete html.dataset.depth
}
paint()
// Changing the colours cross-fades, slowly enough to feel like the light changing.
watch(
  () => [ui.theme, ui.contrast, ui.tint, ui.inkDepth],
  () => crossFade(paint, 'theme'),
)
// The rail's side (Settings › Appearance): on the right inside Claude by default, so the window's
// outer edge holds it and the conversation's side stays clear.
watchEffect(() => {
  const html = document.documentElement
  if (ui.railRight) html.dataset.rail = 'right'
  else delete html.dataset.rail
})
// The interface size zooms the whole app (the manuscript divides it back out, manuscript.ts), and
// Reduce motion holds every animation still even when the computer does not ask for it.
watchEffect(() => {
  const html = document.documentElement
  if (ui.uiScale === 100) {
    html.style.removeProperty('zoom')
    html.style.removeProperty('--ui-zoom')
  } else {
    html.style.setProperty('zoom', String(ui.uiScale / 100))
    html.style.setProperty('--ui-zoom', String(ui.uiScale / 100))
  }
  if (ui.motion === 'reduce') html.dataset.motion = 'reduce'
  else delete html.dataset.motion
})
// Ask Shiro's text, wherever the chat shows (the panel, the corner's answers): see `chatVars`.
watchEffect(() => {
  const html = document.documentElement
  for (const [k, v] of Object.entries(chatVars(ui.editor))) html.style.setProperty(k, v)
})
void useFontsStore().start()
watchEffect(() => {
  document.documentElement.lang = locale.value
})
</script>

<template>
  <RouterView />
  <!-- A desk window is its view and nothing else. -->
  <template v-if="!desk">
    <UserView v-if="you" />
    <EncryptionDialogs />
    <CommandPalette />
    <CreditCard />
    <PlansSheet v-if="ui.plans" />
    <RoleRefused />
    <UnsavedStop />
    <UpdateCard />
    <!-- An account created with a password: its address is confirmed here, when it suits (after
         the first run and the tour, which it would sit on). -->
    <ConfirmEmailCard
      :blocked="firstRun || doorway || !!onboarding.touring || crashReports.waiting.length > 0"
    />
    <!-- Something broke and this device asks before a crash report goes (crash/reports.ts). -->
    <CrashCard />
    <!-- The same code in a dialog: from Profile, or when something waits for the address. It
         joins the page when it opens, so it stands over Settings, which may be open under it. -->
    <ConfirmEmailDialog v-if="account.confirmOpen" />
    <!-- Any code, a gift card's or a deck's: from the account menu or a gift email's link. -->
    <RedeemDialog v-if="ui.redeem" />
    <!-- Blocking someone, from wherever the writer met them. -->
    <BlockDialog v-if="blocks.asking" />
    <!-- What's new waits for the update card: a new version is said before what is in it. -->
    <WhatsNewPile v-if="!doorway" />
    <PluginSurface />
    <ToolConsent />
    <!-- A store's phone app asks before Shiro's AI sends anything (after the first run, which asks). -->
    <AiConsent v-if="ai.asksConsent && !firstRun && !doorway" />
    <PanelHost />
    <ActionRun />
    <ExtrasDialog />
    <TemplateShareDialog />
    <SecretAccessDialog />
    <DropMist />
    <DragHint />
    <!-- In a book the sheet holds its own stack (AppShell); Home has none of its own. -->
    <NoticeStack v-if="!route.params.projectId" />
    <!-- The writer's reminders and the notices about their rhythm, on Home and in a book alike. -->
    <RhythmNotices v-if="!doorway" />
    <!-- What is for the writer, as a system notice while Shiro is in the background (You › Notifications). -->
    <ForYouNotices v-if="!doorway" />
    <SetupNotices v-if="!doorway" />
    <!-- Paying: the waiting sheet, the thank you, a declined card's notice. -->
    <PaymentMoments v-if="!doorway" />
    <FirstRun
      v-if="firstRun"
      :key="firstRunAccountId"
      @finishing="finishingFirstRun = true"
      @close="finishingFirstRun = false"
    />
    <!-- A new book's setup stands over the book: the lens's tour waits until it closes. -->
    <LensTour :blocked="firstRun || you || settingUp.over" />
    <!-- The part a tip is about, lit while the pointer rests on its card. -->
    <TipLight />
  </template>
</template>
