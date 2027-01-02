<script setup lang="ts">
import {
  ArrowUpRight,
  ChartColumn,
  ChevronRight,
  Command,
  CreditCard,
  Languages,
  LifeBuoy,
  Lock,
  LogOut,
  Mail,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  type LucideIcon,
} from 'lucide-vue-next'
import { FREE_ALLOWANCE, hasHostedAi } from '@shiro/core'
import { useMediaQuery } from '@vueuse/core'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { ONE_PANE } from '../../composables/phoneNav'
import { useNotebookName } from '../../composables/useNotebookName'
import { editorFontCss, editorFontLabel } from '../../fonts/editor'
import { chatFont, manuscriptFont } from '../../manuscript'
import { CONTACT } from '../../legal'
import { helpUrl } from '../../onboarding/help'
import { usePlatform } from '../../platform'
import { useAccountStore } from '../../stores/account'
import { useAiStore } from '../../stores/ai'
import { useEncryptionStore } from '../../stores/encryption'
import { useFontsStore } from '../../stores/fonts'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useUiStore, type TextPlace } from '../../stores/ui'
import { useWhatsNewStore } from '../../stores/whatsNew'
import TextLook from '../settings/TextLook.vue'
import ThemeSwitch from '../settings/ThemeSwitch.vue'
import AccountButton from './AccountButton.vue'
import AccountFace from '../base/AccountFace.vue'

// The avatar's menu, a card beside the foot of the rail with a pointer at the avatar (the Inbox's
// look, rail-pop in base.css): who is signed in (to Profile), the theme, a tile for the text of
// Write and of the chat, each saying "Aa" in its own font (and opening its card beside the menu),
// then three groups, each with one job: the ways into You a writer takes most, with Redeem a code
// (a gift card's or a deck's) signed in, ending with All settings; news and help from Shiro (What's new, the help on meetshiro.com, a note to us); and
// signing out, alone at the foot. On a plan with hosted AI, a small card under the name says what
// this month's AI credits are at (used, left, the extra credits, the renewal) and opens Plan. An
// account on the free allowance gets the same card, named as free credits, with no extra credits:
// those are spent on a plan only. On the phone it drops from the top row, and a text card takes
// the menu's place, with a way back. The Aa cards of Write's and the chat's headers live here now.
// While the open book's sync needs attention, a line under the name says so in words: the avatar's
// dot steps aside while the menu is open, so the menu is where it is explained.
const props = withDefaults(
  defineProps<{
    initials: string
    active: boolean
    /** Null while the open book's state is not known here (account.syncOf). */
    sync: 'local' | 'synced' | 'waiting' | 'offline' | 'connecting' | 'full' | 'gone' | null
    waiting?: number
    /** The phone's top row: the menu drops down from the corner. */
    phone?: boolean
  }>(),
  { waiting: 0, phone: false },
)
const { t, n, d, locale } = useI18n()
const backend = useBackend()
const ui = useUiStore()
const router = useRouter()
const route = useRoute()
const account = useAccountStore()
const fonts = useFontsStore()
const notebook = useNotebookName()
const platform = usePlatform()
const shortcuts = useShortcutsStore()
const news = useWhatsNewStore()
const ai = useAiStore()
const encryption = useEncryptionStore()

/** What the avatar's dot means, in words, while sync needs attention; empty otherwise. */
const syncNote = computed(() => {
  const s = props.sync
  if (!s || s === 'synced' || s === 'local') return ''
  const state = t(`shell.sync.${s}`, { n: props.waiting })
  return encryption.inSealedBook ? t('shell.sync.sealed', { state }) : state
})

// This month's AI credits, on plans with hosted AI and on the free allowance, as the last billing
// read knows them.
const hosted = computed(() => hasHostedAi(account.account?.plan))
const bill = computed(() =>
  (hosted.value || ai.freeAi) && ai.billing?.allowance ? ai.billing : null,
)
const credits = computed(() => {
  const b = bill.value
  if (!b) return null
  const left = Math.max(0, b.allowance - b.used)
  // Extra credits count on a plan with hosted AI only: without one they are not spent.
  const extra = hosted.value ? ai.extraCredits : 0
  // The bar holds the month and the extra credits end to end: used from the start, the extra
  // credits at the far end, what is left of the month between.
  const whole = b.allowance + extra
  const usedShare = Math.min(1, b.used / b.allowance)
  return {
    free: !hosted.value,
    used: n(Math.min(b.used, b.allowance)),
    left,
    leftText: n(left),
    extra,
    extraText: n(extra),
    renews: b.renewsAt ? d(new Date(b.renewsAt), { month: 'short', day: 'numeric' }) : '',
    usedWidth: `${((Math.min(b.used, b.allowance) / whole) * 100).toFixed(2)}%`,
    extraWidth: `${((extra / whole) * 100).toFixed(2)}%`,
    near: usedShare >= 0.8,
    out: left === 0,
  }
})

const PLACES: TextPlace[] = ['page', 'chat']
const LINKS: { section: string; icon: LucideIcon }[] = [
  { section: 'progress', icon: ChartColumn },
  { section: 'plan', icon: CreditCard },
  { section: 'tasks', icon: SlidersHorizontal },
  { section: 'language', icon: Languages },
  { section: 'shortcuts', icon: Command },
]

const name = computed(() => account.account?.name || account.account?.email.split('@')[0] || '')
/** All settings' keys, one cap each: "⌘ ," on the Mac, "Ctrl ," elsewhere. */
const settingsKeys = computed(() =>
  shortcuts.keys('settings') ? shortcuts.show('settings', platform.mac).split(' ') : [],
)

/** What each place's text is now, under its name: the font and the size. */
function summary(place: TextPlace) {
  const e = ui.editor
  const font =
    place === 'chat'
      ? e.chatFont
        ? editorFontLabel(e.chatFont, fonts.nameOf)
        : t('display.sameAsWrite')
      : editorFontLabel(e.font, fonts.nameOf)
  return `${font} · ${place === 'chat' ? e.chatSize : e.size}`
}

/** The face a place's "Aa" is set in: its text's own font. */
function face(place: TextPlace) {
  return editorFontCss(place === 'chat' ? chatFont(ui.editor) : manuscriptFont(ui.editor))
}

/** Opens an address outside the app: the browser, or the mail app for a mailto. */
function openOutside(url: string) {
  ui.accountMenuOpen = false
  if (backend.openExternal) backend.openExternal(url)
  // A mailto opened in a new tab leaves that tab blank behind the mail app.
  else if (url.startsWith('mailto:')) window.location.href = url
  else window.open(url, '_blank', 'noopener')
}

function openHelp() {
  openOutside(helpUrl(locale.value))
}

/** A note to us, with what the Support page asks a useful one to say already under it. */
function contact() {
  const ua = navigator.userAgent
  const os =
    platform.kind === 'web'
      ? t('accountMenu.web')
      : /Mac/.test(ua)
        ? 'Mac'
        : /Windows/.test(ua)
          ? 'Windows'
          : 'Linux'
  const version = backend.updates?.version
  const body = `\n\n—\nShiro${version ? ` ${version}` : ''} · ${os}`
  openOutside(
    `mailto:${CONTACT}?subject=${encodeURIComponent('Shiro')}&body=${encodeURIComponent(body)}`,
  )
}

/** Signs out at once. Changes not sent yet stay on this device and go up at the next sign-in
 * here; only ones no device copy holds (rare) stop it, and Profile then says so. */
async function signOut() {
  await account.signOut()
  if (account.error === 'waiting') go('profile')
  else ui.accountMenuOpen = false
}

function toggleText(place: TextPlace) {
  ui.textCard = ui.textCard === place ? null : place
}

/** Where Settings shows its list and its pages in turn, All settings opens the list. */
const onePane = useMediaQuery(ONE_PANE)
function go(section?: string) {
  ui.accountMenuOpen = false
  void router.push({
    name: 'settings',
    params: section ? { section } : onePane.value ? {} : { section: 'appearance' },
  })
}

/** The free credits wait for the address (pick 3A): the card shows them locked, and opens the code. */
const locked = computed(() => !credits.value && account.unconfirmed && !ai.paidAi)
function confirmEmail() {
  ui.accountMenuOpen = false
  account.confirmOpen = true
}

/** The code dialog, for a gift card's code or a deck's. */
function redeem() {
  ui.accountMenuOpen = false
  ui.redeem = { code: '' }
}

/** Deals What's new in the corner again, with New on what was not shown yet. */
function whatsNew() {
  ui.accountMenuOpen = false
  news.open()
}

// A closed menu forgets its side card; an opened one reads the credits again. A page left
// closes the menu.
watch(
  () => ui.accountMenuOpen,
  (open) => {
    if (!open) ui.textCard = null
    else if (hosted.value || ai.freeAi) void ai.loadBilling()
  },
)
watch(
  () => route.fullPath,
  () => (ui.accountMenuOpen = false),
)
</script>

<template>
  <PopoverRoot v-model:open="ui.accountMenuOpen">
    <PopoverAnchor as-child>
      <button
        v-if="phone"
        type="button"
        class="phone-account"
        :aria-label="t('shell.account')"
        aria-haspopup="dialog"
        :aria-expanded="ui.accountMenuOpen"
        data-testid="account-button"
        @click="ui.accountMenuOpen = !ui.accountMenuOpen"
      >
        <AccountFace :icon="20" />
      </button>
      <AccountButton
        v-else
        :initials="initials"
        :active="active || ui.accountMenuOpen"
        :sync="sync"
        :waiting="waiting"
        :expanded="ui.accountMenuOpen"
        @click="ui.accountMenuOpen = !ui.accountMenuOpen"
      />
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent
        class="account-menu"
        :class="phone ? 'phone' : ['rail-pop', { wide: ui.textCard }]"
        :side="phone ? 'bottom' : ui.railRight ? 'left' : 'right'"
        align="end"
        :side-offset="phone ? 6 : 4"
        :collision-padding="12"
        :aria-label="t('accountMenu.label')"
        data-testid="account-menu"
      >
        <div v-show="!(phone && ui.textCard)" class="main">
          <div class="menu">
            <button type="button" class="who" data-testid="account-profile" @click="go('profile')">
              <span class="face" aria-hidden="true">
                <AccountFace />
              </span>
              <span class="who-text">
                <span class="name">{{ name || t('accountMenu.guest') }}</span>
                <span class="mail">{{ account.account?.email || t('accountMenu.signIn') }}</span>
              </span>
              <ChevronRight class="more" :size="14" :stroke-width="1.8" aria-hidden="true" />
            </button>

            <p v-if="syncNote" class="sync-note" :class="sync" data-testid="account-sync">
              <span class="sync-dot" aria-hidden="true" />
              <span>{{ syncNote }}</span>
            </p>

            <button
              v-if="credits"
              type="button"
              class="credits"
              :class="{ near: credits.near }"
              :aria-label="
                credits.free
                  ? t('accountMenu.credits.freeLabel', { left: credits.leftText })
                  : credits.extra
                    ? t('accountMenu.credits.label', {
                        left: credits.leftText,
                        extra: credits.extraText,
                      })
                    : t('accountMenu.credits.labelMonth', { left: credits.leftText })
              "
              data-testid="account-credits"
              @click="go('usage')"
            >
              <span class="credits-top">
                <b>{{ t(`accountMenu.credits.${credits.free ? 'freeTitle' : 'title'}`) }}</b>
                <span v-if="!credits.out" class="credits-num">
                  {{
                    t('accountMenu.credits.usedLeft', {
                      used: credits.used,
                      left: credits.leftText,
                    })
                  }}
                </span>
                <span v-else class="credits-num">{{
                  credits.extra
                    ? t('accountMenu.credits.onExtra', { n: credits.extraText })
                    : t('accountMenu.credits.out')
                }}</span>
              </span>
              <span class="credits-bar" aria-hidden="true">
                <i class="used" :style="{ width: credits.usedWidth }" />
                <i v-if="credits.extra" class="extra" :style="{ width: credits.extraWidth }" />
              </span>
              <span class="credits-foot">
                <span>{{
                  credits.extra ? t('accountMenu.credits.extra', { n: credits.extraText }) : ''
                }}</span>
                <span v-if="credits.renews">{{
                  t('accountMenu.credits.renews', { date: credits.renews })
                }}</span>
              </span>
              <span v-if="credits.free" class="credits-note">{{
                t('accountMenu.credits.freeNote')
              }}</span>
            </button>

            <button
              v-else-if="locked"
              type="button"
              class="credits locked"
              data-testid="account-credits-locked"
              @click="confirmEmail"
            >
              <span class="credits-top">
                <b>{{ t('accountMenu.credits.freeTitle') }}</b>
                <span class="credits-num">
                  <Lock :size="11" :stroke-width="2" aria-hidden="true" />
                  {{ t('credit.confirm.locked', { n: n(FREE_ALLOWANCE) }) }}
                </span>
              </span>
              <span class="credits-bar" aria-hidden="true" />
              <span class="credits-note">{{ t('credit.confirm.lockedHint') }}</span>
            </button>

            <div class="part">
              <span class="lab">{{ t('settings.appearance.theme') }}</span>
              <ThemeSwitch compact />
            </div>

            <div class="part">
              <span class="lab">{{ t('accountMenu.text') }}</span>
              <div class="tiles">
                <button
                  v-for="p in PLACES"
                  :key="p"
                  type="button"
                  class="tile"
                  :class="{ on: ui.textCard === p }"
                  :aria-label="`${t(`display.places.${p}`, { notebook })}, ${summary(p)}`"
                  :aria-expanded="ui.textCard === p"
                  :data-testid="`account-text-${p}`"
                  @click="toggleText(p)"
                >
                  <span class="aa" :style="{ fontFamily: face(p) }" aria-hidden="true">Aa</span>
                  <ChevronRight class="more" :size="14" :stroke-width="1.8" aria-hidden="true" />
                  <span class="tile-name">{{ t(`accountMenu.places.${p}`, { notebook }) }}</span>
                  <span class="sum">{{ summary(p) }}</span>
                </button>
              </div>
            </div>

            <div v-if="$slots.default" class="rows links">
              <slot />
            </div>

            <div class="rows links">
              <button
                v-for="l in LINKS"
                :key="l.section"
                type="button"
                class="row"
                :data-testid="`account-link-${l.section}`"
                @click="go(l.section)"
              >
                <component :is="l.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span class="label">{{ t(`settings.sections.${l.section}`) }}</span>
              </button>
              <button
                v-if="account.account && !backend.store"
                type="button"
                class="row"
                data-testid="account-redeem"
                @click="redeem"
              >
                <Ticket :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span class="label">{{ t('redeemCode.menu') }}</span>
              </button>
              <button type="button" class="row" data-testid="account-all" @click="go()">
                <Settings :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span class="label">{{ t('accountMenu.all') }}</span>
                <span v-if="settingsKeys.length && !phone" class="keys" aria-hidden="true">
                  <kbd v-for="k in settingsKeys" :key="k">{{ k }}</kbd>
                </span>
              </button>
            </div>

            <div class="rows links">
              <button type="button" class="row" data-testid="account-whats-new" @click="whatsNew">
                <Sparkles :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span class="label">{{ t('accountMenu.whatsNew') }}</span>
                <span v-if="news.fresh.length" class="dot" aria-hidden="true" />
              </button>
              <button type="button" class="row" data-testid="account-help" @click="openHelp">
                <LifeBuoy :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span class="label">{{ t('help.open') }}</span>
                <ArrowUpRight class="out" :size="14" :stroke-width="1.8" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="row"
                :title="CONTACT"
                data-testid="account-contact"
                @click="contact"
              >
                <Mail :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span class="label">{{ t('accountMenu.contact') }}</span>
                <ArrowUpRight class="out" :size="14" :stroke-width="1.8" aria-hidden="true" />
              </button>
            </div>

            <div v-if="account.account" class="rows links">
              <button type="button" class="row" data-testid="account-sign-out" @click="signOut">
                <LogOut :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span class="label">{{ t('settings.account.signOut') }}</span>
              </button>
            </div>
          </div>
        </div>

        <div v-if="ui.textCard" class="text-side" :class="phone ? 'drill' : 'pane-edge-start'">
          <TextLook :place="ui.textCard" :back="phone" @back="ui.textCard = null" />
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.phone-account {
  overflow: hidden;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: var(--touch-target);
  height: var(--touch-target);
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 1;
}
@media (max-width: 379px) {
  .phone-account {
    min-width: 36px;
    width: auto;
  }
}
</style>

<style>
/* Beside the rail it is a rail-pop (base.css): the Inbox's card, its pointer on the avatar's
   face, half the 52px avatar button up from the card's foot. */
.account-menu {
  position: relative;
  z-index: 50;
  width: 272px;
  color: var(--ink);
}
.account-menu.rail-pop {
  --rail-pop-arrow: 26px;
}
.account-menu.phone {
  border-radius: var(--radius-md);
  background: var(--lift);
  box-shadow: var(--shadow-float);
}
.account-menu .menu {
  display: grid;
  gap: 12px;
  padding: 8px 8px 6px;
}
.account-menu .who {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  text-align: start;
  cursor: pointer;
}
.account-menu .who:hover {
  background: var(--hover);
}
.account-menu .face {
  overflow: hidden;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 1;
}
.account-menu .who-text {
  display: grid;
  flex: 1;
  min-width: 0;
}
.account-menu .who .more {
  flex: none;
  color: var(--ink-faint);
}
.account-menu .name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body-strong);
}
.account-menu .mail,
.account-menu .sum {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.account-menu .part {
  display: grid;
  gap: 6px;
  padding: 0 6px;
}
.account-menu .lab {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.account-menu .rows {
  display: grid;
  gap: 1px;
}
.account-menu .rows.links {
  padding-top: 6px;
  box-shadow: inset 0 1px 0 var(--line);
}
.account-menu .row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 32px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: start;
  cursor: pointer;
}
.account-menu .row .dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ink);
}
.account-menu .row > svg {
  flex: none;
  color: var(--ink-muted);
}
.account-menu .row .label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* Each place's text as a tile: "Aa" in its own font, then its name and what it is now. The tiles
   sit on a wash of ink over the card, which holds in Paper and in Ink. */
.account-menu {
  --account-wash: color-mix(in srgb, var(--ink) 4%, var(--lift));
  --account-wash-hover: color-mix(in srgb, var(--ink) 8%, var(--lift));
}
.account-menu .sync-note {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: -6px 0 0;
  padding: 7px 10px;
  border-radius: var(--radius-md);
  background: var(--account-wash);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
/* The avatar's dot, in its colours (AccountButton). */
.account-menu .sync-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--warning);
  transform: translateY(-1px);
}
.account-menu .sync-note.full .sync-dot,
.account-menu .sync-note.gone .sync-dot {
  background: var(--danger);
}
.account-menu .sync-note.offline .sync-dot {
  background: var(--ink-faint);
}
.account-menu .credits {
  display: grid;
  gap: 6px;
  margin-top: -6px;
  padding: 9px 10px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--account-wash);
  color: var(--ink);
  font: var(--type-ui-meta);
  text-align: start;
  cursor: pointer;
}
.account-menu .credits:hover {
  background: var(--account-wash-hover);
  box-shadow: inset 0 0 0 1px var(--edge);
}
.account-menu .credits-top,
.account-menu .credits-foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 8px;
  min-width: 0;
}
/* In French the numbers outgrow the line: they go under the title rather than lose their end. */
.account-menu .credits-top {
  flex-wrap: wrap;
}
.account-menu .credits-top b {
  flex: none;
  font-weight: 500;
}
.account-menu .credits-num {
  white-space: nowrap;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.account-menu .credits-foot {
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.account-menu .credits-note {
  color: var(--ink-faint);
}
.account-menu .credits-bar {
  display: flex;
  justify-content: space-between;
  height: 5px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--lift);
  box-shadow: inset 0 0 0 1px var(--edge);
}
.account-menu .credits-bar i {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--ai);
}
.account-menu .credits-bar i.extra {
  background: color-mix(in srgb, var(--ai) 45%, transparent);
}
/* Locked until the address is confirmed: an empty dashed bar, the lock beside the amount. */
.account-menu .credits.locked .credits-num {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.account-menu .credits.locked .credits-bar {
  background: none;
  box-shadow: none;
  border: 1px dashed color-mix(in srgb, var(--ink) 28%, transparent);
}
.account-menu .credits.locked .credits-note {
  color: var(--ai);
  font-weight: 500;
}
.account-menu .credits.near .credits-num {
  color: var(--warning);
}
.account-menu .credits.near .credits-bar i.used {
  background: var(--warning);
}
.account-menu .tiles {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.account-menu .tile {
  position: relative;
  display: grid;
  justify-items: start;
  gap: 2px;
  min-width: 0;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--account-wash);
  color: var(--ink);
  text-align: start;
  cursor: pointer;
}
.account-menu .tile:hover {
  background: var(--account-wash-hover);
  box-shadow: inset 0 0 0 1px var(--edge);
}
.account-menu .tile.on {
  background: var(--ai-soft);
  box-shadow: inset 0 0 0 1px var(--ai);
}
.account-menu .tile .aa {
  margin-bottom: 4px;
  font-size: 28px;
  font-size-adjust: none;
  line-height: 34px;
}
.account-menu .tile .more {
  position: absolute;
  top: 10px;
  right: 8px;
  color: var(--ink-faint);
}
.account-menu .tile-name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-meta);
  font-weight: 500;
}
.account-menu .tile .sum {
  max-width: 100%;
}
/* Help and Contact leave the app (the browser, the mail app): a small arrow says so. */
.account-menu .row > svg.out {
  color: var(--ink-faint);
}
.account-menu .row:hover {
  background: var(--hover);
}
.account-menu .row:focus-visible,
.account-menu .who:focus-visible,
.account-menu .credits:focus-visible,
.account-menu .tile:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.account-menu .keys {
  display: inline-flex;
  gap: 3px;
}
.account-menu .keys kbd {
  display: inline-grid;
  place-items: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: var(--radius-sm);
  background: var(--lift);
  box-shadow: inset 0 0 0 1px var(--edge);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 1;
}
/* A place's text opens inside the card, which widens to the right to hold it: a second column
   behind a floating hairline, as the scene drawer opens beside Write's sheet. The menu keeps its
   place. */
.account-menu.wide {
  display: flex;
  align-items: stretch;
  width: calc(272px + 284px);
  max-width: calc(100 * var(--vw) - 24px);
}
.account-menu .main {
  display: flex;
  flex: none;
  flex-direction: column;
  width: 272px;
}
/* A short window, or a large interface size, scrolls the menu rather than cutting it off. */
.account-menu:not(.phone) .main {
  overflow: auto;
  max-height: var(--reka-popover-content-available-height, calc(100 * var(--vh) - 24px));
}
.account-menu.phone .main {
  width: auto;
}
.account-menu .main .menu {
  flex: 1;
}
.account-menu .text-side {
  --pane-edge-inset: 16px;
  flex: 1;
  min-width: 0;
  max-height: var(--reka-popover-content-available-height, calc(100 * var(--vh) - 24px));
  overflow: auto;
  padding: 14px;
  animation: account-text-in var(--dur-slide) var(--ease);
}
@keyframes account-text-in {
  from {
    opacity: 0;
  }
}
.account-menu .text-side.drill {
  max-height: calc(80 * var(--vh));
  animation: none;
}
.account-menu.phone {
  width: min(300px, calc(100 * var(--vw) - 24px));
}
</style>
