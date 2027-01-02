<script setup lang="ts">
import { computed, inject, nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BackendKey } from '../../backend/types'
import { eventKeys } from '../../composables/useShortcuts'
import { formatKeys, usePlatform } from '../../platform'
import {
  blocks,
  defaultKeys,
  SHORTCUT_GROUPS,
  SHORTCUTS,
  shortcut,
  shortcutProblems,
  type ShortcutCommand,
  type ShortcutProblem,
} from '../../shortcuts'
import { useAccountStore } from '../../stores/account'
import { useShortcutsStore } from '../../stores/shortcuts'
import DeskSection from './DeskSection.vue'

// Settings › Shortcuts: every command's keys. Select a shortcut and press new keys; keys another
// command, the system or VoiceOver already uses are refused or asked about first.
const { t } = useI18n()
const platform = usePlatform()
const shortcuts = useShortcutsStore()
const account = useAccountStore()
const backend = inject(BackendKey, null)
const cloud = backend?.cloud ?? null

// Keys changed on another device since this one last read the account.
onMounted(() => void cloud?.refresh())

const groups = SHORTCUT_GROUPS.map((id) => ({
  id,
  items: SHORTCUTS.filter((c) => c.group === id),
}))

function show(keys: string): string {
  return keys === 'escape' ? t('settings.shortcuts.esc') : formatKeys(keys, platform.mac)
}
const name = (id: string) => t(shortcut(id)?.label ?? id)

/** The command whose keys are being recorded, and what came of the last keys pressed. */
const recording = ref<string | null>(null)
const asking = ref<{ keys: string; problem: ShortcutProblem } | null>(null)
const refused = ref<string | null>(null)
/** Said to screen readers, and shown under the list. */
const said = ref('')
const buttons = new Map<string, HTMLElement>()
function setButton(id: string, el: unknown) {
  if (el instanceof HTMLElement) buttons.set(id, el)
  else buttons.delete(id)
}

function start(id: string) {
  recording.value = id
  asking.value = null
  refused.value = null
  said.value = t('settings.shortcuts.pressHint', { command: name(id) })
}
function stop(id: string) {
  recording.value = null
  asking.value = null
  refused.value = null
  void nextTick(() => buttons.get(id)?.focus())
}

/** What a problem with `keys` means, to refuse them or ask first. */
function explain(p: ShortcutProblem, keys: string): string {
  const k = show(keys)
  if (p.kind === 'typing')
    return t('settings.shortcuts.problem.typing', { mod: platform.mac ? '⌘' : 'Ctrl' })
  if (p.kind === 'fixed' || p.kind === 'command')
    return t(`settings.shortcuts.problem.${p.kind}`, { keys: k, command: name(p.id) })
  return t(`settings.shortcuts.problem.${p.kind}`, { keys: k })
}

function onRecordKey(e: KeyboardEvent, id: string) {
  if (recording.value !== id || asking.value) return
  if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn', 'OS'].includes(e.key)) return
  const bare = !e.metaKey && !e.ctrlKey && !e.altKey
  // Tab still moves on, to No shortcut and Cancel.
  if (e.key === 'Tab' && bare) return
  e.preventDefault()
  e.stopPropagation()
  if (e.key === 'Escape' && bare && !e.shiftKey) return stop(id)
  const keys = eventKeys(e, platform.mac)
  const problem = shortcutProblems(id, keys, shortcuts.bindings, platform.mac)[0]
  if (!problem) return apply(id, keys)
  if (blocks(problem)) {
    refused.value = explain(problem, keys)
    said.value = refused.value
    return
  }
  asking.value = { keys, problem }
  refused.value = null
  said.value = explain(problem, keys)
  void nextTick(() => document.getElementById(`shortcut-confirm-${id}`)?.focus())
}

/** Gives `id` the keys, taking them from the command that had them when the writer agreed. */
function apply(id: string, keys: string | null) {
  const taken = asking.value?.problem.kind === 'command' ? asking.value.problem.id : null
  if (taken) shortcuts.setMany({ [taken]: null, [id]: keys })
  else shortcuts.set(id, keys)
  said.value = !keys
    ? t('settings.shortcuts.cleared', { command: name(id) })
    : taken
      ? t('settings.shortcuts.moved', { command: name(id), keys: show(keys), other: name(taken) })
      : t('settings.shortcuts.set', { command: name(id), keys: show(keys) })
  stop(id)
}

function reset(c: ShortcutCommand) {
  shortcuts.reset(c.id)
  said.value = t('settings.shortcuts.set', {
    command: t(c.label),
    keys: show(defaultKeys(c, platform.mac)),
  })
}
function resetAll() {
  shortcuts.resetAll()
  recording.value = null
  asking.value = null
  said.value = t('settings.shortcuts.resetDone')
}

/** What is wrong with the keys a command has now: keys from another device, or kept anyway. */
const notes = computed(() => {
  const out: Record<string, string> = {}
  for (const c of SHORTCUTS) {
    const keys = shortcuts.keys(c.id)
    if (c.fixed || !keys) continue
    const p = shortcutProblems(c.id, keys, shortcuts.bindings, platform.mac)[0]
    if (!p) continue
    out[c.id] =
      p.kind === 'command' || p.kind === 'fixed'
        ? t(`settings.shortcuts.note.${p.kind}`, { command: name(p.id) })
        : t(`settings.shortcuts.note.${p.kind}`)
  }
  return out
})
</script>

<template>
  <p class="intro">{{ t('settings.shortcuts.intro') }}</p>
  <p v-if="account.account" class="hint">{{ t('settings.shortcuts.synced') }}</p>
  <p v-else-if="account.available" class="hint">{{ t('settings.shortcuts.signIn') }}</p>
  <div class="tools">
    <button
      type="button"
      class="action"
      :disabled="!shortcuts.changed"
      data-testid="shortcuts-reset-all"
      @click="resetAll"
    >
      {{ t('settings.shortcuts.resetAll') }}
    </button>
  </div>
  <div class="shiro-islands">
    <!-- The desktop app's own: keys that work in every app (docs/desk). Kept on this computer. -->
    <DeskSection v-if="backend?.desk" />
    <section v-for="g in groups" :key="g.id" class="shiro-island">
      <h3 class="t-section-title">{{ t(`settings.shortcuts.groups.${g.id}`) }}</h3>
      <dl>
        <div
          v-for="c in g.items"
          :key="c.id"
          class="row"
          :class="{ open: recording === c.id }"
          :data-shortcut="c.id"
        >
          <div class="line">
            <dt>
              {{ t(c.label) }}
              <span v-if="notes[c.id]" class="note">{{ notes[c.id] }}</span>
            </dt>
            <dd>
              <template v-if="c.fixed">
                <i18n-t v-if="c.or" keypath="settings.shortcuts.either" scope="global">
                  <template #first>
                    <kbd class="keep">{{ show(c.keys) }}</kbd>
                  </template>
                  <template #second>
                    <kbd class="keep">{{ show(c.or) }}</kbd>
                  </template>
                </i18n-t>
                <kbd v-else class="keep">{{ show(c.keys) }}</kbd>
                <span class="fixed">{{ t('settings.shortcuts.fixed') }}</span>
              </template>
              <template v-else>
                <button
                  v-if="!shortcuts.isDefault(c.id) && recording !== c.id"
                  type="button"
                  class="link"
                  :aria-label="
                    t('settings.shortcuts.resetLabel', {
                      command: t(c.label),
                      keys: show(defaultKeys(c, platform.mac)),
                    })
                  "
                  @click="reset(c)"
                >
                  {{ t('settings.shortcuts.reset') }}
                </button>
                <button
                  :ref="(el) => setButton(c.id, el)"
                  type="button"
                  class="keys tap-tall"
                  :class="{ recording: recording === c.id }"
                  :aria-label="
                    recording === c.id
                      ? t('settings.shortcuts.pressHint', { command: t(c.label) })
                      : shortcuts.keys(c.id)
                        ? t('settings.shortcuts.change', {
                            command: t(c.label),
                            keys: show(shortcuts.keys(c.id)!),
                          })
                        : t('settings.shortcuts.changeNone', { command: t(c.label) })
                  "
                  @click="recording === c.id ? stop(c.id) : start(c.id)"
                  @keydown="onRecordKey($event, c.id)"
                >
                  <span v-if="recording === c.id">{{ t('settings.shortcuts.press') }}</span>
                  <kbd v-else-if="shortcuts.keys(c.id)" class="keep">{{
                    show(shortcuts.keys(c.id)!)
                  }}</kbd>
                  <span v-else class="none">{{ t('settings.shortcuts.none') }}</span>
                </button>
                <span v-if="c.or && shortcuts.isDefault(c.id)" class="also">
                  <i18n-t keypath="settings.shortcuts.also" scope="global">
                    <template #keys>
                      <kbd class="keep">{{ show(c.or) }}</kbd>
                    </template>
                  </i18n-t>
                </span>
              </template>
            </dd>
          </div>
          <div v-if="recording === c.id" class="panel" @keydown.esc.stop="stop(c.id)">
            <p v-if="asking" class="ask">{{ explain(asking.problem, asking.keys) }}</p>
            <p v-else-if="refused" class="refused">{{ refused }}</p>
            <p v-else class="hint">
              {{ t('settings.shortcuts.pressHint', { command: t(c.label) }) }}
            </p>
            <div class="buttons">
              <button
                v-if="asking"
                :id="`shortcut-confirm-${c.id}`"
                type="button"
                class="action primary"
                @click="apply(c.id, asking.keys)"
              >
                {{
                  asking.problem.kind === 'command'
                    ? t('settings.shortcuts.takeOver')
                    : t('settings.shortcuts.useAnyway')
                }}
              </button>
              <button
                v-else-if="shortcuts.keys(c.id)"
                type="button"
                class="action"
                @click="apply(c.id, null)"
              >
                {{ t('settings.shortcuts.clear') }}
              </button>
              <button type="button" class="action" @click="stop(c.id)">
                {{ t('settings.shortcuts.cancel') }}
              </button>
            </div>
          </div>
        </div>
      </dl>
    </section>
  </div>
  <p class="sr-only" role="status" aria-live="polite" data-testid="shortcuts-said">{{ said }}</p>
</template>

<style scoped>
.intro {
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.tools {
  display: flex;
  justify-content: flex-end;
}
dl {
  margin: 0;
}
/* A long list of like items. */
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
.fixed,
.also {
  font: var(--type-ui-body);
  color: var(--ink-faint);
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
.ask {
  color: var(--ink);
}
.refused {
  color: var(--danger);
}
.buttons {
  display: flex;
  gap: 8px;
}
.action:disabled {
  opacity: 0.4;
}
.action.primary {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
</style>
