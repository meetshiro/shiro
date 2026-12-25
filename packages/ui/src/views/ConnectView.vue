<script setup lang="ts">
import type { ConnectorInfo, ConnectorRequest } from '@shiro/core'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useBackend } from '../backend/types'
import ShiroMark from '../components/base/ShiroMark.vue'
import SnowPond from '../components/base/SnowPond.vue'
import ConnectLockup from '../components/connect/ConnectLockup.vue'
import SignInModeSwitch from '../components/settings/SignInModeSwitch.vue'
import SignInPanel from '../components/settings/SignInPanel.vue'
import SignInTerms from '../components/settings/SignInTerms.vue'
import { useSignInMode } from '../composables/useSignInMode'
import { useAccountStore } from '../stores/account'

// Where a chat app (ChatGPT, Claude, any MCP client) is allowed to reach the writer's books, on
// the web (`#/connect?…`, where Shiro Cloud's authorization endpoint sends the chat app's
// window). It looks like the sign-in page: the pond, the logo, one pane of glass. A writer
// already signed in to Shiro on the web in this browser goes straight to Allow; anyone else signs
// in on the same pane first, with the same steps, and the pane glides on to Allow.
// Nothing in the address is taken on trust: who is asking comes from Shiro Cloud (by where the
// code is sent back, never by the name the client chose), and the decision is sent with this
// app's own session, which Shiro Cloud takes only from this app's page.
const { t } = useI18n()
const route = useRoute()
const account = useAccountStore()
const api = useBackend().cloud?.api ?? null

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const request: ConnectorRequest = {
  client_id: str(route.query.client_id),
  redirect_uri: str(route.query.redirect_uri),
  state: str(route.query.state),
  code_challenge: str(route.query.code_challenge),
  scope: str(route.query.scope) || 'shiro',
}

/** Inside another site's frame, an Allow button could be clicked for the writer: none is shown. */
const framed = (() => {
  try {
    return window.top !== window.self
  } catch {
    return true
  }
})()

const info = ref<ConnectorInfo | null>(null)
const unknown = ref(false)
/** Allowed or declined: the pane says so, then the window goes back to the chat app. */
const outcome = ref<'joining' | 'done' | 'denied' | null>(null)
const backTo = ref('')
const error = ref<'failed' | 'unconfirmed' | null>(null)
const busy = ref(false)

onMounted(async () => {
  if (framed) return
  if (!api || !request.client_id || !request.redirect_uri || !request.code_challenge)
    return void (unknown.value = true)
  try {
    info.value = await api.connector(request)
  } catch {
    unknown.value = true
  }
})

const phase = computed(() => {
  if (framed) return 'framed'
  if (unknown.value) return 'unknown'
  if (!info.value) return 'loading'
  if (outcome.value) return outcome.value
  return account.account ? 'ask' : 'guest'
})
const client = computed(() => info.value?.name ?? '')

const { mode, words, toggle, onPassword } = useSignInMode()

/** The words over the pane; `key` changes when they do, so they cross like the sign-in page's. */
const head = computed(() => {
  const c = { client: client.value }
  switch (phase.value) {
    case 'framed':
      return { key: 'framed', title: t('connect.unknownTitle'), hint: t('connect.framed') }
    case 'unknown':
      return { key: 'unknown', title: t('connect.unknownTitle'), hint: t('connect.unknownHint') }
    case 'loading':
      return { key: 'loading', title: '', hint: '' }
    case 'guest':
      // Once an email is on its way, the sign-in's own words: check your inbox, the second step.
      return account.waiting
        ? { key: `w-${words.value.key}`, title: words.value.title, hint: words.value.hint }
        : { key: 'guest', title: t('connect.title', c), hint: t('connect.hint') }
    case 'ask':
    case 'joining':
      return { key: 'ask', title: t('connect.allowTitle', c), hint: '' }
    case 'done':
      return { key: 'done', title: t('connect.doneTitle', c), hint: t('connect.doneHint', c) }
    default:
      return { key: 'denied', title: t('connect.deniedTitle'), hint: t('connect.deniedHint', c) }
  }
})

const lockup = computed(() =>
  phase.value === 'joining' ? 'join' : phase.value === 'done' ? 'done' : 'wait',
)

const where = computed(() => {
  const s = info.value?.sentTo
  if (!s) return ''
  if (s.kind === 'site') return s.host
  if (s.kind === 'computer') return t('connect.thisComputer')
  return t('connect.anApp', { scheme: s.scheme })
})

/**
 * A word of care for a client Shiro does not know by where it is sent back: any site may ask, and
 * any app on this computer may ask under another's name. Claude and ChatGPT, known by their own
 * addresses, get none.
 */
const care = computed(() => {
  const i = info.value
  if (!i || i.brand) return ''
  return i.sentTo.kind === 'site'
    ? t('connect.unknownSite', { host: i.sentTo.host })
    : t('connect.unknownApp')
})

let leaving: ReturnType<typeof setTimeout> | undefined
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function decide(decision: 'allow' | 'deny') {
  if (!api || busy.value) return
  busy.value = true
  error.value = null
  const started = Date.now()
  if (decision === 'allow') outcome.value = 'joining'
  try {
    const { redirect } = await api.answerConnector(request, decision)
    backTo.value = redirect
    // The thread fills before the check settles, however quick Shiro Cloud was.
    if (decision === 'allow') await pause(Math.max(0, 640 - (Date.now() - started)))
    outcome.value = decision === 'allow' ? 'done' : 'denied'
    // An app's own scheme may ask the browser first, or open nothing: the button stays.
    leaving = setTimeout(() => window.location.assign(redirect), 1400)
  } catch (e) {
    outcome.value = null
    const c = e as { status?: number; code?: string }
    error.value = c.status === 403 && c.code === 'unconfirmed' ? 'unconfirmed' : 'failed'
  } finally {
    busy.value = false
  }
}

/** Another account: this tab signs out of Shiro on the web, and the pane asks for a sign-in. */
async function another() {
  error.value = null
  await account.signOut()
}

onBeforeUnmount(() => clearTimeout(leaving))

// ------------------------------------------------------------------ the glass
// As on the sign-in page: the glass follows what it holds, gliding between the steps.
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
onBeforeUnmount(() => paneRo?.disconnect())
function quiet(el: Element) {
  el.setAttribute('aria-hidden', 'true')
}
</script>

<template>
  <main class="connect-page" data-testid="connect-page" :data-phase="phase">
    <SnowPond />

    <header class="brand">
      <ShiroMark :size="30" />
      <span class="wordmark">{{ t('app.name') }}</span>
    </header>

    <div class="stage">
      <section
        class="glass"
        :class="{ gliding }"
        :style="height === null ? undefined : { height: `${height}px` }"
        aria-labelledby="connect-heading"
      >
        <div ref="pane" class="pane">
          <ConnectLockup v-if="info" :brand="info.brand" :name="info.name" :state="lockup" />

          <h1 id="connect-heading" class="heading stack" data-testid="connect-heading">
            <Transition name="turn" @before-leave="quiet">
              <span :key="head.key">{{ head.title }}</span>
            </Transition>
          </h1>
          <p v-if="head.hint" class="sub stack">
            <Transition name="turn" @before-leave="quiet">
              <span :key="head.key" class="later">{{ head.hint }}</span>
            </Transition>
          </p>

          <SignInPanel
            v-if="phase === 'guest'"
            bare
            :mode="mode"
            data-testid="connect-sign-in"
            @password="onPassword"
          >
            <template #fine><SignInTerms :mode="mode" /></template>
          </SignInPanel>

          <form
            v-else-if="phase === 'ask' || phase === 'joining'"
            class="allow"
            data-testid="connect-allow"
            @submit.prevent="decide('allow')"
          >
            <p class="what">
              {{
                info?.scope === 'shiro.read'
                  ? t('connect.allowRead', { client })
                  : t('connect.allowWrite', { client })
              }}
            </p>
            <p v-if="care" class="care" data-testid="connect-care">{{ care }}</p>
            <div class="who">
              <span class="avatar" aria-hidden="true">{{ account.initials }}</span>
              <span class="who-text">
                <b v-if="account.account?.name">{{ account.account.name }}</b>
                <span>{{ account.account?.email }}</span>
              </span>
              <button
                type="button"
                class="link"
                :disabled="busy || phase === 'joining'"
                data-testid="connect-another"
                @click="another"
              >
                {{ t('connect.another') }}
              </button>
            </div>
            <p v-if="error" class="err" role="alert">{{ t(`connect.${error}`) }}</p>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="busy || phase === 'joining'"
              :aria-busy="phase === 'joining'"
              data-testid="connect-go"
            >
              {{ t('connect.allow') }}
            </button>
            <button
              type="button"
              class="shiro-button"
              :disabled="busy || phase === 'joining'"
              data-testid="connect-cancel"
              @click="decide('deny')"
            >
              {{ t('connect.cancel') }}
            </button>
            <small class="fine">
              {{ t('connect.sentBack', { client, where }) }} {{ t('connect.later') }}
            </small>
          </form>

          <div v-else-if="phase === 'done' || phase === 'denied'" class="leave" role="status">
            <a class="shiro-button" :href="backTo" data-testid="connect-back">
              {{ t('connect.backNow', { client }) }}
            </a>
          </div>
        </div>
      </section>

      <SignInModeSwitch
        v-if="phase === 'guest' && !account.waiting"
        class="swap"
        :mode="mode"
        @toggle="toggle"
      />
    </div>
  </main>
</template>

<style scoped>
/* The sign-in page's scene (views/SignInView.vue), with the connection on its glass. */
.connect-page {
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
.brand,
.stage {
  position: relative;
}
.brand {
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
  padding: 36px 36px 32px;
}
.heading {
  margin: 0 0 6px;
  font: var(--type-page-title);
  color: var(--ink);
  text-align: center;
  text-wrap: balance;
}
.sub {
  margin: 0 0 var(--space-5);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-align: center;
  text-wrap: balance;
}
.stack {
  display: grid;
}
.stack > * {
  grid-area: 1 / 1;
}
.glass :deep(.panel) {
  align-items: stretch;
}

/* Allow: what the chat app may do, whose books, and the two answers. */
.allow {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: var(--space-3);
}
.what {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-align: center;
  text-wrap: pretty;
}
.care {
  margin: 0 0 var(--space-2);
  padding: 10px 12px;
  border-radius: var(--radius-md);
  border: 1px solid var(--edge);
  font: var(--type-ui-meta);
  color: var(--ink);
  text-align: center;
  text-wrap: pretty;
}
.who {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  border: 1px solid var(--edge);
}
.avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-label);
}
.who-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  font: var(--type-ui-body);
  color: var(--ink);
}
.who-text b {
  font: var(--type-ui-body-strong);
}
.who-text span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.who-text b + span {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.link {
  flex: none;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, currentColor 35%, transparent);
  text-underline-offset: 3px;
  cursor: pointer;
}
.link:hover {
  color: var(--ink);
}
.allow .shiro-button,
.leave .shiro-button {
  justify-content: center;
  min-height: 46px;
}
.err {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
  text-align: center;
}
.fine {
  margin-top: var(--space-2);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-align: center;
  text-wrap: balance;
}
.leave {
  display: flex;
  flex-direction: column;
  animation: settle 520ms var(--ease) 500ms both;
}
@keyframes settle {
  from {
    opacity: 0;
    transform: translateY(0.4em);
    filter: blur(4px);
  }
}
.swap {
  margin: var(--space-5) 0 0;
}

/* The words cross through a breath of frost, as on the sign-in page. */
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
  .leave {
    animation: none;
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
@media (max-width: 720px) {
  .glass {
    width: 100%;
  }
  .pane {
    padding: 32px 16px 24px;
  }
}
</style>
