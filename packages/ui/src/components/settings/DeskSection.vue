<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { deskKeysOf, showDeskKeys } from '../../desk/keys'
import type { DeskKeyProblem, DeskSettings, DeskState } from '../../desk/types'

// Settings › Shortcuts, in the desktop app only (docs/desk): the keys that work in every app,
// and what goes with them. These are this computer's, kept by the shell, not by the account:
// keys free on one computer are taken on another.
const { t } = useI18n()
const desk = useBackend().desk!

const state = ref<DeskState | null>(null)
/** Said to screen readers, and shown under the keys. */
const said = ref('')
const mac = computed(() => state.value?.os === 'macos')
const show = (keys: string) => showDeskKeys(keys, state.value?.os ?? 'linux')

type Which = 'capture' | 'voice'
const FIELD: Record<Which, 'captureKey' | 'voiceKey'> = { capture: 'captureKey', voice: 'voiceKey' }
const rows = computed(() =>
  (['capture', 'voice'] as const).map((id) => ({
    id,
    label: t(`desk.settings.${FIELD[id]}`),
    keys: state.value?.settings[FIELD[id]] ?? null,
    problem: state.value?.problems[id] ?? null,
  })),
)

async function load() {
  state.value = await desk.get().catch(() => state.value)
}
let stop: (() => void) | undefined
let gone = false
onMounted(() => {
  void load()
  void desk
    .onChange(() => void load())
    .then((off) => (gone ? off() : (stop = off)))
    .catch(() => {})
})
onBeforeUnmount(() => {
  gone = true
  stop?.()
})

async function set(patch: Partial<DeskSettings> & { autostart?: boolean }) {
  state.value = await desk.set(patch)
}

// -------------------------------------------------------------------- recording keys

const recording = ref<Which | null>(null)
/** Why the last keys pressed were refused, while recording. */
const refused = ref<string | null>(null)
const buttons = new Map<Which, HTMLElement>()
function setButton(id: Which, el: unknown) {
  if (el instanceof HTMLElement) buttons.set(id, el)
  else buttons.delete(id)
}
function start(id: Which) {
  recording.value = id
  refused.value = null
  said.value = t('settings.shortcuts.pressHint', { command: t(`desk.settings.${FIELD[id]}`) })
}
function end(id: Which) {
  recording.value = null
  refused.value = null
  void nextTick(() => buttons.get(id)?.focus())
}

const explain = (problem: DeskKeyProblem, keys: string) =>
  t(`desk.settings.problem.${problem}`, { keys: show(keys) })

async function apply(id: Which, keys: string | null) {
  const command = t(`desk.settings.${FIELD[id]}`)
  try {
    await set({ [FIELD[id]]: keys })
  } catch (e) {
    // The shell has the last word on what can be a system shortcut, and says why not.
    const code = String((e as Error)?.message ?? e) as DeskKeyProblem
    refused.value = explain(
      ['bare', 'reserved', 'invalid'].includes(code) ? code : 'invalid',
      keys ?? '',
    )
    said.value = refused.value
    return
  }
  const problem = state.value?.problems[id]
  said.value = !keys
    ? t('settings.shortcuts.cleared', { command })
    : problem
      ? explain(problem, keys)
      : t('settings.shortcuts.set', { command, keys: show(keys) })
  end(id)
}

function onRecordKey(e: KeyboardEvent, id: Which) {
  if (recording.value !== id) return
  const bare = !e.metaKey && !e.ctrlKey && !e.altKey
  // Tab still moves on, to No shortcut and Cancel.
  if (e.key === 'Tab' && bare) return
  e.preventDefault()
  e.stopPropagation()
  if (e.key === 'Escape' && bare && !e.shiftKey) return end(id)
  const keys = deskKeysOf(e)
  // Only modifiers so far: the writer is still pressing.
  if (!keys) return
  void apply(id, keys)
}

/** Keys to offer when the ones set are taken: the next suggestion that is not already tried. */
function suggestion(id: Which): string | null {
  const s = state.value
  if (!s || s.problems[id] !== 'taken') return null
  const used = [s.settings.captureKey, s.settings.voiceKey]
  return s.suggested.find((k) => !used.includes(k)) ?? null
}

const copied = ref(false)
async function copyCommand() {
  await navigator.clipboard?.writeText(state.value?.command ?? '').catch(() => {})
  copied.value = true
  said.value = t('desk.settings.wayland.copied')
}
</script>

<template>
  <section v-if="state" class="shiro-island desk" data-testid="desk-settings">
    <h3 class="t-section-title">{{ t('desk.settings.title') }}</h3>
    <p class="hint">{{ t('desk.settings.intro') }} {{ t('desk.settings.device') }}</p>
    <dl>
      <div
        v-for="r in rows"
        :key="r.id"
        class="key-row"
        :class="{ open: recording === r.id }"
        :data-desk-key="r.id"
      >
        <div class="line">
          <dt>
            {{ r.label }}
            <span v-if="r.problem && r.keys && r.problem !== 'wayland'" class="note">{{
              explain(r.problem, r.keys)
            }}</span>
            <span v-else-if="state.paused && r.keys" class="note">{{
              t('desk.settings.paused')
            }}</span>
            <span v-else-if="state.wayland && r.keys" class="note quiet">{{
              t('desk.settings.problem.wayland')
            }}</span>
          </dt>
          <dd>
            <button
              v-if="suggestion(r.id) && recording !== r.id"
              type="button"
              class="link"
              :data-testid="`desk-suggest-${r.id}`"
              @click="apply(r.id, suggestion(r.id))"
            >
              {{ t('desk.settings.tryKeys', { keys: show(suggestion(r.id)!) }) }}
            </button>
            <button
              :ref="(el) => setButton(r.id, el)"
              type="button"
              class="keys"
              :class="{ recording: recording === r.id }"
              :aria-label="
                recording === r.id
                  ? t('settings.shortcuts.pressHint', { command: r.label })
                  : r.keys
                    ? t('settings.shortcuts.change', { command: r.label, keys: show(r.keys) })
                    : t('settings.shortcuts.changeNone', { command: r.label })
              "
              :data-testid="`desk-keys-${r.id}`"
              @click="recording === r.id ? end(r.id) : start(r.id)"
              @keydown="onRecordKey($event, r.id)"
            >
              <span v-if="recording === r.id">{{ t('settings.shortcuts.press') }}</span>
              <kbd v-else-if="r.keys" class="keep">{{ show(r.keys) }}</kbd>
              <span v-else class="none">{{ t('settings.shortcuts.none') }}</span>
            </button>
          </dd>
        </div>
        <div v-if="recording === r.id" class="panel" @keydown.esc.stop="end(r.id)">
          <p v-if="refused" class="refused">{{ refused }}</p>
          <p v-else class="hint">{{ t('settings.shortcuts.pressHint', { command: r.label }) }}</p>
          <div class="buttons">
            <button v-if="r.keys" type="button" class="action" @click="apply(r.id, null)">
              {{ t('settings.shortcuts.clear') }}
            </button>
            <button type="button" class="action" @click="end(r.id)">
              {{ t('settings.shortcuts.cancel') }}
            </button>
          </div>
        </div>
      </div>
    </dl>

    <div v-if="state.settings.voiceKey && !state.wayland" class="row">
      <div>
        <b>{{ t('desk.settings.voiceHold') }}</b>
        <small>{{ t('desk.settings.voiceHoldHint') }}</small>
      </div>
      <button
        type="button"
        role="switch"
        class="switch"
        :aria-checked="state.settings.voiceHold"
        :aria-label="t('desk.settings.voiceHold')"
        @click="set({ voiceHold: !state.settings.voiceHold })"
      />
    </div>

    <!-- Wayland: the desktop holds the keys. Either its portal did, or the writer binds a command. -->
    <div v-if="state.wayland" class="wayland" data-testid="desk-wayland">
      <b>{{ t('desk.settings.wayland.title') }}</b>
      <template v-if="state.portal">
        <p v-if="state.portalKeys.capture">
          {{ t('desk.settings.wayland.portal', { keys: state.portalKeys.capture }) }}
        </p>
        <p v-else>{{ t('desk.settings.wayland.portalNone') }}</p>
      </template>
      <template v-else>
        <p>{{ t('desk.settings.wayland.manual') }}</p>
        <div class="command">
          <code data-testid="desk-command">{{ state.command }}</code>
          <button type="button" class="action" @click="copyCommand">
            {{ copied ? t('desk.settings.wayland.copied') : t('desk.settings.wayland.copy') }}
          </button>
        </div>
        <ul>
          <li>{{ t('desk.settings.wayland.gnome') }}</li>
          <li>{{ t('desk.settings.wayland.kde') }}</li>
        </ul>
      </template>
      <i18n-t tag="p" keypath="desk.settings.wayland.also" scope="global">
        <template #cli><code>shiro capture</code></template>
        <template #link><code>shiro://capture</code></template>
      </i18n-t>
    </div>

    <div class="row">
      <div>
        <b>{{ t('desk.settings.keepReady') }}</b>
        <small v-if="!state.tray">{{ t('desk.settings.noTray') }}</small>
        <small v-else>{{
          mac ? t('desk.settings.keepReadyHintMac') : t('desk.settings.keepReadyHint')
        }}</small>
        <small v-if="state.tray && state.gnome">{{ t('desk.settings.gnomeTray') }}</small>
      </div>
      <button
        type="button"
        role="switch"
        class="switch"
        :aria-checked="state.ready"
        :aria-label="t('desk.settings.keepReady')"
        :disabled="!state.tray"
        data-testid="desk-ready"
        @click="set({ keepReady: !state.ready })"
      />
    </div>
    <div v-if="state.autostart !== null" class="row">
      <div>
        <b>{{ t('desk.settings.autostart') }}</b>
        <small>{{
          mac ? t('desk.settings.autostartHintMac') : t('desk.settings.autostartHint')
        }}</small>
      </div>
      <button
        type="button"
        role="switch"
        class="switch"
        :aria-checked="state.autostart"
        :aria-label="t('desk.settings.autostart')"
        data-testid="desk-autostart"
        @click="set({ autostart: !state.autostart })"
      />
    </div>
    <div class="row">
      <div>
        <b>{{ t('desk.settings.pill') }}</b>
        <small>{{ t('desk.settings.pillHint') }}</small>
      </div>
      <button
        type="button"
        role="switch"
        class="switch"
        :aria-checked="state.settings.pill"
        :aria-label="t('desk.settings.pill')"
        data-testid="desk-pill"
        @click="set({ pill: !state.settings.pill })"
      />
    </div>
    <div class="row">
      <div>
        <b>{{ t('desk.settings.clipboard') }}</b>
        <small>{{ t('desk.settings.clipboardHint') }}</small>
      </div>
      <button
        type="button"
        role="switch"
        class="switch"
        :aria-checked="state.settings.clipboard"
        :aria-label="t('desk.settings.clipboard')"
        data-testid="desk-clipboard"
        @click="set({ clipboard: !state.settings.clipboard })"
      />
    </div>
    <div v-if="mac" class="row">
      <div>
        <b>{{ t('desk.settings.browserUrl') }}</b>
        <small>{{ t('desk.settings.browserUrlHint') }}</small>
      </div>
      <button
        type="button"
        role="switch"
        class="switch"
        :aria-checked="state.settings.browserUrl"
        :aria-label="t('desk.settings.browserUrl')"
        @click="set({ browserUrl: !state.settings.browserUrl })"
      />
    </div>
    <p class="sr-only" role="status" aria-live="polite" data-testid="desk-said">{{ said }}</p>
  </section>
</template>

<style scoped>
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
dl {
  margin: var(--space-3) 0 var(--space-2);
}
.key-row {
  padding: 6px 0;
}
.line {
  display: flex;
  align-items: center;
  gap: 24px;
}
dt {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.note {
  font: var(--type-ui-meta);
  color: var(--warning);
}
.note.quiet {
  color: var(--ink-muted);
}
dd {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  white-space: nowrap;
}
kbd {
  display: inline-block;
  min-width: 24px;
  padding: 2px 6px;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-sm);
  background: var(--lift);
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: center;
  white-space: nowrap;
}
.keys {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 0 4px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
}
.keys:hover {
  background: var(--hover);
}
.keys.recording {
  padding: 0 10px;
  border-color: var(--focus);
  color: var(--ink-muted);
}
.none {
  color: var(--ink-muted);
}
.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.panel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  margin-top: 8px;
}
.panel p {
  flex: 1 1 240px;
  margin: 0;
  font: var(--type-ui-body);
}
.refused {
  color: var(--danger);
}
.buttons {
  display: flex;
  gap: 8px;
}
.wayland {
  margin-bottom: var(--space-2);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.wayland b {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.wayland p,
.wayland ul {
  margin: 0;
}
.wayland ul {
  padding-left: var(--space-4);
}
.command {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.command code {
  flex: 1;
  min-width: 0;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
  background: var(--sheet);
  color: var(--ink);
  overflow-wrap: anywhere;
  user-select: all;
}
</style>
