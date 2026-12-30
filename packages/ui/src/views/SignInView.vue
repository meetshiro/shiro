<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import LanguageMenu from '../components/base/LanguageMenu.vue'
import ShiroMark from '../components/base/ShiroMark.vue'
import SnowPond from '../components/base/SnowPond.vue'
import SignInTerms from '../components/settings/SignInTerms.vue'
import SignInPanel from '../components/settings/SignInPanel.vue'
import CodeInput from '../components/base/CodeInput.vue'
import SignInModeSwitch from '../components/settings/SignInModeSwitch.vue'
import { useSignInMode } from '../composables/useSignInMode'
import type { Locale } from '../i18n/locale'
import passkeyLogo from '../assets/sign-in/passkey.svg?raw'
import { useAccountStore } from '../stores/account'
import { useUiStore } from '../stores/ui'

// The page a guest lands on where an account is required (the web and the phone): the ways in on
// one pane of glass in the middle of a nook, the heron's pond in its first snow, with the logo
// above on the left and the languages below on the right. Creating an account and signing in take
// the same steps, so the two modes only change the words, which cross through a breath of frost
// while the glass glides to its new height. Once signed
// in, Shiro goes where the writer was headed (`?next=`).
// On the web the email's link comes here too (`?link=`, sent on by Shiro Cloud): in the browser
// that asked for it the writer is signed in at once, in this tab. In any other browser the link
// can sign that browser in, and only it: the page names the address and waits for a click, so a
// link someone was sent cannot sign them in to a stranger's account unseen, and a sign-in
// someone else started is never let in from here.
const { t, locale } = useI18n()
const account = useAccountStore()
const ui = useUiStore()
const route = useRoute()
const router = useRouter()

const link = typeof route.query.link === 'string' ? route.query.link : ''
/** The email's link is being taken: no form to show meanwhile. */
const opening = ref(!!link)
/** The link opened a browser that did not ask for it: the address it signs in, until chosen. */
const asking = ref<{ link: string; email: string } | null>(null)
const entering = ref(false)
/** The account has two-step sign-in: signing in here takes its second step too. */
const askingStep = ref(false)
const step = ref('')
/** The six boxes for the app's code, or the field for a recovery code: whichever is shown. */
const stepField = ref<{ focus: () => void } | null>(null)
/** A recovery code in place of the app's: it works once, so it is asked behind its own link. */
const recovery = ref(false)
/**
 * The account has two-step sign-in with passkeys alone: no authenticator's code to ask for, so
 * the field takes a recovery code, under the passkey where this browser runs one.
 */
const noApp = computed(() => !account.secondAuthenticator)
const byRecovery = computed(() => recovery.value || noApp.value)
/** Typing over a wrong code clears what was said about it. */
function onStep() {
  if (account.error === 'second' || account.error === 'secondPasskey') account.error = null
}
async function useRecovery(on: boolean) {
  recovery.value = on
  step.value = ''
  if (account.error === 'second' || account.error === 'secondPasskey') account.error = null
  await nextTick()
  if (passkeyLeads.value) passkeyButton.value?.focus()
  else stepField.value?.focus()
}
const { mode, words, toggle, onPassword } = useSignInMode(
  route.query.mode === 'join' ? 'join' : route.query.mode === 'return' ? 'return' : undefined,
  opening,
  asking,
)
/**
 * The account has a passkey and this browser can run one. With an authenticator app its code
 * comes first and the passkey is a small link under it; with passkeys alone the passkey is the
 * one button, and a recovery code waits behind a link.
 */
const passkeyButton = ref<HTMLButtonElement | null>(null)
const passkeyLeads = computed(() => account.linkPasskey && noApp.value && !recovery.value)
/** Its options fetched ahead while it is offered, so a press opens the sheet at once (Safari). */
watch(
  () => (askingStep.value && account.linkPasskey && asking.value?.link) || null,
  (from) => account.keepSecondPasskeyReady(from),
)
onBeforeUnmount(() => account.keepSecondPasskeyReady(null))
onMounted(async () => {
  // Whether this page offers passkeys, asked once: the second step may lead with one.
  void account.checkPasskeys()
  if (!link) return
  // Out of the address bar and the history.
  await router.replace({ query: { ...route.query, link: undefined } })
  const claimed = await account.claim(link)
  if (claimed === true) return
  // This browser asked, and the account has two-step sign-in: the wait asks for the code.
  if (claimed === 'second') return void (opening.value = false)
  const email = await account.linkOwner(link)
  if (email) asking.value = { link, email }
  else account.error = 'expired'
  opening.value = false
})
async function enterHere(passkey = false) {
  if (!asking.value || entering.value) return
  entering.value = true
  try {
    // Signed in, the page moves on (the watch below); a link that is over leaves the form. An
    // account with two-step sign-in is asked for its second step first, on this page: the code,
    // or one of its passkeys, whose sheet only a press opens.
    const first = !askingStep.value
    const r = await account.enterWithLink(
      asking.value.link,
      passkey ? { passkey: true } : askingStep.value ? step.value : undefined,
    )
    if (r === 'second') {
      // The options just used are spent: fresh ones for another press.
      if (passkey && account.linkPasskey) account.keepSecondPasskeyReady(asking.value.link)
      askingStep.value = true
      if (!passkey) step.value = ''
      await nextTick()
      // Asked again after a passkey the account no longer holds: its button is gone.
      if (!first && !(passkey && !account.linkPasskey)) return
      if (passkeyLeads.value) passkeyButton.value?.focus()
      else stepField.value?.focus()
    } else if (!r) {
      asking.value = null
      askingStep.value = false
      recovery.value = false
    }
  } finally {
    entering.value = false
  }
}
function notNow() {
  asking.value = null
  askingStep.value = false
  recovery.value = false
  account.error = null
}

watch(
  () => account.account,
  (a) => {
    if (!a) return
    const next = route.query.next
    void router.replace(
      typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : '/',
    )
  },
  { immediate: true },
)

// ------------------------------------------------------------------ the glass
// The glass follows the height of what it holds, so turning between the modes or opening the
// password glides instead of jumping. The first measure only sets it.
const pane = ref<HTMLElement | null>(null)
const height = ref<number | null>(null)
const gliding = ref(false)
let paneRo: ResizeObserver | null = null
onMounted(() => {
  const el = pane.value
  if (!el) return
  paneRo = new ResizeObserver(([entry]) => {
    height.value = entry?.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight
    if (!gliding.value) requestAnimationFrame(() => (gliding.value = true))
  })
  paneRo.observe(el)
})
/** Words on their way out are no longer read, so the heading and the switch name only the new mode. */
function quiet(el: Element) {
  el.setAttribute('aria-hidden', 'true')
}

onBeforeUnmount(() => paneRo?.disconnect())
</script>

<template>
  <main class="sign-in-page" data-testid="sign-in-page">
    <SnowPond />

    <header class="lockup">
      <ShiroMark :size="30" />
      <span class="wordmark">{{ t('app.name') }}</span>
    </header>

    <div class="stage">
      <section
        class="glass"
        :class="{ gliding }"
        :style="height === null ? undefined : { height: `${height}px` }"
        aria-labelledby="sign-in-heading"
      >
        <div ref="pane" class="pane">
          <h1 id="sign-in-heading" class="heading stack" data-testid="sign-in-heading">
            <Transition name="turn" @before-leave="quiet">
              <span :key="words.key">{{ words.title }}</span>
            </Transition>
          </h1>
          <p class="sub stack">
            <Transition name="turn" @before-leave="quiet">
              <span :key="words.key" class="later">{{ words.hint }}</span>
            </Transition>
          </p>
          <p v-if="account.deleting" class="note" role="status">
            {{ t('settings.account.page.deleting') }}
          </p>

          <p v-if="!account.available" class="note">{{ t('settings.account.unavailable') }}</p>
          <form
            v-else-if="asking"
            class="here"
            data-testid="sign-in-here"
            @submit.prevent="enterHere()"
          >
            <!-- Passkeys alone: the passkey leads, and a recovery code stays under it. -->
            <template v-if="askingStep && passkeyLeads">
              <button
                ref="passkeyButton"
                type="button"
                class="shiro-button primary passkey"
                :disabled="entering"
                data-testid="sign-in-here-passkey"
                @click="enterHere(true)"
              >
                <!-- eslint-disable-next-line vue/no-v-html -- bundled logo file, no outside input -->
                <span class="logo" aria-hidden="true" v-html="passkeyLogo" />
                {{ t('settings.account.secondPasskey') }}
              </button>
              <p v-if="account.error === 'secondPasskey'" class="err" role="alert">
                {{ t('settings.account.errors.secondPasskeyRecovery') }}
              </p>
            </template>
            <!-- An account with two-step sign-in: its second step, before this browser signs in. -->
            <label v-if="askingStep && !passkeyLeads" class="step">
              <span>{{
                noApp && !account.linkPasskey
                  ? t('settings.account.secondNoPasskey')
                  : recovery
                    ? t('settings.account.secondRecoveryHint')
                    : t('settings.account.secondHint')
              }}</span>
              <!-- The app's code: six boxes, like the email's, and it sends itself when full. -->
              <CodeInput
                v-if="!byRecovery"
                ref="stepField"
                v-model="step"
                :label="t('settings.account.secondLabel')"
                :invalid="account.error === 'second'"
                :busy="entering"
                test-id="sign-in-here-step"
                @update:model-value="onStep"
                @complete="enterHere()"
              />
              <input
                v-else
                ref="stepField"
                v-model="step"
                class="shiro-input"
                type="text"
                autocomplete="off"
                placeholder="xxxxx-xxxxx"
                autocapitalize="none"
                spellcheck="false"
                maxlength="16"
                required
                :aria-label="t('settings.account.secondRecoveryLabel')"
                data-testid="sign-in-here-step"
              />
            </label>
            <p
              v-if="askingStep && !passkeyLeads && account.error === 'secondPasskey'"
              class="err"
              role="alert"
            >
              {{
                noApp
                  ? t('settings.account.errors.secondPasskeyRecovery')
                  : t('settings.account.errors.secondPasskey')
              }}
            </p>
            <p v-if="askingStep && account.error === 'second'" class="err" role="alert">
              {{
                byRecovery
                  ? t('settings.account.errors.secondRecovery')
                  : t('settings.account.errors.second')
              }}
            </p>
            <!-- The passkey's button is the way on: no second one beside it. -->
            <button
              v-if="!(askingStep && passkeyLeads)"
              type="submit"
              class="shiro-button primary"
              :disabled="entering"
              data-testid="sign-in-here-go"
            >
              {{ t('settings.account.page.confirmGo', { email: asking.email }) }}
            </button>
            <button type="button" class="shiro-button" @click="notNow">
              {{ t('settings.account.page.confirmNo') }}
            </button>
            <small v-if="!askingStep">{{ t('settings.account.page.confirmElsewhere') }}</small>
            <!-- The other ways, as small links: a passkey, then a recovery code (or back to the
                 app's). With no authenticator app there is no other code to switch to. -->
            <small v-else-if="!noApp || account.linkPasskey" class="step-ways">
              <button
                v-if="account.linkPasskey && !passkeyLeads"
                ref="passkeyButton"
                type="button"
                class="step-way"
                :disabled="entering"
                data-testid="sign-in-here-passkey"
                @click="enterHere(true)"
              >
                {{ t('settings.account.secondPasskeyInstead') }}
              </button>
              <button
                v-if="!recovery"
                type="button"
                class="step-way"
                data-testid="sign-in-here-recovery"
                @click="useRecovery(true)"
              >
                {{ t('settings.account.secondUseRecovery') }}
              </button>
              <button
                v-else-if="!noApp"
                type="button"
                class="step-way"
                data-testid="sign-in-here-app"
                @click="useRecovery(false)"
              >
                {{ t('settings.account.secondUseApp') }}
              </button>
            </small>
          </form>
          <SignInPanel v-else-if="!opening" bare :mode="mode" @password="onPassword">
            <template #fine><SignInTerms :mode="mode" /></template>
          </SignInPanel>
        </div>
      </section>

      <SignInModeSwitch v-if="!opening && !asking" class="swap" :mode="mode" @toggle="toggle" />
    </div>

    <footer class="foot">
      <div class="langs">
        <LanguageMenu
          :model-value="locale as Locale"
          :label="t('settings.account.page.language')"
          side="top"
          @update:model-value="ui.locale = $event"
        />
      </div>
    </footer>
  </main>
</template>

<style scoped>
.sign-in-page {
  --gutter: clamp(16px, 4 * var(--vw), 56px);
  position: relative;
  min-height: calc(100 * var(--dvh));
  display: flex;
  flex-direction: column;
  padding: max(28px, env(safe-area-inset-top)) var(--gutter) max(24px, env(safe-area-inset-bottom));
  background: var(--desk);
  box-sizing: border-box;
  overflow: hidden;
}

/* On the scene itself: the logo over the sky, the languages on a small pane of the same glass. */
.lockup,
.stage,
.foot {
  position: relative;
}
.lockup {
  display: flex;
  align-items: center;
  gap: 10px;
}
.wordmark {
  padding-bottom: 3px;
  font: 600 22px/1 var(--font-sans);
  letter-spacing: -0.035em;
  text-transform: lowercase;
  color: var(--ink);
}

/* The ways in, on one pane of glass in the middle. */
.stage {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: var(--space-6) 0;
}
.glass {
  width: min(440px, 100%);
  box-sizing: border-box;
  overflow: hidden;
  border-radius: var(--radius-sheet);
  background: color-mix(in srgb, var(--sheet) 84%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.1);
  backdrop-filter: blur(18px) saturate(1.1);
  box-shadow: var(--shadow-panel);
}
.glass.gliding {
  transition: height var(--dur-drawer) var(--ease);
}
.pane {
  padding: 40px 36px 32px;
}
.heading {
  margin: 0 0 6px;
  font: var(--type-page-title);
  color: var(--ink);
  text-align: center;
}
.sub {
  margin: 0 0 var(--space-5);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-align: center;
}
/* The words of both modes share one place while they cross, so nothing below them moves. */
.stack {
  display: grid;
}
.stack > * {
  grid-area: 1 / 1;
}
.note {
  margin: 0 0 var(--space-4);
  font: var(--type-ui-body);
  color: var(--ink);
  text-align: center;
}
.glass :deep(.panel) {
  align-items: stretch;
}
/* The link opened a browser that did not ask: sign in here, or not. */
.here {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.here .shiro-button {
  justify-content: center;
  min-height: 46px;
  /* An address is long: it wraps inside the button instead of pushing the glass wider. */
  height: auto;
  padding-block: 10px;
  white-space: normal;
  overflow-wrap: anywhere;
}
.here .step {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-align: center;
  text-wrap: balance;
}
.here .step :deep(.code-input) {
  align-self: center;
}
/* Clear of the field's focus ring: the form's gap alone puts the button against the field. */
.here .step {
  margin-bottom: var(--space-1);
}
.here .step > input {
  min-height: 46px;
  font: var(--type-ui-heading);
  font-variant-numeric: tabular-nums lining-nums;
  letter-spacing: 0.08em;
  text-align: center;
}
.here .passkey {
  gap: var(--space-2);
}
.here .logo {
  display: inline-flex;
  width: 16px;
  height: 16px;
}
.here .logo :deep(svg) {
  width: 100%;
  height: 100%;
}
.here .step-way {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, currentColor 35%, transparent);
  text-underline-offset: 3px;
  cursor: pointer;
}
.here .step-way:hover {
  text-decoration-color: currentColor;
}
.here .err {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
  text-align: center;
}
.here small {
  margin-top: var(--space-2);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-align: center;
  text-wrap: balance;
}
.here .step-ways {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-1) var(--space-4);
}
.here .step-way:disabled {
  color: var(--ink-faint);
  cursor: default;
}
/* The switch between creating an account and signing in, on its own pane under the glass. */
.swap {
  margin: var(--space-5) 0 0;
}

/* Turning between the modes: the old words lift away into the frost, the new ones settle out of
   it, the hint a beat after the title. */
.turn-enter-active {
  transition:
    opacity var(--dur-drawer) var(--ease),
    transform var(--dur-drawer) var(--ease),
    filter var(--dur-drawer) var(--ease);
  transition-delay: 60ms;
}
.turn-enter-active.later {
  transition-delay: 100ms;
}
.turn-leave-active {
  transition:
    opacity var(--dur-slide) var(--ease),
    transform var(--dur-slide) var(--ease),
    filter var(--dur-slide) var(--ease);
}
.turn-enter-from {
  opacity: 0;
  transform: translateY(0.35em);
  filter: blur(4px);
}
.turn-leave-to {
  opacity: 0;
  transform: translateY(-0.35em);
  filter: blur(4px);
}
@media (prefers-reduced-motion: reduce) {
  .glass.gliding {
    transition: none;
  }
  .turn-enter-active,
  .turn-enter-active.later {
    transition-delay: 0s;
  }
  .turn-enter-from,
  .turn-leave-to {
    transform: none;
    filter: none;
  }
}

.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
}
.langs {
  margin-left: auto;
}
/* The pill sits on the snow, so it takes the glass the pane is made of. */
.langs :deep(.lang-pill) {
  background: color-mix(in srgb, var(--sheet) 84%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.1);
  backdrop-filter: blur(18px) saturate(1.1);
}
.langs :deep(.lang-pill:hover),
.langs :deep(.lang-pill[data-state='open']) {
  background: var(--sheet);
}

/* Phones: the glass takes the width, the snow still falls around it. */
@media (max-width: 720px) {
  .glass {
    width: 100%;
  }
  .pane {
    padding: 32px 16px 24px;
  }
}
</style>
