<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  BUILTIN_STYLES,
  formatMoney,
  type BookStructure,
  type FolderPlan,
  type GalleryReportReason,
  type ListingHistoryEntry,
  type Structure,
  type Template,
} from '@shiro/core'
import { pluginLayers } from '@shiro/sdk'
import { ChevronLeft } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { sampleFamily, useFontSamples } from '../../compile/font-samples'
import { DICTIONARIES, kbOf } from '../../dictionaries/store'
import type { ExtraAction, Scope } from '../../extras/actions'
import { shareLines, subtemplateLines, type ExtraItem } from '../../extras/catalogue'
import { say } from '../../focus/collection'
import { sizeOf } from '../../focus/gallery'
import { useBlocksStore } from '../../stores/blocks'
import { useExtrasStore } from '../../stores/extras'
import { useFocusStore } from '../../stores/focus'
import { usePluginsStore } from '../../stores/plugins'
import { usePublishStore } from '../../stores/publish'
import { useStructuresStore } from '../../stores/structures'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import SignInPanel from '../settings/SignInPanel.vue'
import StructureArt from '../structures/StructureArt.vue'
import ExtrasCover from './ExtrasCover.vue'

// An item's page in Extras: a preview, what is inside, its size, languages, version and
// changelog, the source and Report a problem for community items, and the main action.
const props = defineProps<{
  item: ExtraItem
  actions: ExtraAction[]
  busy?: string
  failed?: string
  scoped: boolean
  /** Buy was pressed signed out: the sign-in opens here, and checkout follows it. */
  signIn?: boolean
  /** A nook with something to show: Try it now opens it behind a scratch page. */
  tryable?: boolean
}>()
const scope = defineModel<Scope>('scope', { required: true })
const emit = defineEmits<{ back: []; try: [] }>()
const { t, locale, d } = useI18n()
const backend = useBackend()
const cloud = backend.cloud ?? null
const extras = useExtrasStore()
const blocks = useBlocksStore()
const workspace = useWorkspaceStore()

const lang = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(
  () => workspace.vault?.project.language ?? langOf(locale.value),
)
/** What it costs once, in the writer's currency; never on a phone store build (D10). */
const price = computed(() => {
  const o = props.item.offer
  if (!o || o.included || props.item.owned || backend.store) return null
  return t('extras.once', {
    price: formatMoney(o.prices[extras.currency], extras.currency, extras.locale),
  })
})

const split = (id: string) => {
  const [kind, ...rest] = id.split(':')
  return [kind!, rest.join(':')] as const
}

// ---------------------------------------------------------------- what it is

const retreat = computed(() => {
  if (props.item.kind !== 'retreat') return null
  const local = useFocusStore().collections.find((c) => c.id === props.item.id)
  const online = props.item.listing ? extras.retreats[props.item.listing.id] : undefined
  return {
    collection: local ?? online?.collection ?? null,
    bytes: online ? sizeOf(online.files) : null,
  }
})

const template = computed<Template | null>(() => {
  if (props.item.kind !== 'template' || !props.item.installed) return null
  const [kind, id] = split(props.item.id)
  const tpl = useTemplatesStore()
  const all: Template[] = [
    ...tpl.available,
    ...tpl.forNewProject(lang.value).projects,
    ...tpl.forNewProject(lang.value).items,
  ]
  return all.find((x) => x.kind === kind && x.id === id) ?? null
})
const outline = (folders: FolderPlan[], depth = 0): { text: string; depth: number }[] =>
  folders.flatMap((f) => [
    { text: f.title, depth },
    ...outline(f.folders, depth + 1),
    ...f.scenes.map((s) => ({ text: s.title, depth: depth + 1 })),
  ])
const lines = computed(() => {
  const x = template.value
  if (!x) return []
  if (x.kind === 'book')
    return [
      ...outline(x.binder?.folders ?? []).slice(0, 24),
      ...(x.binder?.notes ?? []).map((n) => ({ text: n.title, depth: 0 })),
    ]
  if (x.kind === 'entry') return x.fields.map((f) => ({ text: `${f.key}: ${f.prompt}`, depth: 0 }))
  // A text template: its headings, and the questions under them (blockquotes in the file).
  const out: { text: string; depth: number }[] = []
  for (const raw of x.body.split('\n')) {
    const l = raw.trim()
    const h = /^#{1,6}\s+(.*)$/.exec(l)
    const q = /^>\s*(.*)$/.exec(l) ?? /^%%\?\s*(.*?)\s*%%$/.exec(l)
    if (h) out.push({ text: h[1]!, depth: 0 })
    else if (q && q[1]) out.push({ text: q[1], depth: 1 })
  }
  return out.slice(0, 24)
})
/** A book template's subtemplates, by kind (docs/templates/README.md, “In the gallery”). */
const subtemplates = computed(() =>
  subtemplateLines(props.item.subtemplates ?? undefined, locale.value),
)
/** What else a book template's listing brings: cast, notes, kinds, styles, editions (4.6). */
const brings = computed(() => shareLines(props.item.listing?.brings, locale.value))

const structure = computed<Structure | null>(() => {
  if (props.item.kind !== 'structure' || !props.item.installed) return null
  const [kind, id] = split(props.item.id)
  const st = useStructuresStore()
  const tpl = useTemplatesStore()
  const all: Structure[] = workspace.vault
    ? st.available
    : [
        ...tpl.structuresForNewProject(lang.value).books,
        ...tpl.structuresForNewProject(lang.value).scenes,
      ]
  return all.find((s) => s.kind === kind && s.id === id) ?? null
})

const style = computed(() => {
  if (props.item.kind !== 'style') return null
  return (
    BUILTIN_STYLES.find((s) => s.id === props.item.id) ??
    (workspace.vault
      ? usePublishStore().styles.find((s) => s.style.id === props.item.id)?.style
      : null) ??
    null
  )
})
watch(
  style,
  (s) => {
    if (s) useFontSamples()
  },
  { immediate: true },
)

const plugin = computed(() =>
  props.item.kind === 'plugin' || props.item.listing?.pluginId
    ? (usePluginsStore().installed.find(
        (p) => p.manifest.id === (props.item.listing?.pluginId ?? props.item.id),
      ) ?? null)
    : null,
)
const permissions = computed(() => {
  const list = plugin.value?.manifest.permissions ?? props.item.listing?.permissions ?? []
  return props.item.kind === 'plugin' || props.item.listing?.type === 'plugin'
    ? list.length
      ? list.map((p) => t(`settings.plugins.permissions.${p}`))
      : [t('settings.plugins.noPermission')]
    : []
})
const layers = computed(() =>
  plugin.value
    ? pluginLayers(plugin.value.manifest).map((l) => t(`settings.plugins.layers.${l}`))
    : (props.item.listing?.categories ?? [])
        .filter((c) => !c.startsWith('template-'))
        .map((c) => t(`settings.plugins.categories.${c}`)),
)

const dictionary = computed(() =>
  props.item.kind === 'dictionary' ? DICTIONARIES.find((x) => x.id === props.item.id) : null,
)

const size = computed(() => {
  if (dictionary.value) return t('extras.sizeKb', { n: kbOf(dictionary.value) })
  const b = retreat.value?.bytes
  return b ? t('extras.sizeMb', { n: Math.max(1, Math.round(b / 1024 / 1024)) }) : null
})
const languages = computed(() => props.item.languages.map((l) => t(`languages.${l}`)).join(', '))

// ---------------------------------------------------------------- versions and reports

const history = ref<ListingHistoryEntry[]>([])
watch(
  () => props.item.listing?.id,
  async (id) => {
    history.value = []
    if (!id || !cloud?.state.account || !cloud.reachable) return
    history.value = await cloud.api.listingHistory(id).catch(() => [])
  },
  { immediate: true },
)
const REASONS: GalleryReportReason[] = ['broken', 'harmful', 'copyright', 'other']
const reporting = ref(false)
const reported = ref(false)
const reportable = computed(
  () =>
    props.item.maker !== null &&
    !!props.item.listing &&
    !!cloud?.state.account &&
    !props.item.listing.mine,
)
async function report(reason: GalleryReportReason) {
  if (!cloud || !props.item.listing) return
  await cloud.api.reportSkill(props.item.listing.id, reason, '').catch(() => {})
  reported.value = true
  reporting.value = false
}
/** Blocking its author: their items leave the shelves, this one with them. */
function block() {
  if (!props.item.listing) return
  blocks.ask({
    name: props.item.maker || props.item.title,
    who: { listing: props.item.listing.id },
    after: async () => {
      emit('back')
      await extras.load(true)
    },
  })
}
</script>

<template>
  <article class="extras-detail" data-testid="extras-detail" :aria-label="item.title">
    <div class="head">
      <button
        type="button"
        class="back"
        :aria-label="t('extras.back')"
        :title="t('extras.back')"
        data-testid="extras-back"
        @click="emit('back')"
      >
        <ChevronLeft :size="16" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <h3 class="title">{{ item.title }}</h3>
    </div>

    <div class="body">
      <div class="preview">
        <!-- A retreat: its still, and what is inside. -->
        <ExtrasCover v-if="!structure && !style" :item="item" class="cover" />
        <StructureArt
          v-else-if="structure && structure.kind === 'book'"
          :structure="structure as BookStructure"
          class="art"
        />
        <div v-else-if="style" class="style-sample">
          <p class="sample-head" :style="{ fontFamily: sampleFamily(style.fonts.heading) }">
            {{ t('extras.styleSample.heading') }}
          </p>
          <p class="sample-body" :style="{ fontFamily: sampleFamily(style.fonts.body) }">
            {{ t('extras.styleSample.body') }}
          </p>
        </div>
      </div>

      <div class="about">
        <p v-if="item.description" class="desc">{{ item.description }}</p>
        <p class="meta">
          {{
            item.maker === null
              ? t('extras.byShiro')
              : t('extras.by', { name: item.maker || t('extras.aWriter') })
          }}
          <template v-if="item.maker !== null"> · {{ t('extras.community') }}</template>
          <template v-if="size"> · {{ size }}</template>
          <template v-if="languages"> · {{ languages }}</template>
          <template v-if="item.listing">
            · {{ t('extras.version', { n: item.listing.version }) }}</template
          >
        </p>
        <p v-if="item.ai" class="ai-note">{{ t('extras.aiNote') }}</p>
        <p v-if="item.offer" class="offer" data-testid="extras-offer">
          <strong v-if="item.owned">{{ t('extras.yours') }}</strong>
          <strong v-else-if="price">{{ price }}</strong>
          <strong v-else-if="item.offer.included && !backend.store">{{
            t('extras.inCloud')
          }}</strong>
          <span v-if="item.kind === 'retreat' && !item.owned && item.offer.freePart">
            {{ t('extras.freePart') }}
          </span>
        </p>
        <p v-if="item.offer && item.maker === null && item.credits" class="people">
          {{ t('extras.madeByPeople') }}
        </p>
        <p v-if="item.offer && !item.owned && price" class="people" data-testid="extras-refund">
          {{ t('extras.refund') }}
        </p>
        <p
          v-if="item.offer?.included && !item.owned && !backend.store"
          class="people"
          data-testid="extras-in-cloud"
        >
          {{ t('extras.inCloudNote') }}
        </p>

        <div class="do">
          <p
            v-if="scoped"
            class="scope shiro-segmented small"
            role="radiogroup"
            :aria-label="t('extras.where')"
          >
            <button
              v-for="s in ['project', 'all'] as const"
              :key="s"
              type="button"
              role="radio"
              :aria-checked="scope === s"
              :data-testid="`extras-scope-${s}`"
              @click="scope = s"
            >
              {{ t(`extras.scope.${s}`) }}
            </button>
          </p>
          <span v-if="busy" class="busy" role="status">{{ busy }}</span>
          <template v-else>
            <template v-for="a in actions" :key="a.id">
              <span v-if="a.done" class="state" :data-testid="`extras-state-${a.id}`">{{
                a.label
              }}</span>
              <button
                v-else
                type="button"
                class="shiro-button"
                :class="{ primary: a.primary }"
                :disabled="!!a.blocked"
                :title="a.blocked"
                :data-testid="`extras-action-${a.id}`"
                @click="a.run?.()"
              >
                {{ a.label }}
              </button>
              <small v-if="a.blocked" class="why">{{ a.blocked }}</small>
            </template>
            <!-- A nook can be tried on a page first (7A): nothing is added or saved. -->
            <button
              v-if="tryable"
              type="button"
              class="shiro-button quiet"
              data-testid="extras-try"
              @click="emit('try')"
            >
              {{ t('extras.window.try') }}
            </button>
          </template>
          <p v-if="failed" class="err" role="alert">{{ failed }}</p>
        </div>
        <div v-if="signIn" class="door" data-testid="extras-buy-sign-in">
          <SignInPanel :title="t('extras.signInToBuy')" />
        </div>
        <p v-if="scoped && workspace.current?.storage === 'cloud'" class="note">
          {{ t('extras.coauthorsGet') }}
        </p>
      </div>
    </div>

    <!-- What is inside -->
    <section v-if="retreat?.collection" class="inside">
      <h4 class="t-section-title">{{ t('extras.backdrops', retreat.collection.scenes.length) }}</h4>
      <ul>
        <li v-for="s in retreat.collection.scenes" :key="s.id">{{ say(s.name, locale) }}</li>
      </ul>
      <template v-if="retreat.collection.music.length">
        <h4 class="t-section-title">{{ t('extras.tracks', retreat.collection.music.length) }}</h4>
        <ul>
          <li v-for="m in retreat.collection.music" :key="m.id">{{ say(m.title, locale) }}</li>
        </ul>
      </template>
    </section>
    <section v-if="subtemplates.length" class="inside" data-testid="extras-subtemplates">
      <h4 class="t-section-title">{{ t('extras.subtemplates.title') }}</h4>
      <template v-for="s in subtemplates" :key="s.list">
        <p class="sub-kind">{{ t(`extras.subtemplates.${s.list}`, s.names.length) }}</p>
        <ul>
          <li v-for="n in s.names" :key="n">{{ n }}</li>
        </ul>
      </template>
    </section>
    <section v-if="brings.length" class="inside" data-testid="extras-brings">
      <h4 class="t-section-title">{{ t('templates.share.brings') }}</h4>
      <template v-for="s in brings" :key="s.list">
        <p class="sub-kind">{{ t(`templates.share.lists.${s.list}`) }}</p>
        <ul>
          <li v-for="n in s.names" :key="n">{{ n }}</li>
        </ul>
      </template>
    </section>
    <section v-if="lines.length" class="inside">
      <h4 class="t-section-title">{{ t(`extras.outline.${template?.kind}`) }}</h4>
      <ul class="outline">
        <li v-for="(l, i) in lines" :key="i" :style="{ paddingLeft: `${l.depth * 16}px` }">
          {{ l.text }}
        </li>
      </ul>
    </section>
    <section v-if="structure" class="inside">
      <h4 class="t-section-title">
        {{ structure.kind === 'book' ? t('extras.beats') : t('extras.slots') }}
      </h4>
      <ul>
        <template v-if="structure.kind === 'book'">
          <li v-for="b in structure.beats" :key="b.name">{{ b.name }} · {{ b.at }}%</li>
        </template>
        <template v-else>
          <li v-for="s in structure.slots" :key="s.name">{{ s.name }}</li>
        </template>
      </ul>
    </section>
    <section v-if="layers.length || permissions.length" class="inside">
      <template v-if="layers.length">
        <h4 class="t-section-title">{{ t('extras.adds') }}</h4>
        <p>{{ layers.join(', ') }}</p>
      </template>
      <template v-if="permissions.length">
        <h4 class="t-section-title">{{ t('extras.asks') }}</h4>
        <ul>
          <li v-for="p in permissions" :key="p">{{ p }}</li>
        </ul>
      </template>
    </section>
    <section v-if="dictionary" class="inside">
      <p>{{ dictionary.package }} {{ dictionary.version }} · {{ dictionary.license }}</p>
    </section>
    <section v-if="history.length" class="inside">
      <h4 class="t-section-title">{{ t('extras.changes') }}</h4>
      <ul>
        <li v-for="h in history.slice(0, 5)" :key="h.version">
          {{ t('extras.version', { n: h.semver ?? h.version }) }} · {{ d(new Date(h.at), 'short') }}
          <template v-if="h.changelog"> · {{ h.changelog }}</template>
        </li>
      </ul>
    </section>

    <footer v-if="item.listing && item.maker !== null" class="foot">
      <a
        v-if="item.listing.repository"
        class="link"
        :href="item.listing.repository"
        target="_blank"
        rel="noopener"
      >
        {{ t('extras.source') }}
      </a>
      <template v-if="reportable">
        <span v-if="reported" class="state" role="status">{{ t('focus.gallery.reported') }}</span>
        <button
          v-else-if="!reporting"
          type="button"
          class="link"
          data-testid="extras-report"
          @click="reporting = true"
        >
          {{ t('extras.report') }}
        </button>
        <span v-else class="reasons" role="group" :aria-label="t('extras.report')">
          <button
            v-for="r in REASONS"
            :key="r"
            type="button"
            class="shiro-button small"
            @click="report(r)"
          >
            {{ t(`focus.gallery.reasons.${r}`) }}
          </button>
        </span>
        <button
          v-if="item.listing.status === 'community'"
          type="button"
          class="link"
          data-testid="extras-block"
          @click="block"
        >
          {{ t('blocking.author') }}
        </button>
      </template>
    </footer>
  </article>
</template>

<style scoped>
.offer {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.offer strong {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.people {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.door {
  margin-top: var(--space-3);
}
.extras-detail {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.back {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.back:hover {
  background: var(--hover);
  color: var(--ink);
}
.back:focus-visible {
  outline: 2px solid var(--focus);
}
.title {
  margin: 0;
  font: var(--type-ui-heading);
}
.body {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  gap: var(--space-5);
}
.preview {
  min-width: 0;
  border-radius: var(--radius-card);
  overflow: hidden;
  background: var(--sheet-sunken);
}
.cover {
  aspect-ratio: 16 / 9;
  height: 100%;
}
.art {
  width: 100%;
  padding: var(--space-4);
}
.style-sample {
  padding: var(--space-5);
  color: var(--ink);
}
.sample-head {
  margin: 0 0 var(--space-3);
  font-size: 26px;
  line-height: 1.2;
}
.sample-body {
  margin: 0;
  font-size: 16px;
  line-height: 1.5;
}
.about {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}
.desc {
  margin: 0;
  font: var(--type-ui-body);
}
.meta,
.note,
.why,
.ai-note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.ai-note {
  color: var(--ai);
}
.do {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.scope {
  margin: 0;
  flex-basis: 100%;
}
.busy,
.state {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.err {
  margin: 0;
  flex-basis: 100%;
  font: var(--type-ui-meta);
  color: var(--danger);
}
.inside h4 {
  margin: 0 0 var(--space-1);
  color: var(--ink-muted);
}
.inside ul {
  margin: 0 0 var(--space-3);
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  columns: 2;
  column-gap: var(--space-5);
}
.inside ul.outline {
  columns: 1;
}
.inside p {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.inside p.sub-kind {
  margin: 0 0 var(--space-1);
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4);
  font: var(--type-ui-meta);
}
.reasons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
@media (max-width: 639px) {
  .body {
    grid-template-columns: 1fr;
  }
  .inside ul {
    columns: 1;
  }
}
</style>
