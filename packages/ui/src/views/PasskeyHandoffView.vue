<script setup lang="ts">
import { CloudError, type PasskeyHandoffBack, type PasskeyRequestOptions } from '@shiro/core'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../backend/types'
import { loopbackReturn, tellExtension } from '../cloud/handoff'
import { passkeyFailure } from '../cloud/passkeys'
import ShiroMark from '../components/base/ShiroMark.vue'
import SnowPond from '../components/base/SnowPond.vue'
import passkeyLogo from '../assets/sign-in/passkey.svg?raw'

// The page an app that cannot run passkeys itself (the desktop app, the browser extension) opens
// in the system browser (`#/passkey/<id>`). It runs the passkey for that app's handoff, then hands
// the one-time code Shiro Cloud gives back to that app alone: by taking this tab to the address
// the desktop app listens on, on the writer's own computer, or by a message to the extension. It
// signs nobody in, and who is signed in to this browser does not change. The code is never shown:
// whoever sent someone this page's link would only have to ask them to read it out.
const props = defineProps<{ id: string }>()
const { t } = useI18n()
const cloud = useBackend().cloud ?? null

/**
 * Where the page is: asking Shiro Cloud, unable to run passkeys here, waiting for the press, going
 * back to the app (the desktop app's address), done (the extension has the code), or over.
 */
const phase = ref<'loading' | 'unavailable' | 'ask' | 'back' | 'done' | 'over'>('loading')
/** What the handoff is, as Shiro Cloud tells this page; the app's name is cleaned there. */
const asked = ref<{
  options: PasskeyRequestOptions
  device: string
  for: 'sign-in' | 'second'
  back: 'loopback' | 'extension'
} | null>(null)
/** What went wrong: said under the button while it can be pressed again, alone once over. */
const said = ref<
  null | 'expired' | 'unknown' | 'passkey' | 'extension' | 'handed' | 'tooMany' | 'failed'
>(null)
const busy = ref(false)

const app = computed(() => asked.value?.device ?? '')
const saying = computed(() => {
  switch (said.value) {
    case null:
      return ''
    case 'passkey':
      return t('settings.account.passkeyFailed')
    case 'handed':
      return t('settings.account.handoff.failed')
    case 'tooMany':
    case 'failed':
      return t(`settings.account.errors.${said.value}`)
    default:
      return t(`settings.account.handoff.${said.value}`)
  }
})

function refused(e: unknown) {
  if (e instanceof CloudError && e.status === 429) return 'tooMany'
  return 'failed'
}

onMounted(async () => {
  // Only where this browser runs Shiro's passkeys: anywhere else the page says so, and asks nothing.
  if (!cloud || !(await cloud.checkPasskeys())) return void (phase.value = 'unavailable')
  try {
    const o = await cloud.handoffOptions(props.id)
    if ('state' in o) {
      said.value = 'expired'
      phase.value = 'over'
      return
    }
    asked.value = o
    phase.value = 'ask'
  } catch (e) {
    said.value = refused(e)
    phase.value = 'over'
  }
})

/** The code goes back the way the handoff named, or nowhere. */
async function handBack(back: PasskeyHandoffBack, code: string) {
  const answer = { h: props.id, code }
  if ('loopback' in back && asked.value?.back === 'loopback') {
    // Only an address on this computer, whatever Shiro Cloud said. A navigation, not a fetch:
    // browsers keep a public page from fetching this computer's own addresses.
    const to = loopbackReturn(back.loopback, answer)
    if (!to) return over('handed')
    phase.value = 'back'
    window.location.assign(to)
    return
  }
  if ('extension' in back && asked.value?.back === 'extension') {
    if (await tellExtension(back.extension, answer)) return void (phase.value = 'done')
    return over('extension')
  }
  over('handed')
}
function over(why: NonNullable<typeof said.value>) {
  said.value = why
  phase.value = 'over'
}

/** The press the browser wants before it opens its sheet. */
async function usePasskey() {
  if (!cloud || !asked.value || busy.value) return
  busy.value = true
  said.value = null
  try {
    const r = await cloud.assertHandoff(props.id, asked.value.options)
    if (r.state === 'expired') return over('expired')
    if (r.state === 'unknown') return void (said.value = 'unknown')
    await handBack(r.back, r.code)
  } catch (e) {
    const why = passkeyFailure(e)
    // A sheet the writer closed says nothing.
    if (why === 'aborted' || why === 'notAllowed') return
    if (
      why ||
      (e instanceof CloudError &&
        e.status === 400 &&
        (e.code === 'passkey' || e.code === 'passkey_cloned'))
    )
      return void (said.value = 'passkey')
    said.value = refused(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="handoff-page" data-testid="handoff-page" :data-phase="phase">
    <SnowPond />

    <header class="lockup">
      <ShiroMark :size="30" />
      <span class="wordmark">{{ t('app.name') }}</span>
    </header>

    <div class="stage">
      <section class="glass" aria-labelledby="handoff-heading">
        <div class="pane">
          <h1 id="handoff-heading" class="heading">{{ t('settings.account.handoff.title') }}</h1>
          <p v-if="app" class="sub" data-testid="handoff-app">
            {{
              asked?.for === 'second'
                ? t('settings.account.handoff.second', { app })
                : t('settings.account.handoff.signIn', { app })
            }}
          </p>

          <p v-if="phase === 'unavailable'" class="note" data-testid="handoff-unavailable">
            {{ t('settings.account.handoff.unavailable') }}
          </p>
          <template v-else-if="phase === 'ask'">
            <p class="note" data-testid="handoff-only">
              {{ t('settings.account.handoff.only', { app }) }}
            </p>
            <button
              type="button"
              class="shiro-button primary passkey"
              :disabled="busy"
              data-testid="handoff-passkey"
              @click="usePasskey"
            >
              <!-- eslint-disable-next-line vue/no-v-html -- bundled logo file, no outside input -->
              <span class="logo" aria-hidden="true" v-html="passkeyLogo" />
              {{ t('settings.account.secondPasskey') }}
            </button>
            <p v-if="saying" class="err" role="alert" data-testid="handoff-error">{{ saying }}</p>
          </template>
          <p v-else-if="phase === 'back'" class="note" role="status" data-testid="handoff-back">
            {{ t('settings.account.handoff.back', { app }) }}
          </p>
          <p v-else-if="phase === 'done'" class="note" role="status" data-testid="handoff-done">
            {{ t('settings.account.handoff.done') }}
          </p>
          <p v-else-if="phase === 'over'" class="err" role="alert" data-testid="handoff-error">
            {{ saying }}
          </p>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
/* The sign-in page's scene (views/SignInView.vue): the pond, the logo, one pane of glass. */
.handoff-page {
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
.lockup,
.stage {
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
.stage {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-6) 0;
}
.glass {
  width: min(440px, 100%);
  box-sizing: border-box;
  border-radius: var(--radius-sheet);
  background: color-mix(in srgb, var(--sheet) 84%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.1);
  backdrop-filter: blur(18px) saturate(1.1);
  box-shadow: var(--shadow-panel);
}
.pane {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 40px 36px 32px;
  text-align: center;
}
.heading {
  margin: 0;
  font: var(--type-page-title);
  color: var(--ink);
}
.sub {
  margin: 0;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.note {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-wrap: balance;
}
.passkey {
  justify-content: center;
  gap: var(--space-2);
  min-height: 46px;
}
.logo {
  display: inline-flex;
  width: 16px;
  height: 16px;
}
.logo :deep(svg) {
  width: 100%;
  height: 100%;
}
.err {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
  text-wrap: balance;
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
