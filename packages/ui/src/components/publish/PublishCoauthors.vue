<script setup lang="ts">
import {
  liveEditingOn,
  isSeat,
  MAX_COAUTHORS,
  MAX_READERS,
  type ProjectInvite,
  type BinderNode,
  type ChapterRoles,
  type ProjectMember,
  type RoleChange,
} from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useAccountStore } from '../../stores/account'
import { useAppStoreStore } from '../../stores/appStore'
import { useBlocksStore } from '../../stores/blocks'
import { useWorkspaceStore } from '../../stores/workspace'
import RolePicker from './RolePicker.vue'
import { useConfirm } from '../../composables/useConfirm'
import ConfirmDialog from '../base/ConfirmDialog.vue'

// Publish › Co-authors (spec section 12): a cloud project's owner invites people by email with a
// role (viewer, commenter, editor or co-author), for the book and per chapter, and changes roles
// and pending invites here. Viewers and commenters can be invited on any plan; editors and
// co-authors come with Shiro Cloud. Everyone invited needs only a free account. Local projects
// move to the cloud first.
const { t, d } = useI18n()
const { asking, askOpen, ask, confirmAsk } = useConfirm()
const backend = useBackend()
const shop = useAppStoreStore()
const account = useAccountStore()
const blocks = useBlocksStore()
const workspace = useWorkspaceStore()
const router = useRouter()

const id = computed(() => workspace.currentId)
const inCloud = computed(() => workspace.current?.storage === 'cloud')
/** An end-to-end encrypted book is the writer's alone (docs/sync/e2e.md): nobody to invite. */
const sealed = computed(() => !!workspace.current?.e2e)
const owner = computed(() => !!id.value && backend.cloud?.role(id.value) === 'owner')
const myRole = computed(() => (id.value ? (backend.cloud?.access(id.value) ?? null) : null))
const paid = computed(() => !!account.account && account.account.plan !== 'free')
/** Live editing for the project (docs/coediting/README.md): the owner turns it off or on. */
const liveOn = computed(() => {
  void workspace.version
  return liveEditingOn(workspace.vault?.project)
})
async function toggleLive() {
  if (!owner.value) return
  await workspace.vault?.saveProject({ liveEditing: !liveOn.value })
  workspace.touch()
}

const members = ref<ProjectMember[]>([])
const invites = ref<ProjectInvite[]>([])
const failed = ref(false)
const email = ref('')
const error = ref<string | null>(null)
const sent = ref<string | null>(null)
const busy = ref(false)
const role = ref<RoleChange>({ role: 'coauthor' })
const changed = ref<string | null>(null)
watch(
  paid,
  (p) => {
    if (!p && isSeat(role.value)) role.value = { role: 'commenter' }
  },
  { immediate: true },
)

async function load() {
  const a = backend.cloud?.api
  if (!a || !id.value || !inCloud.value || sealed.value || !account.account) return
  failed.value = false
  try {
    const r = await a.members(id.value)
    members.value = r.members
    invites.value = r.invites
  } catch {
    failed.value = true
  }
}
watch([id, inCloud, () => account.account?.id], () => void load(), { immediate: true })

/** Whether the role being invited has no room left: seats and readers are counted apart. */
const full = computed(() => {
  const seat = isSeat(role.value)
  const taken = [...members.value.filter((m) => m.role !== 'owner'), ...invites.value].filter(
    (x) => isSeat({ role: x.role, chapters: x.chapters }) === seat,
  ).length
  return taken >= (seat ? MAX_COAUTHORS : MAX_READERS)
})
const errorOf = (e: unknown) => {
  const code = (e as { code?: string }).code
  return t(
    `publish.coauthors.errors.${['self', 'member', 'limit', 'plan', 'unconfirmed', 'blocked'].includes(code ?? '') ? code : 'failed'}`,
  )
}

async function invite() {
  const a = backend.cloud?.api
  if (!a || !id.value) return
  error.value = null
  sent.value = null
  const to = email.value.trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    error.value = t('publish.coauthors.badEmail')
    return
  }
  busy.value = true
  try {
    await backend.cloud?.flush(id.value)
    const inv = await a.invite(id.value, to, role.value)
    invites.value = [...invites.value.filter((i) => i.id !== inv.id), inv]
    sent.value = inv.email
    email.value = ''
  } catch (e) {
    error.value = errorOf(e)
  } finally {
    busy.value = false
  }
}

/**
 * The owner changes someone's role, or what a pending invite offers. A chapter given its id just
 * now reaches Shiro Cloud first: the server finds the chapter by it.
 */
async function setRole(m: ProjectMember, r: RoleChange) {
  const a = backend.cloud?.api
  if (!a || !id.value) return
  error.value = null
  try {
    await backend.cloud?.flush(id.value)
    const made = await a.setRole(id.value, m.id, r)
    members.value = members.value.map((x) => (x.id === m.id ? made : x))
    changed.value = m.name || m.email
  } catch (e) {
    error.value = errorOf(e)
  }
}
async function setInviteRole(i: ProjectInvite, r: RoleChange) {
  const a = backend.cloud?.api
  if (!a || !id.value) return
  error.value = null
  try {
    await backend.cloud?.flush(id.value)
    const made = await a.setInviteRole(id.value, i.id, r)
    invites.value = invites.value.map((x) => (x.id === i.id ? made : x))
    changed.value = i.email
  } catch (e) {
    error.value = errorOf(e)
  }
}
const asChange = (x: ProjectMember | ProjectInvite): RoleChange => ({
  role: x.role === 'owner' ? 'coauthor' : x.role,
  ...(x.chapters ? { chapters: x.chapters } : {}),
})
/** Chapter roles with the chapters' titles; a chapter since deleted is left out. */
const titles = computed(() => {
  void workspace.version
  const out = new Map<string, string>()
  const walk = (n: BinderNode) => {
    if (n.kind !== 'folder') return
    if (n.folderId) out.set(n.folderId, n.title)
    n.children.forEach(walk)
  }
  if (workspace.vault) walk(workspace.vault.manuscript)
  return out
})
const named = (chapters?: ChapterRoles) =>
  Object.entries(chapters ?? {}).flatMap(([c, role]) =>
    titles.value.has(c) ? [{ id: c, title: titles.value.get(c)!, role }] : [],
  )

async function withdraw(i: ProjectInvite) {
  if (!id.value) return
  await backend.cloud?.api
    .revokeInvite(id.value, i.id)
    .then(() => (invites.value = invites.value.filter((x) => x.id !== i.id)))
    .catch(() => (failed.value = true))
}

function remove(m: ProjectMember) {
  ask({
    title: t('confirm.removeTitle', { name: m.name || m.email }),
    message: t('confirm.coauthor', { name: m.name || m.email }),
    action: t('confirm.remove'),
    run: () => removeNow(m),
  })
}
async function removeNow(m: ProjectMember) {
  if (!id.value) return
  await backend.cloud?.api
    .removeMember(id.value, m.id)
    .then(() => (members.value = members.value.filter((x) => x.id !== m.id)))
    .catch(() => (failed.value = true))
}

/** The owner's project loses them; in anyone else's they stay, and this app hides them. */
function block(m: ProjectMember) {
  if (!id.value) return
  blocks.ask({
    name: m.name || m.email,
    who: { project: id.value, member: m.id },
    after: load,
  })
}

const leaving = ref(false)
async function leave() {
  try {
    await account.leaveProject()
    await router.replace({ name: 'home' })
  } catch {
    failed.value = true
  }
}

const go = (section: string) =>
  router.replace({ query: { ...router.currentRoute.value.query, section } })
</script>

<template>
  <section class="pub" :aria-label="t('publish.sections.coauthors')">
    <p class="lede">{{ t('publish.coauthors.lede') }}</p>

    <div v-if="!inCloud" class="row">
      <div class="what">
        <b>{{ t('publish.coauthors.needsCloud') }}</b>
        <small>{{ t('publish.coauthors.needsCloudHint') }}</small>
      </div>
      <button type="button" class="shiro-button" @click="go('storage')">
        {{ t('publish.sections.storage') }}
      </button>
    </div>

    <div v-else-if="sealed" class="row" data-testid="coauthors-sealed">
      <div class="what">
        <b>{{ t('encryption.coauthors.note') }}</b>
        <small>{{ t('encryption.coauthors.hint') }}</small>
      </div>
      <button type="button" class="shiro-button" @click="go('storage')">
        {{ t('publish.sections.storage') }}
      </button>
    </div>

    <div v-else class="shiro-islands">
      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('publish.coauthors.people') }}</h3>
        <div v-for="m in members" :key="m.id" class="row" data-testid="member">
          <div class="what">
            <b>{{ m.name || m.email }}</b>
            <small>
              {{ m.email }} · {{ t(`roles.names.${m.role}`) }}
              <template v-if="blocks.isMember(m.id)"> · {{ t('blocking.blocked') }}</template>
              <template v-for="c in named(m.chapters)" :key="c.id">
                · {{ c.title }}: {{ t(`roles.names.${c.role}`) }}
              </template>
            </small>
          </div>
          <RolePicker
            v-if="owner && m.role !== 'owner'"
            :model-value="asChange(m)"
            :name="m.name || m.email"
            :seats="paid"
            @update:model-value="(r: RoleChange) => setRole(m, r)"
          />
          <button
            v-if="owner && m.role !== 'owner'"
            type="button"
            class="shiro-button"
            @click="remove(m)"
          >
            {{ t('publish.coauthors.remove') }}
          </button>
          <button
            v-if="m.id !== account.account?.id && !blocks.isMember(m.id)"
            type="button"
            class="shiro-button"
            :aria-label="t('blocking.blockName', { name: m.name || m.email })"
            data-testid="member-block"
            @click="block(m)"
          >
            {{ t('blocking.block') }}
          </button>
        </div>
        <div class="row">
          <div class="what">
            <b>{{ owner ? t('live.setting') : t('live.settingFor') }}</b>
            <small>{{ t('live.settingHint') }}</small>
          </div>
          <button
            type="button"
            role="switch"
            class="switch"
            data-testid="live-editing"
            :aria-checked="liveOn"
            :aria-label="t('live.setting')"
            :disabled="!owner"
            @click="toggleLive"
          />
        </div>
        <p v-if="failed" class="err" role="alert">{{ t('publish.coauthors.errors.failed') }}</p>
        <p v-if="changed" class="note" role="status">
          {{ t('publish.coauthors.saved', { name: changed }) }}
        </p>
      </section>

      <template v-if="owner">
        <section class="shiro-island">
          <h3 class="t-section-title">{{ t('publish.coauthors.invite') }}</h3>
          <div v-if="!paid" class="row">
            <div class="what">
              <b>{{ t(`publish.coauthors.errors.${shop.offersPlans ? 'plan' : 'planStore'}`) }}</b>
              <small>{{
                t(
                  shop.offersPlans
                    ? 'publish.coauthors.planHint'
                    : 'publish.coauthors.planHintStore',
                )
              }}</small>
            </div>
            <button
              v-if="shop.offersPlans"
              type="button"
              class="shiro-button"
              @click="router.push({ name: 'settings', params: { section: 'plan' } })"
            >
              {{ t('publish.review.seePlans') }}
            </button>
          </div>
          <form class="invite" @submit.prevent="invite">
            <label class="field">
              {{ t('publish.coauthors.email') }}
              <input
                v-model="email"
                type="email"
                name="email"
                autocomplete="off"
                :disabled="full"
                :placeholder="t('publish.coauthors.emailHint')"
              />
            </label>
            <RolePicker v-model="role" :seats="paid" />
            <button type="submit" class="shiro-button primary" :disabled="busy || full">
              {{ t('publish.coauthors.send') }}
            </button>
          </form>
          <small v-if="full" class="note">{{
            t('publish.coauthors.full', { n: MAX_COAUTHORS, m: MAX_READERS })
          }}</small>
          <p v-if="error" class="err" role="alert">{{ error }}</p>
          <p v-if="sent" class="note" role="status">
            {{ t('publish.coauthors.sent', { email: sent }) }}
          </p>
        </section>

        <section v-if="invites.length" class="shiro-island">
          <h3 class="t-section-title">{{ t('publish.coauthors.pending') }}</h3>
          <div v-for="i in invites" :key="i.id" class="row" data-testid="pending-invite">
            <div class="what">
              <b>{{ i.email }}</b>
              <small>{{
                t('publish.coauthors.until', { date: d(new Date(i.expiresAt), 'short') })
              }}</small>
            </div>
            <RolePicker
              :model-value="asChange(i)"
              :name="i.email"
              :seats="paid"
              @update:model-value="(r: RoleChange) => setInviteRole(i, r)"
            />
            <button type="button" class="shiro-button" @click="withdraw(i)">
              {{ t('publish.coauthors.withdraw') }}
            </button>
          </div>
        </section>
      </template>

      <section v-else class="shiro-island">
        <h3 class="t-section-title">{{ t('publish.coauthors.leaveTitle') }}</h3>
        <div v-if="myRole" class="row" data-testid="my-role">
          <div class="what">
            <b>{{ t('publish.coauthors.yourRole') }}: {{ t(`roles.names.${myRole.role}`) }}</b>
            <small>
              <template v-if="myRole.role !== 'owner'">{{
                t(`roles.hints.${myRole.role}`)
              }}</template>
              <template v-for="c in named(myRole.chapters)" :key="c.id">
                · {{ c.title }}: {{ t(`roles.names.${c.role}`) }}
              </template>
            </small>
          </div>
        </div>
        <div class="row">
          <div class="what">
            <b>{{ t('publish.coauthors.leave') }}</b>
            <small>{{ t('publish.coauthors.leaveHint') }}</small>
          </div>
          <button
            v-if="!leaving"
            type="button"
            class="shiro-button"
            data-testid="leave"
            @click="leaving = true"
          >
            {{ t('publish.coauthors.leave') }}
          </button>
          <template v-else>
            <button type="button" class="shiro-button" @click="leaving = false">
              {{ t('scene.cancel') }}
            </button>
            <button type="button" class="shiro-button danger" @click="leave">
              {{ t('publish.coauthors.leaveConfirm') }}
            </button>
          </template>
        </div>
      </section>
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

<style scoped src="./publish.css"></style>
<style scoped>
.invite {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
}
.row :deep(.roles) {
  flex: 0 1 260px;
}
.invite {
  margin-bottom: 6px;
}
.invite .field {
  flex: 1;
  margin-bottom: 0;
}
.invite .shiro-button {
  margin-bottom: 1px;
}
.err {
  margin: 8px 0 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.note {
  display: block;
  margin: 8px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.shiro-button.danger {
  color: var(--danger);
}
</style>
