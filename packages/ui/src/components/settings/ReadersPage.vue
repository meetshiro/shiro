<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  MAILING_PROVIDERS,
  MAILING_TARGET,
  READER_GROUPS,
  readersCsv,
  type MailingConnection,
  type MailingProvider,
  type PenReader,
  type ReaderQuestion,
} from '@shiro/core'
import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { BackendKey } from '../../backend/types'
import { useBlocksStore } from '../../stores/blocks'
import { usePenNamesStore } from '../../stores/pennames'
import { useConfirm } from '../../composables/useConfirm'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import KeyField from './KeyField.vue'
import SecretDialog from './SecretDialog.vue'

// You › Readers (docs/reader-delivery, step 4): each pen name's readers, who said yes to news
// and when, with the exact words they agreed to; groups, export and deletion on request; readers'
// questions; and the writer's mailing list tool. Shiro never sends a newsletter.
const { t, d } = useI18n()
const { asking, askOpen, ask, confirmAsk } = useConfirm()
const blocks = useBlocksStore()
const backend = inject(BackendKey, null)
const cloud = backend?.cloud ?? null
const penNames = usePenNamesStore()
const signedIn = computed(() => !!cloud?.signedIn)

const tab = ref<'list' | 'questions' | 'tool'>('list')
// Publish's Reader list row opens on the book's pen name (`?penName=`).
const route = useRoute()
const asked = typeof route.query.penName === 'string' ? route.query.penName : ''
const penName = ref<string>(penNames.get(asked) ? asked : (penNames.list[0]?.id ?? ''))
watch(
  () => penNames.list.map((p) => p.id).join(),
  () => {
    if (!penNames.list.some((p) => p.id === penName.value))
      penName.value = penNames.list[0]?.id ?? ''
  },
)
const current = computed(() => penNames.get(penName.value))

// ---------------------------------------------------------------- the list

const list = ref<PenReader[] | null>(null)
const failed = ref(false)
async function load() {
  list.value = null
  failed.value = false
  if (!cloud?.signedIn || !penName.value) return
  try {
    list.value = await cloud.api.penReaders(penName.value)
  } catch {
    failed.value = true
  }
}
watch([penName, signedIn], () => void load(), { immediate: true })

const group = ref<string>('')
const groups = computed(() => {
  const own = new Set<string>(READER_GROUPS)
  for (const r of list.value ?? []) for (const g of r.groups) own.add(g)
  return [...own]
})
const groupName = (g: string) =>
  (READER_GROUPS as readonly string[]).includes(g) ? t(`settings.readers.groups.${g}`) : g
const shown = computed(() =>
  (list.value ?? []).filter((r) => !group.value || r.groups.includes(group.value)),
)
const news = computed(() => (list.value ?? []).filter((r) => r.news).length)

async function toggleGroup(r: PenReader, g: string) {
  if (!cloud) return
  const next = r.groups.includes(g) ? r.groups.filter((x) => x !== g) : [...r.groups, g]
  const done = await cloud.api.setReaderGroups(r.id, next).catch(() => null)
  if (done && list.value) list.value = list.value.map((x) => (x.id === r.id ? done : x))
}
const newGroup = ref('')
async function addGroup(r: PenReader) {
  const g = newGroup.value.trim()
  if (!g) return
  newGroup.value = ''
  await toggleGroup(r, g)
}
/** Someone who writes to the pen name, blocked by the address they gave. */
const block = (email: string, name: string, after: () => unknown) =>
  blocks.ask({ name: name || email, who: { email, name }, after })
function remove(r: PenReader) {
  if (!cloud) return
  ask({
    title: t('confirm.deleteTitle', { name: r.name || r.email }),
    message: t('confirm.reader'),
    action: t('confirm.delete'),
    run: async () => {
      await cloud.api.deleteReader(r.id).catch(() => undefined)
      await load()
    },
  })
}

async function exportCsv() {
  const name = `${(current.value?.name ?? 'readers').replace(/[^\w-]+/g, '-')}-readers.csv`
  const csv = readersCsv(shown.value)
  if (backend?.saveFile) return void (await backend.saveFile(name, new TextEncoder().encode(csv)))
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

// Invite to a beta read: the readers shown, as lines Publish › Readers takes.
const copiedInvite = ref(false)
async function copyForInvite() {
  const lines = shown.value.map((r) => (r.name ? `${r.name}, ${r.email}` : r.email)).join('\n')
  try {
    await navigator.clipboard.writeText(lines)
    copiedInvite.value = true
    setTimeout(() => (copiedInvite.value = false), 2000)
  } catch {
    copiedInvite.value = false
  }
}

const when = (iso: string | null) => (iso ? d(new Date(iso), 'short') : '')
function line(r: PenReader) {
  return [
    t(`settings.readers.sources.${r.source}`),
    r.news
      ? t('settings.readers.newsSince', { date: when(r.confirmedAt) })
      : r.consentAt
        ? t('settings.readers.waiting')
        : t('settings.readers.noNews'),
  ].join(' · ')
}

// ---------------------------------------------------------------- questions

const questions = ref<ReaderQuestion[] | null>(null)
const helped = ref<string | null>(null)
async function loadQuestions() {
  if (!cloud?.signedIn) return
  questions.value = await cloud.api.readerQuestions().catch(() => [])
}
watch(tab, (tb) => tb === 'questions' && void loadQuestions())
const theirQuestions = computed(() =>
  (questions.value ?? []).filter((q) => q.penName === penName.value),
)
/** Answer opens the writer's own email, with an agent's draft as the body when there is one. */
const mailto = (q: ReaderQuestion) =>
  `mailto:${q.email}${q.draft ? `?body=${encodeURIComponent(q.draft)}` : ''}`
async function help(q: ReaderQuestion) {
  if (!cloud) return
  await cloud.api.askShiroAbout(q.id).catch(() => undefined)
  helped.value = q.id
}

// ---------------------------------------------------------------- the mailing list tool

const connection = ref<MailingConnection | null>(null)
const provider = ref<MailingProvider>('mailerlite')
const target = ref('')
const key = ref('')
const toolState = ref<'idle' | 'busy' | 'bad' | 'ok' | 'failed'>('idle')
async function loadTool() {
  connection.value = null
  toolState.value = 'idle'
  if (!cloud?.signedIn || !penName.value) return
  connection.value = await cloud.api.mailingConnection(penName.value).catch(() => null)
  if (connection.value) {
    provider.value = connection.value.provider
    target.value = connection.value.target
  }
}
watch([tab, penName], ([tb]) => tb === 'tool' && void loadTool())
async function connect() {
  if (!cloud || !key.value.trim() || !target.value.trim()) return
  toolState.value = 'busy'
  try {
    connection.value = await cloud.api.connectMailing(penName.value, {
      provider: provider.value,
      target: target.value.trim(),
      key: key.value.trim(),
    })
    key.value = ''
    toolState.value = 'ok'
  } catch (e) {
    toolState.value = (e as { status?: number }).status === 400 ? 'bad' : 'failed'
  }
}
async function test() {
  if (!cloud) return
  toolState.value = 'busy'
  const r = await cloud.api.testMailing(penName.value).catch(() => ({ ok: false }))
  toolState.value = r.ok ? 'ok' : 'bad'
}
function disconnect() {
  const c = connection.value
  if (!cloud || !c) return
  const tool = t(`settings.readers.providers.${c.provider}`)
  ask({
    title: t('settings.readers.disconnectTitle', { tool }),
    message: t('settings.readers.disconnectText', { tool }),
    action: t('settings.readers.disconnect'),
    run: async () => {
      await cloud.api.disconnectMailing(penName.value).catch(() => undefined)
      connection.value = null
      toolState.value = 'idle'
    },
  })
}

/** A new key for the tool already connected: the old one stays until the tool takes this one. */
const replacing = ref(false)
const replaceError = ref<string | null>(null)
watch(replacing, (o) => o && (replaceError.value = null))
async function replaceKey(secret: string) {
  const c = connection.value
  if (!cloud || !c) return
  toolState.value = 'busy'
  replaceError.value = null
  try {
    connection.value = await cloud.api.connectMailing(penName.value, {
      provider: c.provider,
      target: c.target,
      key: secret,
    })
    toolState.value = 'ok'
    replacing.value = false
  } catch (e) {
    toolState.value = 'idle'
    replaceError.value =
      (e as { status?: number }).status === 400
        ? t('settings.readers.badKey')
        : t('settings.readers.replaceFailed')
  }
}
</script>

<template>
  <p class="intro">{{ t('settings.readers.intro') }}</p>

  <p v-if="!signedIn" class="none">{{ t('settings.readers.signedOut') }}</p>
  <p v-else-if="!penNames.list.length" class="none">{{ t('settings.readers.noPenNames') }}</p>

  <section v-else class="readers" data-testid="readers-page">
    <div class="head">
      <label class="field">
        {{ t('settings.readers.penName') }}
        <ShiroSelect v-model="penName" name="penName">
          <option v-for="p in penNames.list" :key="p.id" :value="p.id">{{ p.name }}</option>
        </ShiroSelect>
      </label>
      <div class="tabs" role="tablist">
        <button
          v-for="tb in ['list', 'questions', 'tool'] as const"
          :key="tb"
          type="button"
          role="tab"
          :aria-selected="tab === tb"
          @click="tab = tb"
        >
          {{ t(`settings.readers.tabs.${tb}`) }}
        </button>
      </div>
    </div>

    <div v-if="tab === 'list'" class="pane">
      <p v-if="failed" class="error" role="alert">{{ t('settings.readers.failed') }}</p>
      <template v-else-if="list">
        <div class="bar">
          <span class="count">{{
            t('settings.readers.count', { n: list.length, news }, list.length)
          }}</span>
          <ShiroSelect v-model="group" name="group" :aria-label="t('settings.readers.group')">
            <option value="">{{ t('settings.readers.everyone') }}</option>
            <option v-for="g in groups" :key="g" :value="g">{{ groupName(g) }}</option>
          </ShiroSelect>
          <button type="button" class="action" :disabled="!shown.length" @click="copyForInvite">
            {{ copiedInvite ? t('settings.readers.copied') : t('settings.readers.invite') }}
          </button>
          <button type="button" class="action" :disabled="!shown.length" @click="exportCsv">
            {{ t('settings.readers.export') }}
          </button>
        </div>
        <p v-if="!list.length" class="none">{{ t('settings.readers.empty') }}</p>
        <ul v-else class="rows">
          <li v-for="r in shown" :key="r.id" class="row" data-testid="reader">
            <div class="what">
              <b>{{ r.name || r.email }}</b>
              <small>{{ r.name ? `${r.email} · ${line(r)}` : line(r) }}</small>
              <small v-if="r.consentText" class="consent">{{
                t('settings.readers.agreed', { text: r.consentText, date: when(r.consentAt) })
              }}</small>
              <span class="chips">
                <button
                  v-for="g in groups"
                  :key="g"
                  type="button"
                  class="chip"
                  :aria-pressed="r.groups.includes(g)"
                  @click="toggleGroup(r, g)"
                >
                  {{ groupName(g) }}
                </button>
                <input
                  v-model="newGroup"
                  class="input small"
                  :placeholder="t('settings.readers.newGroup')"
                  @keydown.enter.prevent="addGroup(r)"
                />
              </span>
            </div>
            <button
              type="button"
              class="action"
              :aria-label="t('blocking.blockName', { name: r.name || r.email })"
              data-testid="reader-block"
              @click="block(r.email, r.name, load)"
            >
              {{ t('blocking.block') }}
            </button>
            <button type="button" class="action danger" @click="remove(r)">
              {{ t('settings.readers.delete') }}
            </button>
          </li>
        </ul>
        <small class="none">{{ t('settings.readers.deleteHint') }}</small>
      </template>
    </div>

    <div v-else-if="tab === 'questions'" class="pane">
      <p class="none">{{ t('settings.readers.questionsIntro') }}</p>
      <p v-if="questions && !theirQuestions.length" class="none">
        {{ t('settings.readers.noQuestions') }}
      </p>
      <ul v-else class="rows">
        <li v-for="q in theirQuestions" :key="q.id" class="row question">
          <div class="what">
            <b>{{ q.email }}</b>
            <small>{{ when(q.at) }}</small>
            <p>{{ q.text }}</p>
            <p v-if="q.draft" class="draft" data-testid="reader-draft">
              <small>{{ t('settings.readers.draft') }}</small>
              {{ q.draft }}
            </p>
          </div>
          <a class="action" :href="mailto(q)">{{ t('settings.readers.answer') }}</a>
          <button type="button" class="action" :disabled="helped === q.id" @click="help(q)">
            {{ helped === q.id ? t('settings.readers.helpSent') : t('settings.readers.help') }}
          </button>
          <button
            type="button"
            class="action"
            :aria-label="t('blocking.blockName', { name: q.email })"
            data-testid="question-block"
            @click="block(q.email, '', loadQuestions)"
          >
            {{ t('blocking.block') }}
          </button>
        </li>
      </ul>
    </div>

    <div v-else class="pane">
      <p class="none">{{ t('settings.readers.toolIntro') }}</p>
      <p v-if="connection" class="connected">
        {{
          t('settings.readers.connected', {
            tool: t(`settings.readers.providers.${connection.provider}`),
            target: connection.target,
            hint: connection.keyHint,
          })
        }}
      </p>
      <div v-if="!connection" class="tool">
        <label class="field">
          {{ t('settings.readers.provider') }}
          <ShiroSelect v-model="provider" name="provider">
            <option v-for="p in MAILING_PROVIDERS" :key="p" :value="p">
              {{ t(`settings.readers.providers.${p}`) }}
            </option>
          </ShiroSelect>
        </label>
        <label class="field">
          {{ t(`settings.readers.targets.${MAILING_TARGET[provider]}`) }}
          <input v-model="target" class="input" autocomplete="off" />
        </label>
        <label class="field">
          {{ t('settings.readers.key') }}
          <KeyField v-model="key" placeholder="" :label="t('settings.readers.key')" />
        </label>
      </div>
      <div class="bar">
        <button
          v-if="!connection"
          type="button"
          class="action primary"
          :disabled="toolState === 'busy' || !key.trim() || !target.trim()"
          @click="connect"
        >
          {{ t('settings.readers.connect') }}
        </button>
        <button v-if="connection" type="button" class="action" @click="test">
          {{ t('settings.readers.test') }}
        </button>
        <button
          v-if="connection"
          type="button"
          class="action"
          data-testid="mailing-replace"
          @click="replacing = true"
        >
          {{ t('settings.readers.replaceKey') }}
        </button>
        <button v-if="connection" type="button" class="action danger" @click="disconnect">
          {{ t('settings.readers.disconnect') }}
        </button>
        <span v-if="toolState === 'ok'" class="ok" role="status">{{
          t('settings.readers.works')
        }}</span>
        <span v-else-if="toolState === 'bad'" class="error" role="alert">{{
          t('settings.readers.badKey')
        }}</span>
        <span v-else-if="toolState === 'failed'" class="error" role="alert">{{
          t('settings.readers.failed')
        }}</span>
      </div>
      <small class="none">{{ t('settings.readers.keyHint') }}</small>
      <SecretDialog
        v-if="connection"
        v-model:open="replacing"
        :title="
          t('settings.readers.replaceTitle', {
            tool: t(`settings.readers.providers.${connection.provider}`),
          })
        "
        :message="t('settings.readers.replaceText', { hint: connection.keyHint })"
        :label="t('settings.readers.key')"
        :busy="toolState === 'busy'"
        :error="replaceError"
        @save="replaceKey"
      />
    </div>
    <ConfirmDialog
      v-model:open="askOpen"
      :title="asking?.title ?? ''"
      :message="asking?.message"
      :action="asking?.action ?? ''"
      :cancel="asking?.cancel"
      danger
      @confirm="confirmAsk"
    />
  </section>
</template>

<style scoped>
.intro {
  margin: -12px 0 16px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.readers {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 860px;
}
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
}
.tabs {
  display: flex;
  gap: 4px;
}
.tabs button {
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.tabs button[aria-selected='true'] {
  background: var(--nav-selected);
  color: var(--ink);
  font: var(--type-ui-body-strong);
}
.pane {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.input {
  min-height: 34px;
  padding: 6px 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.input.small {
  min-height: 26px;
  width: 120px;
  padding: 2px 8px;
}
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.count {
  flex: 1;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.rows {
  margin: 0;
  padding: 0;
  list-style: none;
}
.row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.row .what {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.row b {
  font: var(--type-ui-body-strong);
}
.row small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.row .consent {
  font-style: italic;
}
.question p {
  margin: 6px 0 0;
  font: var(--type-ui-body);
  white-space: pre-line;
}
.question .draft small {
  display: block;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}
.chip {
  height: 24px;
  padding: 0 10px;
  border: 1px solid var(--line-control);
  border-radius: 999px;
  background: var(--sheet);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.chip[aria-pressed='true'] {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
.tool {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.connected {
  margin: 0;
  font: var(--type-ui-body-strong);
}
.none {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.error {
  color: var(--danger);
}
.ok {
  color: var(--ink);
  font: var(--type-ui-body);
}
.action.primary {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
.action:disabled {
  opacity: 0.5;
}
a.action {
  display: inline-flex;
  align-items: center;
  text-decoration: none;
}
@media (max-width: 720px) {
  .tool {
    grid-template-columns: 1fr;
  }
}
</style>
