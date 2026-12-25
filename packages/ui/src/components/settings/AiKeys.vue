<script setup lang="ts">
import {
  displayName,
  HOSTED_MODELS,
  isMeasured,
  KEY_HELP,
  KEY_PROVIDERS,
  MEDIA_PROVIDERS,
  profileOf,
  PROVIDERS,
  recommendedModels,
  SEARCH_PROVIDERS,
  type ModelRef,
  type ProviderId,
} from '@shiro/ai'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleAlert,
  KeyRound,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useAiStore } from '../../stores/ai'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import KeyDialog from './KeyDialog.vue'
import KeyField from './KeyField.vue'
import KeyStorage from './KeyStorage.vue'
import ModelModeMenu from './ModelModeMenu.vue'
import ModelRow, { contextSize, splitName } from './ModelRow.vue'
import ProviderLogo from './ProviderLogo.vue'
import MakerMark from '../world/create/MakerMark.vue'
import { byMaker, makerOf } from './makers'
import MediaModels from './MediaModels.vue'

// Settings, Hosted models (board AppSettings): the writer's own accounts, by use. Adding a key
// shows where to make one, checks it with the provider before saving, and, once a writing provider
// is connected, lists the models it brings to the rest of the app: the catalogue's picks are on,
// the rest can be added, and "Back to recommended" returns to the picks.
// A connected provider shows its key as a chip ("✓ ···· bwAA ⌄") that opens Replace and Remove:
// Replace asks for the new key in a dialog, Remove asks first in a dialog, and the models the writer
// switched on are kept for when a key comes back.
const { t, n } = useI18n()
const ai = useAiStore()
const backend = useBackend()
// One card per provider, as Local models has one per family, gathered in three parts that open
// like the parts of a book: the part's name in the book's serif, between two hairlines.
const parts: { id: 'writing' | 'media' | 'search'; list: ProviderId[] }[] = [
  { id: 'writing', list: KEY_PROVIDERS },
  { id: 'media', list: MEDIA_PROVIDERS },
  { id: 'search', list: SEARCH_PROVIDERS },
]

const editing = ref<ProviderId | null>(null)
const key = ref('')
const address = ref('')
const name = ref('')
const saving = ref(false)
const problem = ref<'refused' | 'unreachable' | null>(null)
// In a v-for, so Vue fills an array; only the row being edited has the field.
const field = ref<InstanceType<typeof KeyField>[]>([])

/**
 * The last four characters of each saved key, so the writer can tell which key is in use. They
 * come from the secrets' status when it has one, so opening this page never opens the keychain.
 */
const tails = reactive<Partial<Record<ProviderId, string>>>({})
async function loadTail(id: ProviderId) {
  if (ai.keyStatus) {
    tails[id] = ai.keyStatus.items[id]?.tail ?? undefined
    return
  }
  const k = await backend.secrets?.get(id).catch(() => null)
  tails[id] = k && k.length > 8 ? k.slice(-4) : undefined
}
/** On the web the intro says keys are forgotten; on a computer the page's foot says where they are. */
const intro = computed(() =>
  backend.kind === 'desktop' ? t('settings.ai.keys.intro') : t('settings.ai.keys.introWeb'),
)
watch(
  () => [{ ...ai.keyed }, ai.keyStatus] as const,
  ([keyed]) => {
    for (const id of Object.keys(keyed) as ProviderId[])
      if (keyed[id]) void loadTail(id)
      else tails[id] = undefined
  },
  { immediate: true },
)

/** Opens the card's form: a new key, or the custom provider's name and address. */
function edit(id: ProviderId) {
  editing.value = id
  key.value = ''
  problem.value = null
  address.value = ai.providers[id]?.baseURL ?? ''
  name.value = ai.providers[id]?.label ?? ''
  void nextTick(() => field.value[0]?.focus())
}
watch(key, () => (problem.value = null))

// ---------------------------------------------------------------- replace and remove

const replacing = ref<ProviderId | null>(null)
const removing = ref<ProviderId | null>(null)
const replaceOpen = computed({
  get: () => !!replacing.value,
  set: (o) => !o && (replacing.value = null),
})
const removeOpen = computed({
  get: () => !!removing.value,
  set: (o) => !o && (removing.value = null),
})
// The provider being replaced or removed stays named while its dialog closes.
const target = ref<ProviderId>('anthropic')
watch([replacing, removing], ([a, b]) => (a || b) && (target.value = (a || b)!))

/** "Now using the key ending …" under the card for a moment after a replace. */
const replaced = ref<ProviderId | null>(null)
let replacedTimer: ReturnType<typeof setTimeout> | undefined
function onReplaced() {
  replaced.value = target.value
  clearTimeout(replacedTimer)
  replacedTimer = setTimeout(() => (replaced.value = null), 5000)
}
onBeforeUnmount(() => clearTimeout(replacedTimer))

function providerName(id: ProviderId) {
  return id === 'custom' && ai.providers.custom?.label
    ? ai.providers.custom.label
    : PROVIDERS[id].name
}
const removeTitle = computed(() =>
  target.value === 'custom'
    ? t('settings.ai.keys.removeCustomTitle', { name: providerName('custom') })
    : t('settings.ai.keys.removeTitle', { name: providerName(target.value) }),
)
const removeText = computed(() => {
  const id = target.value
  if (id === 'custom') return t('settings.ai.keys.removeCustomText')
  const name = providerName(id)
  return tails[id]
    ? t('settings.ai.keys.removeText', { tail: tails[id], name })
    : t('settings.ai.keys.removeTextPlain', { name })
})
async function confirmRemove() {
  const id = target.value
  await ai.removeKey(id)
  if (editing.value === id) editing.value = null
}

async function save(anyway = false) {
  const id = editing.value
  if (!id) return
  const config = {
    ...(address.value.trim() ? { baseURL: address.value.trim() } : {}),
    ...(name.value.trim() ? { label: name.value.trim() } : {}),
  }
  saving.value = true
  try {
    if (key.value.trim()) {
      if (!anyway) {
        const check = await ai.checkKey(id, key.value, address.value.trim())
        if (!check.ok) {
          problem.value = check.why
          return
        }
      }
      await ai.setKey(id, key.value, config)
    } else {
      // No new key: keep the saved one and only change the address or name.
      ai.providers = { ...ai.providers, [id]: { ...ai.providers[id], ...config } }
    }
    editing.value = null
    if (PROVIDERS[id].listsModels) await ai.discover([id])
  } finally {
    saving.value = false
  }
}
function isConnected(id: ProviderId) {
  return id === 'custom' ? !!ai.providers.custom?.baseURL : !!ai.keyed[id]
}
function open(url: string) {
  if (backend.openExternal) backend.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}
function placeholder(id: ProviderId) {
  return KEY_HELP[id]?.placeholder || t('settings.ai.keys.pasteHere')
}
/** The custom provider's form edits its name and address only once it is connected. */
function asksKey(id: ProviderId) {
  return !(id === 'custom' && isConnected(id))
}

/** The models switched on before the key was removed, kept for when one comes back. */
function kept(id: ProviderId) {
  if (isConnected(id) || PROVIDERS[id].group !== 'writing') return []
  const config = ai.providers[id]
  return (config?.models ?? config?.manualModels ?? []).map((m) => ({ id: m, name: nameOf(id, m) }))
}

// ---------------------------------------------------------------- models under a key

/** Models switched in this visit stay in the list, so turning one off does not make it vanish. */
const touched = reactive<Partial<Record<ProviderId, string[]>>>({})
function listsModelsHere(id: ProviderId) {
  return PROVIDERS[id].group === 'writing' && PROVIDERS[id].listsModels && isConnected(id)
}
function rows(id: ProviderId) {
  const listed = ai.found[id] ?? []
  const on = new Set(ai.enabledModels(id))
  const recommended = recommendedModels(id, listed)
  const manual = new Set(ai.providers[id]?.manualModels)
  const keep = new Set([...recommended, ...on, ...manual, ...(touched[id] ?? [])])
  const ids = new Set([
    ...recommended,
    ...ai
      .listedModels(id)
      .map((m) => m.id)
      .filter((m) => keep.has(m)),
  ])
  return [...ids].map((m) => ({ id: m, name: nameOf(id, m), manual: manual.has(m), on: on.has(m) }))
}
/** A model's name without its maker ("OpenAI: GPT-6.1 Sol" reads "GPT-6.1 Sol"): the mark says who. */
function nameOf(id: ProviderId, modelId: string) {
  const listed = ai.found[id]?.find((m) => m.id === modelId)
  return displayName(id, listed?.name && listed.name !== modelId ? listed.name : modelId).replace(
    /^[^:/]{1,40}:\s+/,
    '',
  )
}
/** What names a model's maker, most telling first: the provider itself, else the ID's owner. */
function cluesOf(id: ProviderId, modelId: string) {
  const owner = modelId.includes('/') ? modelId.split('/')[0] : undefined
  const listed = ai.found[id]?.find((m) => m.id === modelId)?.name
  return id === 'openrouter' || id === 'custom'
    ? [owner, modelId, listed]
    : [id, owner, modelId, listed]
}
/**
 * The models under their makers (pick 1B). A provider that is its own maker (Anthropic, OpenAI,
 * Google) lists its models without a heading: the island's mark already says who made them.
 */
function grouped<T extends { id: string }>(id: ProviderId, list: T[]) {
  const groups = byMaker(list, (m) => cluesOf(id, m.id))
  const own = groups.length === 1 && groups[0]!.maker === makerOf(id)
  return groups.map((g) => ({ ...g, head: !own }))
}
// A row reads as on the other model pages: the name without the provider's own brand, its
// version quieter, then what it is for, its context and its price, from the catalogue.
function hostedOf(id: ProviderId, modelId: string) {
  const bare = modelId.replace(/^[a-z0-9-]+\//i, '')
  return HOSTED_MODELS.find((h) => h.id === bare && (id === 'openrouter' || h.provider === id))
}
function shown(id: ProviderId, modelId: string) {
  return splitName(nameOf(id, modelId), id === 'anthropic' ? /^Claude\s+/ : undefined)
}
/** Two facts on every row (pick 6A): what it is for and its context. The price is on hover. */
function facts(id: ProviderId, modelId: string) {
  const h = hostedOf(id, modelId)
  const mode = modeFact(id, modelId)
  if (!h) return mode
  const c = contextSize(h.profile.context)
  return [
    h.pick ? t(`settings.ai.keys.models.pick.${h.pick}`) : '',
    'm' in c ? t('settings.ai.models.contextM', c) : t('settings.ai.models.context', c),
    mode,
  ]
    .filter(Boolean)
    .join(' · ')
}
/**
 * How Shiro drives the model, said on its row when it is not the catalogue's own way: a model
 * that answers only, one Shiro is testing, or one Shiro tested and drives with its tools.
 */
function modeFact(id: ProviderId, modelId: string) {
  void ai.checks
  if (ai.testing.includes(`${id}:${modelId}`)) return t('settings.ai.keys.models.mode.testingShort')
  if (profileOf(id, modelId).harness === 'guided') return t('settings.ai.keys.models.mode.guided')
  return isMeasured(id, modelId) && ai.checks[`${id}:${modelId}`]?.by !== 'writer'
    ? ''
    : t('settings.ai.keys.models.mode.agent')
}
function priceOf(id: ProviderId, modelId: string) {
  const h = hostedOf(id, modelId)
  return h?.price
    ? t('settings.ai.keys.models.price', { input: n(h.price.input), output: n(h.price.output) })
    : undefined
}
function refOf(id: ProviderId, modelId: string): ModelRef {
  return { route: PROVIDERS[id].route, provider: id, modelId }
}
/** The last model switched on stays on: Shiro needs one to write with. */
function lastOn(id: ProviderId, modelId: string) {
  const on = rows(id).filter((r) => r.on)
  return on.length === 1 && on[0]!.id === modelId
}
// What moved, said once under the list: "Shiro now writes with Claude Sonnet 5.5."
const notice = ref<{ id: ProviderId; text: string } | null>(null)
function toggle(id: ProviderId, modelId: string, on: boolean) {
  if (!on && lastOn(id, modelId)) return
  touched[id] = [...new Set([...(touched[id] ?? []), modelId])]
  ai.setModelOn(id, modelId, on)
  const moved = on ? null : ai.moveMainOff(refOf(id, modelId))
  notice.value = moved ? { id, text: t('settings.ai.models.nowWrites', { name: moved }) } : null
}
function removeManual(id: ProviderId, modelId: string) {
  touched[id] = (touched[id] ?? []).filter((m) => m !== modelId)
  const moved = ai.removeManualModel(id, modelId)
  notice.value = moved ? { id, text: t('settings.ai.models.nowWrites', { name: moved }) } : null
}
function reset(id: ProviderId) {
  touched[id] = []
  ai.resetModels(id)
}

const adding = ref<ProviderId | null>(null)
const query = ref('')
const manualEntry = ref(false)
const modelId = ref('')
const modelIdFields = ref<HTMLInputElement[]>([])
function availableModels(id: ProviderId) {
  const inList = new Set(rows(id).map((r) => r.id))
  return (ai.found[id] ?? []).filter((m) => !inList.has(m.id))
}
const others = computed(() => {
  const id = adding.value
  if (!id) return []
  const q = query.value.trim().toLowerCase()
  return availableModels(id)
    .map((m) => ({ id: m.id, name: nameOf(id, m.id) }))
    .filter((m) => !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
})
function openAdd(id: ProviderId, open: boolean) {
  if (!open && adding.value !== id) return
  adding.value = open ? id : null
  query.value = ''
  modelId.value = ''
  manualEntry.value = open && !availableModels(id).length
}
function add(id: ProviderId, modelId: string) {
  toggle(id, modelId, true)
  openAdd(id, false)
}
function enterModelId() {
  manualEntry.value = true
  void nextTick(() => modelIdFields.value[0]?.focus())
}
function addManual(id: ProviderId) {
  if (!modelId.value.trim()) return
  ai.addModelById(id, modelId.value)
  notice.value = null
  openAdd(id, false)
}
</script>

<template>
  <p class="intro">{{ intro }}</p>
  <div class="shiro-islands">
    <template v-for="part in parts" :key="part.id">
      <header class="part" :data-part="part.id">
        <h2 class="part-name">{{ t(`settings.ai.keys.${part.id}`) }}</h2>
      </header>
      <section v-for="id in part.list" :key="id" class="shiro-island provider" :data-provider="id">
        <div>
          <div class="line">
            <ProviderLogo :id="id" />
            <div class="what">
              <b role="heading" aria-level="3">{{ providerName(id) }}</b>
              <small>{{ t(`settings.ai.keys.desc.${id}`) }}</small>
            </div>
            <DropdownMenuRoot v-if="isConnected(id)">
              <DropdownMenuTrigger
                class="action key-chip"
                :data-testid="`key-menu-${id}`"
                :aria-label="
                  tails[id]
                    ? t('settings.ai.keys.chip', { tail: tails[id] })
                    : t('settings.ai.keys.connected')
                "
              >
                <Check class="tick" :size="14" :stroke-width="1.8" aria-hidden="true" />
                <span v-if="tails[id]" class="tail">···· {{ tails[id] }}</span>
                <span v-else>{{ t('settings.ai.keys.connected') }}</span>
                <ChevronDown class="down" :size="14" :stroke-width="1.8" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent class="shiro-menu" align="end" :side-offset="6">
                  <DropdownMenuLabel v-if="tails[id]" class="shiro-menu-label key-menu-head">
                    {{ t('settings.ai.keys.menuHead', { tail: tails[id] }) }}
                  </DropdownMenuLabel>
                  <DropdownMenuItem
                    v-if="id === 'custom'"
                    class="shiro-menu-item with-icon"
                    @select="edit(id)"
                  >
                    <Pencil :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                      t('settings.ai.keys.editCustom')
                    }}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    class="shiro-menu-item with-icon"
                    data-testid="key-replace"
                    @select="replacing = id"
                  >
                    <KeyRound :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                      ai.keyed[id]
                        ? t('settings.ai.keys.replace')
                        : t('settings.ai.keys.addKeyItem')
                    }}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator class="shiro-menu-sep" />
                  <DropdownMenuItem
                    class="shiro-menu-item with-icon danger"
                    data-testid="key-remove"
                    @select="removing = id"
                  >
                    <Trash2 :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                      id === 'custom'
                        ? t('settings.ai.keys.removeCustom')
                        : t('settings.ai.keys.removeKey')
                    }}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
            <button v-else-if="editing !== id" type="button" class="action" @click="edit(id)">
              {{ t('settings.ai.keys.add') }}
            </button>
          </div>
          <p v-if="replaced === id && tails[id]" class="done" role="status">
            {{ t('settings.ai.keys.replaced', { tail: tails[id] }) }}
          </p>

          <form v-if="editing === id" class="form" novalidate @submit.prevent="save()">
            <ol v-if="KEY_HELP[id] && !isConnected(id)" class="steps">
              <li>
                <span class="n" aria-hidden="true">1</span>
                <a
                  :href="KEY_HELP[id]!.url"
                  class="out"
                  data-testid="key-console"
                  @click.prevent="open(KEY_HELP[id]!.url)"
                  >{{ t('settings.ai.keys.step1', { place: KEY_HELP[id]!.place })
                  }}<ArrowUpRight :size="14" :stroke-width="1.8" aria-hidden="true"
                /></a>
              </li>
              <li><span class="n" aria-hidden="true">2</span>{{ t('settings.ai.keys.step2') }}</li>
            </ol>
            <label v-if="id === 'custom'">
              <span>{{ t('settings.ai.keys.name') }}</span>
              <input v-model="name" autocomplete="off" />
            </label>
            <label v-if="id === 'custom'">
              <span>{{ t('settings.ai.keys.address') }}</span>
              <input
                v-model="address"
                type="url"
                placeholder="https://"
                autocomplete="off"
                required
              />
            </label>
            <label v-if="asksKey(id)">
              <span v-if="id === 'custom' || !KEY_HELP[id]">{{ t('settings.ai.keys.key') }}</span>
              <KeyField
                ref="field"
                v-model="key"
                :placeholder="placeholder(id)"
                :label="`${PROVIDERS[id].name} ${t('settings.ai.keys.key')}`"
                :bad="problem === 'refused'"
              />
            </label>
            <p v-if="problem" class="problem" role="alert" data-testid="key-problem">
              <CircleAlert :size="14" :stroke-width="1.8" aria-hidden="true" />
              <span>
                {{
                  problem === 'refused'
                    ? t('settings.ai.keys.refused', { name: PROVIDERS[id].name })
                    : t('settings.ai.keys.unreachable', { name: PROVIDERS[id].name })
                }}
                <a
                  v-if="problem === 'refused' && KEY_HELP[id]"
                  :href="KEY_HELP[id]!.url"
                  class="out"
                  @click.prevent="open(KEY_HELP[id]!.url)"
                  >{{ t('settings.ai.keys.copyAgain', { place: KEY_HELP[id]!.place })
                  }}<ArrowUpRight :size="14" :stroke-width="1.8" aria-hidden="true"
                /></a>
              </span>
            </p>
            <div class="buttons">
              <span class="spacer" />
              <button type="button" class="action" @click="editing = null">
                {{ t('settings.ai.keys.cancel') }}
              </button>
              <button
                v-if="problem === 'unreachable'"
                type="button"
                class="action"
                :disabled="saving"
                @click="save(true)"
              >
                {{ t('settings.ai.keys.saveAnyway') }}
              </button>
              <button
                type="submit"
                class="action primary"
                :disabled="
                  saving || (!key.trim() && id !== 'custom') || (id === 'custom' && !address.trim())
                "
              >
                {{ saving ? t('settings.ai.keys.checking') : t('settings.ai.keys.save') }}
              </button>
            </div>
          </form>

          <div v-else-if="listsModelsHere(id)" class="models" :data-testid="`models-${id}`">
            <p v-if="ai.found[id]?.length === 0 && !rows(id).length" class="none">
              {{ t('settings.ai.keys.models.none', { name: PROVIDERS[id].name }) }}
            </p>
            <template v-if="rows(id).length">
              <span class="kicker">{{ t('settings.ai.keys.models.title') }}</span>
              <template v-for="g in grouped(id, rows(id))" :key="g.key">
                <div v-if="g.head" class="maker" :data-maker="g.key">
                  <MakerMark :maker="g.maker ?? g.name" :size="14" />{{ g.name }}
                </div>
                <ModelRow
                  v-for="m in g.items"
                  :key="m.id"
                  :data-model="m.id"
                  :name="shown(id, m.id).name"
                  :version="shown(id, m.id).version"
                  :off="!m.on"
                >
                  <template v-if="facts(id, m.id)" #meta
                    ><span :title="priceOf(id, m.id)">{{ facts(id, m.id) }}</span></template
                  >
                  <template #end>
                    <ModelModeMenu :provider="id" :model-id="m.id" :name="m.name" />
                    <button
                      v-if="m.manual"
                      type="button"
                      class="icon reveal"
                      :aria-label="t('settings.ai.keys.models.removeManual')"
                      :title="t('settings.ai.keys.models.removeManual')"
                      @click="removeManual(id, m.id)"
                    >
                      <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      role="switch"
                      class="switch"
                      :aria-checked="m.on"
                      :aria-label="m.name"
                      :aria-disabled="lastOn(id, m.id) || undefined"
                      :title="lastOn(id, m.id) ? t('settings.ai.keys.models.lastOne') : undefined"
                      @click="toggle(id, m.id, !m.on)"
                    />
                  </template>
                </ModelRow>
              </template>
              <p v-if="notice?.id === id" class="notice" role="status">{{ notice.text }}</p>
            </template>
            <div class="more">
              <PopoverRoot :open="adding === id" @update:open="(o) => openAdd(id, o)">
                <PopoverTrigger class="add-ghost" :data-testid="`models-add-${id}`">
                  <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                    t('settings.ai.keys.models.add')
                  }}
                  <span v-if="availableModels(id).length" class="add-hint">{{
                    t('settings.ai.keys.models.search', {
                      n: availableModels(id).length,
                    })
                  }}</span>
                </PopoverTrigger>
                <PopoverPortal>
                  <PopoverContent
                    class="shiro-menu add-model"
                    side="bottom"
                    align="start"
                    :side-offset="6"
                    :aria-label="t('settings.ai.keys.models.add')"
                  >
                    <form v-if="manualEntry" class="add-by-id" @submit.prevent="addManual(id)">
                      <label :for="`manual-model-${id}`">{{
                        t('settings.ai.keys.models.modelId')
                      }}</label>
                      <input
                        :id="`manual-model-${id}`"
                        ref="modelIdFields"
                        v-model="modelId"
                        class="add-search"
                        autocomplete="off"
                        autocapitalize="off"
                        :spellcheck="false"
                      />
                      <button type="submit" class="action primary" :disabled="!modelId.trim()">
                        {{ t('settings.ai.keys.models.add') }}
                      </button>
                    </form>
                    <template v-else>
                      <input
                        v-model="query"
                        class="add-search"
                        :placeholder="
                          t('settings.ai.keys.models.search', {
                            n: availableModels(id).length,
                          })
                        "
                        :aria-label="t('settings.ai.keys.models.add')"
                        @keydown.enter.prevent="others[0] && add(id, others[0].id)"
                      />
                      <div class="add-list">
                        <button
                          v-for="m in others"
                          :key="m.id"
                          type="button"
                          class="add-row"
                          @click="add(id, m.id)"
                        >
                          <MakerMark :maker="cluesOf(id, m.id)[0]" :model="m.id" :size="14" />
                          {{ m.name }}
                        </button>
                        <p v-if="!others.length" class="add-none">
                          {{ t('settings.ai.keys.models.noMatch') }}
                        </p>
                      </div>
                      <button type="button" class="add-row" @click="enterModelId">
                        {{ t('settings.ai.keys.models.enterId') }}
                      </button>
                    </template>
                  </PopoverContent>
                </PopoverPortal>
              </PopoverRoot>
              <button
                v-if="ai.providers[id]?.models"
                type="button"
                class="link quiet"
                :data-testid="`models-reset-${id}`"
                @click="reset(id)"
              >
                {{ t('settings.ai.keys.models.reset') }}
              </button>
            </div>
          </div>

          <div
            v-else-if="editing !== id && kept(id).length"
            class="models off"
            :data-testid="`models-kept-${id}`"
          >
            <span class="kicker">{{ t('settings.ai.keys.models.kept') }}</span>
            <ModelRow
              v-for="m in kept(id)"
              :key="m.id"
              :data-model="m.id"
              :name="shown(id, m.id).name"
              :version="shown(id, m.id).version"
              off
            >
              <template v-if="facts(id, m.id)" #meta>{{ facts(id, m.id) }}</template>
              <template #end>
                <button
                  type="button"
                  role="switch"
                  class="switch"
                  aria-checked="true"
                  :aria-label="m.name"
                  disabled
                />
              </template>
            </ModelRow>
          </div>
          <MediaModels
            v-if="
              (id === 'replicate' || id === 'fal' || id === 'siray') &&
              isConnected(id) &&
              editing !== id
            "
            :provider="id"
          />
        </div>
      </section>
    </template>
    <KeyStorage />
    <KeyDialog
      :id="target"
      v-model:open="replaceOpen"
      :name="providerName(target)"
      :tail="tails[target]"
      :replacing="!!ai.keyed[target]"
      @saved="onReplaced"
    />
    <ConfirmDialog
      v-model:open="removeOpen"
      :title="removeTitle"
      :message="removeText"
      :action="
        target === 'custom' ? t('settings.ai.keys.removeCustom') : t('settings.ai.keys.removeKey')
      "
      :cancel="target === 'custom' ? t('settings.ai.keys.keep') : t('settings.ai.keys.keepKey')"
      danger
      @confirm="confirmRemove"
    />
  </div>
</template>

<style scoped>
.intro {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* A part opens like a part of a book: its name in the serif, a hairline on each side. */
.part {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 22px 0 8px;
}
.part:first-child {
  padding-top: 6px;
}
.part::before,
.part::after {
  flex: 1;
  height: 1px;
  background: var(--line);
  content: '';
}
.part-name {
  margin: 0;
  font: var(--type-card-title);
  font-weight: 600;
  color: var(--ink);
  text-align: center;
}
/* A card holds one provider: its line alone reads evenly, its models sit under the line. */
.shiro-island.provider {
  padding: 14px 18px;
}
.shiro-island.provider:has(.models, .form, .done) {
  padding-bottom: 12px;
}
.line {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--ink-muted);
}
.what {
  flex: 1;
  min-width: 0;
}
.what b {
  display: block;
  font: var(--type-ui-body);
  color: var(--ink);
}
.what small {
  font: var(--type-ui-meta);
}
.action.primary {
  background: var(--ink);
  color: var(--on-ink);
}
.key-chip {
  gap: 6px;
  padding: 0 8px 0 10px;
}
.key-chip .tick {
  color: var(--success);
}
.key-chip .tail {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 12px;
  font-weight: 500;
}
.key-chip .down {
  color: var(--ink-faint);
}
.done {
  margin: 4px 0 0 28px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 0 4px 28px;
}
.steps {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 0 4px;
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.steps li {
  display: flex;
  align-items: center;
  gap: 8px;
}
.steps .n {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-meta);
}
.out {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--ink);
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
}
.out:hover {
  text-decoration-color: currentColor;
}
.form label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.form input {
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.problem {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
.problem svg {
  flex: none;
  margin-top: 2px;
}
.problem .out {
  color: inherit;
}
.buttons {
  display: flex;
  gap: 6px;
}
.spacer {
  flex: 1;
}
.models {
  display: flex;
  flex-direction: column;
  padding: 8px 0 0;
}
/* Rows put their names under the provider's name; the lines around them start there too. */
.kicker,
.none,
.notice,
.more {
  margin-left: 28px;
}
.kicker {
  padding: 4px 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* A maker's heading (pick 1B): its mark in the rows' lead column, its name where theirs start. */
.maker {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr);
  column-gap: 12px;
  align-items: center;
  padding: 12px 0 0;
  font: var(--type-ui-label);
  color: var(--ink);
}
.maker > :first-child {
  justify-self: center;
}
.none {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.notice {
  margin-top: 2px;
  margin-bottom: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.more {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 6px 0 0;
}
/* Add a model, as a row still to fill: the same height as a model, drawn in dashes. */
.add-ghost {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: 40px;
  padding: 0 12px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
  transition:
    color var(--dur-slide) var(--ease),
    border-color var(--dur-slide) var(--ease);
}
.add-ghost:hover,
.add-ghost[data-state='open'] {
  border-color: var(--line-control);
  color: var(--ink);
}
.add-hint {
  margin-left: auto;
  overflow: hidden;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink);
  cursor: pointer;
}
.link.quiet {
  color: var(--ink-muted);
}
.link:hover:not(:disabled) {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.link:disabled {
  color: var(--ink-faint);
  cursor: default;
}
</style>

<style>
.key-menu-head {
  font: var(--type-ui-meta);
}
.add-model {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 280px;
  max-height: 320px;
  padding: 6px;
}
.add-model .add-search {
  min-width: 0;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-sm);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.add-model .add-by-id {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 2px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.add-by-id .action {
  align-self: end;
}
.add-model .add-list {
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}
.add-model .add-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.add-model .add-row:hover,
.add-model .add-row:focus-visible {
  background: var(--hover);
}
.add-model .add-none {
  margin: 0;
  padding: 6px 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
