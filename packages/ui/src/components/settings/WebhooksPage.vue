<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import { WEBHOOK_EVENTS, type Webhook, type WebhookEventType } from '@shiro/core'
import { Check, Copy } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useAccountStore } from '../../stores/account'
import { useAppStoreStore } from '../../stores/appStore'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import { useConfirm } from '../../composables/useConfirm'

// Settings › Webhooks (spec section 13, Cloud): URLs Shiro Cloud posts events to when something
// happens in a cloud project. The secret that signs each request shows once, when it is made.
const { t, d } = useI18n()
const { asking, askOpen, ask, confirmAsk } = useConfirm()
const backend = useBackend()
const shop = useAppStoreStore()
const router = useRouter()
const account = useAccountStore()
const workspace = useWorkspaceStore()

const paid = computed(() => !!account.account && account.account.plan !== 'free')
const list = ref<Webhook[]>([])
const failed = ref(false)
const busy = ref(false)
const tested = ref<{ id: string; ok: boolean; status: number | null } | null>(null)
const fresh = ref<{ id: string; secret: string } | null>(null)
const copied = ref(false)

const url = ref('')
const project = ref('')
const events = ref<WebhookEventType[]>([...WEBHOOK_EVENTS])
const formError = ref<string | null>(null)

const api = () => backend.cloud?.api
// An end-to-end encrypted book sends nothing to a webhook: Shiro Cloud cannot read what happens
// in it (docs/sync/e2e.md).
const cloudProjects = computed(() =>
  workspace.projects.filter((p) => backend.cloud?.isCloud(p.id) && !p.e2e),
)
const hasSealed = computed(() => workspace.projects.some((p) => p.e2e))
const projectName = (id: string | null) =>
  id
    ? (workspace.projects.find((p) => p.id === id)?.title ?? t('settings.webhooks.oneProject'))
    : t('settings.webhooks.allProjects')
const eventKey = (e: WebhookEventType) => e.replace('.', '_')

async function load() {
  const a = api()
  if (!a || !paid.value) return
  failed.value = false
  try {
    list.value = await a.webhooks()
  } catch {
    failed.value = true
  }
}
onMounted(() => {
  void account.restore().then(load)
  if (!workspace.loaded) void workspace.refresh()
})
watch(paid, (p) => p && void load())

function toggle(e: WebhookEventType) {
  events.value = events.value.includes(e)
    ? events.value.filter((x) => x !== e)
    : WEBHOOK_EVENTS.filter((x) => x === e || events.value.includes(x))
}

async function add() {
  const a = api()
  if (!a) return
  formError.value = null
  if (!/^https:\/\/\S+$/.test(url.value.trim())) {
    formError.value = t('settings.webhooks.badUrl')
    return
  }
  if (!events.value.length) {
    formError.value = t('settings.webhooks.noEvents')
    return
  }
  busy.value = true
  try {
    const r = await a.createWebhook({
      url: url.value.trim(),
      events: events.value,
      project: project.value || null,
    })
    list.value = [r.webhook, ...list.value]
    fresh.value = { id: r.webhook.id, secret: r.secret }
    url.value = ''
  } catch (e) {
    formError.value =
      (e as { code?: string }).code === 'url'
        ? t('settings.webhooks.badUrl')
        : (e as { code?: string }).code === 'limit'
          ? t('settings.webhooks.limit')
          : t('settings.webhooks.failed')
  } finally {
    busy.value = false
  }
}

async function setActive(h: Webhook, active: boolean) {
  const r = await api()
    ?.updateWebhook(h.id, { active })
    .catch(() => null)
  if (r) list.value = list.value.map((x) => (x.id === h.id ? r : x))
  else failed.value = true
}

async function test(h: Webhook) {
  tested.value = null
  const r = await api()
    ?.testWebhook(h.id)
    .catch(() => null)
  if (!r) {
    failed.value = true
    return
  }
  tested.value = { id: h.id, ...r }
  void load()
}

async function remove(h: Webhook) {
  await api()
    ?.deleteWebhook(h.id)
    .then(() => (list.value = list.value.filter((x) => x.id !== h.id)))
    .catch(() => (failed.value = true))
  if (fresh.value?.id === h.id) fresh.value = null
}

async function copy() {
  if (!fresh.value) return
  await navigator.clipboard?.writeText(fresh.value.secret).catch(() => undefined)
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}

function delivery(h: Webhook) {
  const l = h.lastDelivery
  if (!l) return t('settings.webhooks.never')
  const when = d(new Date(l.at), { dateStyle: 'medium', timeStyle: 'short' })
  if (l.ok) return t('settings.webhooks.lastOk', { when })
  return l.status
    ? t('settings.webhooks.lastStatus', { when, status: l.status })
    : t('settings.webhooks.lastNone', { when })
}
</script>

<template>
  <p class="intro">{{ t('settings.webhooks.intro') }}</p>
  <p v-if="hasSealed" class="intro sealed-note" data-testid="webhooks-sealed">
    {{ t('encryption.webhooks.note') }}
  </p>

  <p v-if="!account.account" class="intro">
    {{ t(shop.offersPlans ? 'settings.plan.signedOut' : 'settings.webhooks.signedOut') }}
    <button
      type="button"
      class="link"
      @click="router.replace({ name: 'settings', params: { section: 'profile' } })"
    >
      {{ t('settings.plan.signIn') }}
    </button>
  </p>

  <div v-else-if="!paid" class="row" data-testid="webhooks-plan">
    <div>
      <b>{{ t(shop.offersPlans ? 'settings.webhooks.cloud' : 'settings.webhooks.cloudStore') }}</b>
      <small>{{ t('settings.webhooks.cloudHint') }}</small>
    </div>
    <button
      v-if="shop.offersPlans"
      type="button"
      class="action"
      @click="router.replace({ name: 'settings', params: { section: 'plan' } })"
    >
      {{ t('settings.webhooks.seePlan') }}
    </button>
  </div>

  <template v-else>
    <section v-for="h in list" :key="h.id" class="hook" :aria-label="h.url" data-testid="webhook">
      <div class="what">
        <b class="url">{{ h.url }}</b>
        <small>
          {{ projectName(h.project) }} ·
          {{ h.events.map((e) => t(`settings.webhooks.events.${eventKey(e)}`)).join(', ') }}
        </small>
        <small>{{ delivery(h) }}</small>
        <small v-if="h.disabledReason === 'failing'" class="warn">
          {{ t('settings.webhooks.turnedOff') }}
        </small>
        <small
          v-if="tested?.id === h.id"
          :class="tested.ok ? 'ok' : 'warn'"
          role="status"
          data-testid="webhook-tested"
        >
          {{
            tested.ok
              ? t('settings.webhooks.testOk')
              : tested.status
                ? t('settings.webhooks.testStatus', { status: tested.status })
                : t('settings.webhooks.testNone')
          }}
        </small>
        <div v-if="fresh?.id === h.id" class="secret" data-testid="webhook-secret">
          <small>{{ t('settings.webhooks.secretHint') }}</small>
          <div class="copy">
            <code>{{ fresh.secret }}</code>
            <button
              type="button"
              class="icon"
              :aria-label="t('settings.webhooks.copy')"
              @click="copy"
            >
              <Check v-if="copied" :size="14" aria-hidden="true" />
              <Copy v-else :size="14" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      <div class="controls">
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="h.active"
          :aria-label="t('settings.webhooks.onFor', { url: h.url })"
          @click="setActive(h, !h.active)"
        />
        <button type="button" class="action" @click="test(h)">
          {{ t('settings.webhooks.test') }}
        </button>
        <button
          type="button"
          class="action danger"
          @click="
            ask({
              title: t('confirm.removeTitle', { name: h.url }),
              message: t('confirm.webhook'),
              action: t('confirm.remove'),
              run: () => remove(h),
            })
          "
        >
          {{ t('settings.webhooks.remove') }}
        </button>
      </div>
    </section>
    <p v-if="!list.length && !failed" class="none">{{ t('settings.webhooks.none') }}</p>
    <p v-if="failed" class="error" role="alert">{{ t('settings.webhooks.failed') }}</p>

    <h3 class="t-section-title">{{ t('settings.webhooks.add') }}</h3>
    <form class="form" @submit.prevent="add">
      <label class="field">
        {{ t('settings.webhooks.url') }}
        <input
          v-model="url"
          class="input"
          name="url"
          type="url"
          inputmode="url"
          placeholder="https://"
          autocomplete="off"
        />
      </label>
      <label class="field">
        {{ t('settings.webhooks.project') }}
        <ShiroSelect v-model="project" name="project">
          <option value="">{{ t('settings.webhooks.allProjects') }}</option>
          <option v-for="p in cloudProjects" :key="p.id" :value="p.id">{{ p.title }}</option>
        </ShiroSelect>
      </label>
      <fieldset class="events">
        <legend class="shiro-group-label">{{ t('settings.webhooks.eventsLabel') }}</legend>
        <label v-for="e in WEBHOOK_EVENTS" :key="e" class="check">
          <input type="checkbox" :checked="events.includes(e)" @change="toggle(e)" />
          {{ t(`settings.webhooks.events.${eventKey(e)}`) }}
        </label>
      </fieldset>
      <p v-if="formError" class="error" role="alert">{{ formError }}</p>
      <div>
        <button type="submit" class="action primary" :disabled="busy">
          {{ t('settings.webhooks.create') }}
        </button>
      </div>
    </form>
    <ConfirmDialog
      v-model:open="askOpen"
      :title="asking?.title ?? ''"
      :message="asking?.message"
      :action="asking?.action ?? ''"
      :cancel="asking?.cancel"
      danger
      @confirm="confirmAsk"
    />
  </template>
</template>

<style scoped>
.intro,
.none {
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.none {
  margin: 12px 0 0;
  font: var(--type-ui-body);
}
.intro + .intro {
  margin-top: 8px;
}
.row,
.hook {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 0;
}
.hook {
  align-items: flex-start;
}
.row > div:first-child,
.what {
  flex: 1;
  min-width: 0;
}
.row b,
.what b {
  display: block;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.url {
  overflow-wrap: anywhere;
}
.row small,
.what small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.what small.warn {
  color: var(--danger);
}
.what small.ok {
  color: var(--success);
}
.secret {
  margin-top: 8px;
  padding: 10px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.copy {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}
.copy code {
  flex: 1;
  min-width: 0;
  font: var(--type-ui-body);
  font-family: var(--font-mono);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.icon {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
}
.controls {
  display: flex;
  align-items: center;
  gap: 8px;
}
.form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 12px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.input {
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.events {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  border: 0;
}
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.error {
  margin: 8px 0 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.action.primary {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
.action:disabled {
  opacity: 0.5;
}
</style>
