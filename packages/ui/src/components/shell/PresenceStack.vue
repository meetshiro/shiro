<script setup lang="ts">
import { useIntervalFn } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { Eye, FileText, Laptop, Monitor, Smartphone, Tablet, X } from 'lucide-vue-next'
import {
  useAgentNewsStore,
  type AgentAtWork,
  type PlaceHere,
  type TrailStep,
} from '../../stores/agentNews'
import { KIND_ICONS } from '../world/kindIcons'
import { useUiStore } from '../../stores/ui'
import IconButton from '../base/IconButton.vue'
import AgentFace from '../write/AgentFace.vue'
import CollabChanges from './CollabChanges.vue'
import { useShiroStore } from '../../stores/shiro'
import { worldQuery } from '../../composables/useWorld'
import { agentBrand } from '../write/agentBrand'
import { peerName, usePresenceStore, type PeerView } from '../../stores/presence'
import { useWorkspaceStore } from '../../stores/workspace'

// Who else is in this cloud book (spec section 12): their initials in a ring of their colour, the
// one typing a little stronger. The writer's own other devices come first, each as its device's
// mark in the writer's colour ("Your iPad, writing in 3"). Each opens the scene they are in; a
// hover card says where and what, with Go there and Follow. Four at most, then a count.
// Outside agents at work in the book (MCP) come first, in the AI colour, local books too: what they
// are doing and where, and a click opens that scene.
const MAX = 4
/**
 * An agent quiet this long after a change folds its pill to its mark (pick 6A). Quiet this long
 * after reading, it is most likely writing what comes next (a whole scene takes a minute or two
 * before its first word comes): its pill stays, calm, saying it is still working, until it calls
 * again or leaves (agentNews `WORKING_MS`). It folded, then went, and the writer thought it had
 * stopped.
 */
const REST_MS = 15_000
/** Following an agent holds through this much silence from it. */
const FOLLOW_HOLDS_MS = 15 * 60_000
const presence = usePresenceStore()
const workspace = useWorkspaceStore()
const router = useRouter()
const route = useRoute()
const { t, locale } = useI18n()

const agentNews = useAgentNewsStore()
const shiro = useShiroStore()
const agents = computed(() => agentNews.working.slice(0, 2))
/** Other people first, then the writer's own other devices, last in the stack (pick 5C). */
const people = computed(() => [
  ...presence.peers.filter((p) => !p.self),
  ...presence.peers.filter((p) => p.self),
])
const shown = computed(() => people.value.slice(0, MAX))
const rest = computed(() => people.value.slice(shown.value.length))
const now = ref(Date.now())
useIntervalFn(() => (now.value = Date.now()), 5000)
const quiet = (a: AgentAtWork) => now.value - a.at > REST_MS
const resting = (a: AgentAtWork) => quiet(a) && a.doing !== 'read'
/** Read, then quiet: still working on what it read for (`REST_MS`). */
const stillWorking = (a: AgentAtWork) => quiet(a) && a.doing === 'read'
/** The name of where an agent works: a scene's or chapter's title, a Notebook page's name. */
function placeName(p: PlaceHere | null): string | null {
  if (!p) return null
  if (p.kind === 'entry') {
    void workspace.worldVersion
    return workspace.world?.get(p.id)?.name || null
  }
  return titleOf(p.id)
}
/** A Notebook page's kind, as its icon in the outline: said beside its name on the pill. */
function placeIcon(p: PlaceHere | null) {
  if (p?.kind !== 'entry') return null
  void workspace.worldVersion
  const kind = workspace.world?.get(p.id)?.kind
  return (kind && KIND_ICONS[kind]) || FileText
}
/** What an agent does where, in words (`pill` on its pill, `presence` with its name). */
function doingWords(a: Pick<AgentAtWork, 'doing' | 'place' | 'name'>, set: 'pill' | 'presence') {
  const place = placeName(a.place)
  const name = a.name
  if (!place) return t(`agentNews.${set}.${a.doing}Book`, { name })
  if (a.doing === 'alternative') return t(`agentNews.${set}.alternative`, { name, scene: place })
  if (a.doing === 'read') return t(`agentNews.${set}.readIn`, { name, place })
  if (a.place!.kind === 'entry') return t(`agentNews.${set}.changeEntry`, { name, place })
  if (a.place!.part === 'details') return t(`agentNews.${set}.detailsIn`, { name, place })
  return t(`agentNews.${set}.change`, { name, scene: place })
}
/** The pill's words: what it is doing and where; its name is on its mark. */
const agentPill = (a: AgentAtWork) =>
  stillWorking(a) ? t('agentNews.pill.working') : doingWords(a, 'pill')

const titleOf = (id: string | null) => {
  void workspace.version
  const node = id ? workspace.vault?.node(id) : null
  return node ? node.title || t('write.untitled') : null
}
/** Where a peer is outside Write: the World or Research entry's name, else the lens's name. */
function worldTitle(place: string | undefined) {
  if (!place) return null
  void workspace.worldVersion
  const w = workspace.world
  const lens = t(w?.root === 'Research' ? 'lens.research' : 'lens.world')
  const id = place.startsWith('entry:') ? place.slice('entry:'.length) : null
  const name = id ? w?.get(id)?.name : null
  return name || lens
}
/** Where a peer is, as the card and the faces say it: a scene, or a page in World or Research. */
const whereOf = (p: PeerView) => titleOf(p.scene) ?? worldTitle(p.world)
/** How long someone has been away ("12 min"), in the writer's language. */
function awayFor(at: number) {
  const min = Math.max(1, Math.round((Date.now() - at) / 60000))
  const [n, unit] = min < 60 ? [min, 'minute'] : [Math.round(min / 60), 'hour']
  return new Intl.NumberFormat(locale.value, { style: 'unit', unit, unitDisplay: 'short' }).format(
    n,
  )
}
function label(p: PeerView) {
  const scene = whereOf(p)
  const name = peerName(p, t)
  if (p.away)
    return scene
      ? t('presence.awayIn', { name, scene, time: awayFor(p.away) })
      : t('presence.awayBook', { name, time: awayFor(p.away) })
  if (!scene) return t('presence.inBook', { name })
  return t(p.typing ? 'presence.writing' : 'presence.inScene', { name, scene })
}
const names = (list: PeerView[]) =>
  new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(list.map((p) => peerName(p, t)))
/** The mark of one of the writer's own devices. */
function deviceIcon(p: PeerView) {
  const on = p.device?.on
  if (on === 'iphone' || on === 'android') return Smartphone
  if (on === 'ipad' || on === 'tablet') return Tablet
  return p.device?.app === 'web' ? Monitor : Laptop
}

// The hover card: shown a moment after the pointer or focus rests on a face, kept while it is over
// the card itself.
const card = ref<string | null>(null)
let cardTimer: ReturnType<typeof setTimeout> | undefined
function showCard(key: string, now = false) {
  if (pinned.value) return
  clearTimeout(cardTimer)
  if (now || card.value) card.value = key
  else cardTimer = setTimeout(() => (card.value = key), 250)
}
function hideCard() {
  if (pinned.value) return
  clearTimeout(cardTimer)
  cardTimer = setTimeout(() => (card.value = null), 200)
}
onBeforeUnmount(() => clearTimeout(cardTimer))
const cardAgent = computed(() =>
  card.value?.startsWith('agent:')
    ? (agents.value.find((a) => `agent:${a.key}` === card.value) ?? null)
    : null,
)
/** The face the pointer is on: its row leads the list of who is here. */
const hot = ref<string | null>(null)
const listOpen = computed(() => card.value === 'list' && people.value.length > 0)
const listed = computed(() => {
  const h = people.value.find((p) => p.key === hot.value)
  return h ? [h, ...people.value.filter((p) => p !== h)] : people.value
})
function showList(key: string, now = false) {
  hot.value = key
  showCard('list', now)
}
function cardState(p: PeerView) {
  if (p.away) return t('presence.card.away', { time: awayFor(p.away) })
  if (p.typing) return t('presence.card.writing')
  if (p.followsMe) return t('presence.card.followsYou')
  return p.scene || p.world ? t('presence.card.reading') : t('presence.card.elsewhere')
}
function cardRole(p: PeerView) {
  if (p.self) return t('presence.card.yours')
  return p.role ? t(`roles.names.${p.role}`) : ''
}
/** The scene an agent is writing in this moment, from its edit playing in the editor. */
function writingNow(name: string) {
  const w = shiro.writing
  return w?.by === name ? w.scene : null
}
function goThere(p: PeerView) {
  card.value = null
  open(p)
}
function followFromCard(p: PeerView) {
  card.value = null
  if (presence.following === p.key) return presence.unfollow()
  presence.follow(p.key)
  open(p)
}

// Following: Write goes to the scene they move to, and World or Research to the page they open
// there. The editor keeps their caret on screen. Elsewhere (the Board, Publish), this device stays
// where it is until they come back to one of those.
const followed = computed(() => presence.followed)
watch(
  () => [followed.value?.key, followed.value?.scene, followed.value?.world] as const,
  ([key, scene, world]) => {
    if (!key) return
    if (scene) {
      if (!titleOf(scene)) return
      open({ scene })
    } else if (world) open({ scene: null, world })
  },
)

/** Whether this device shows that World page now. */
function inWorldAt(query: Record<string, string>) {
  const lens = route.params.lens
  if (lens !== 'world' && lens !== 'research') return false
  const q = route.query
  const keys = ['entry', 'board', 'folder', 'view'] as const
  // World's home is also what shows with nothing named.
  if (query.view === 'home') return keys.every((k) => !q[k] || (k === 'view' && q[k] === 'home'))
  return keys.every((k) => (q[k] ?? undefined) === query[k])
}

function open(p: { scene: string | null; world?: string }) {
  if (!workspace.currentId) return
  if (!titleOf(p.scene)) {
    const query = p.world ? worldQuery(p.world) : null
    if (!query || inWorldAt(query)) return
    // The project's own lens (World or Research) is picked by the project view.
    void router.push({
      name: 'lens',
      params: { projectId: workspace.currentId, lens: 'world' },
      query,
    })
    return
  }
  // Write open: it shows the scene as its outline does. In the whole book the address can already
  // name that scene (the first scene stands for the title page), so a new address would do nothing.
  const inWrite =
    route.name === 'lens' &&
    route.params.lens === 'write' &&
    route.params.projectId === workspace.currentId &&
    route.query.blank === undefined
  if (inWrite) return presence.goTo(p.scene!)
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: p.scene! },
  })
}
// The takes an agent just made: a card under the faces, in the agent's colour, until the writer
// closes it or opens one. The chat panel is the writer's and Shiro's alone, so it never goes there.
const made = computed(() => agentNews.made)
const lastMade = computed(() => made.value[made.value.length - 1] ?? null)
const madeBy = computed(() => lastMade.value?.by || t('alternatives.anAgent'))
const madeHead = computed(() =>
  made.value.length === 1
    ? t('agentNews.card.one', { by: madeBy.value })
    : t('agentNews.card.many', { by: madeBy.value, n: made.value.length }),
)
const madeLine = computed(() => {
  const m = lastMade.value
  if (!m) return ''
  if (made.value.length === 1)
    return t('agentNews.card.of', { name: m.name, scene: titleOf(m.scene) ?? '' })
  return new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(
    made.value.map((x) => x.name),
  )
})
function openMade(kind: 'beside' | 'compare') {
  const m = lastMade.value
  if (!m) return
  agentNews.request(kind, m.scene, m.id)
  agentNews.dismissMade()
}
const agentLabel = (a: AgentAtWork) =>
  stillWorking(a) ? t('agentNews.presence.working', { name: a.name }) : doingWords(a, 'presence')

// ---------------------------------------------------------------- an agent's card (pick 1A)

// A click on an agent's pill pins its card: where it is, where it has been, Go and Follow. A click
// outside it, Esc or the pill again lets it go.
const wrap = ref<HTMLElement | null>(null)
const pinned = ref<string | null>(null)
function togglePin(key: string) {
  clearTimeout(cardTimer)
  if (pinned.value === key) {
    pinned.value = null
    card.value = null
    return
  }
  pinned.value = key
  card.value = key
}
function unpin() {
  if (!pinned.value) return
  pinned.value = null
  card.value = null
}
function outside(e: PointerEvent) {
  if (pinned.value && !wrap.value?.contains(e.target as Node)) unpin()
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && pinned.value) unpin()
}
window.addEventListener('pointerdown', outside, true)
window.addEventListener('keydown', onKey)
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', outside, true)
  window.removeEventListener('keydown', onKey)
})
// The agent left: its card goes with it.
watch(cardAgent, (a) => {
  if (!a && pinned.value?.startsWith('agent:')) pinned.value = null
})

/** Where an agent has been lately, said on its card: the places that are still in the book. */
const trail = computed(() =>
  cardAgent.value
    ? agentNews
        .trailOf(cardAgent.value.name)
        .filter((s) => placeName(s.place))
        .slice(0, 5)
    : [],
)
const stepWords = (s: TrailStep) =>
  t(
    `agentNews.trail.${
      s.doing === 'read'
        ? 'read'
        : s.doing === 'alternative'
          ? 'alternative'
          : s.place.kind === 'entry' || s.place.part === 'details'
            ? 'details'
            : 'change'
    }`,
  )
/** "40 s ago", "3 min ago", in the writer's language. */
function agoMs(at: number) {
  void now.value
  const s = Math.max(0, Math.round((Date.now() - at) / 1000))
  const rtf = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto', style: 'short' })
  return s < 60 ? rtf.format(-s, 'second') : rtf.format(-Math.round(s / 60), 'minute')
}

/** The first scene of a chapter or part, where Go takes the writer for an agent reading it. */
function firstScene(id: string): string | null {
  const v = workspace.vault
  const walk = (
    n: { kind: string; id: string; children: unknown[] } | undefined,
  ): string | null => {
    if (!n) return null
    if (n.kind !== 'folder') return n.id
    for (const c of n.children as (typeof n)[]) {
      const hit = walk(c)
      if (hit) return hit
    }
    return null
  }
  return walk(v?.node(id) ?? undefined)
}
/**
 * Opens where an agent works: a scene, a chapter's first scene (or the scene the page it reads
 * starts at), or a Notebook page.
 */
function goPlace(p: PlaceHere | null) {
  if (!p) return
  if (p.kind === 'entry') return open({ scene: null, world: `entry:${p.id}` })
  const scene = p.kind === 'chapter' ? (p.scene ?? firstScene(p.id)) : p.id
  if (scene) open({ scene })
}
function goAgent(a: AgentAtWork) {
  unpin()
  goPlace(a.place)
}
/** A row of an agent's or co-author's changes: a scene, or a Notebook page. */
function goRow(id: string, kind: 'scene' | 'entry') {
  card.value = null
  pinned.value = null
  if (kind === 'entry') open({ scene: null, world: `entry:${id}` })
  else open({ scene: id })
}

// ---------------------------------------------------------------- following an agent (pick 4A)

const ui = useUiStore()
/** The agent followed, while it is at work in the book. */
const followedAgent = computed(() => {
  const name = presence.followsAgent
  return name ? (agentNews.working.find((a) => a.name === name) ?? null) : null
})
function followAgent(a: AgentAtWork) {
  unpin()
  if (presence.followsAgent === a.name) return presence.unfollow()
  presence.follow(`agent:${a.name}`)
  goPlace(a.place)
}
// An agent goes quiet for minutes in the middle of its work (the model thinks, writes a long edit
// before it sends it, or waits for a yes in its own app), and leaves the header after one. The
// writer who follows it still does when it calls again: let go only by the writer, or after a
// long silence. Letting go after that one minute left this window on the last page it showed
// while the agent went on through the book.
let letGo: ReturnType<typeof setTimeout> | undefined
watch(
  // The agent followed, while it is quiet.
  () => (followedAgent.value ? null : presence.followsAgent),
  (quiet) => {
    clearTimeout(letGo)
    if (!quiet) return
    letGo = setTimeout(() => {
      if (presence.followsAgent === quiet && !followedAgent.value) presence.unfollow()
    }, FOLLOW_HOLDS_MS)
  },
  { immediate: true },
)
onBeforeUnmount(() => clearTimeout(letGo))
// Every move, as it comes: an agent reading fast moves this window as fast, the last of a burst
// winning, so a dozen reads in a second open one page.
let moveTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => {
    const p = followedAgent.value?.place
    return p ? `${p.kind}:${p.id}:${p.scene ?? ''}` : null
  },
  (key) => {
    clearTimeout(moveTimer)
    if (!key) return
    moveTimer = setTimeout(() => {
      if (followedAgent.value) goPlace(followedAgent.value.place)
    }, 150)
  },
)
onBeforeUnmount(() => clearTimeout(moveTimer))

// While following, a detail it changes opens in the drawer, on the part that holds it (pick 6A):
// beats, the aim and tips in Notes, the rest in the details. The drawer goes back as it was when
// the writer stops following.
const NOTES_KEYS = new Set(['beats', 'synopsis', 'tips'])
const lastDetail = computed(() => {
  const name = presence.followsAgent
  if (!name) return null
  let best: { scene: string; key: string; at: string } | null = null
  for (const n of Object.values(agentNews.news))
    for (const [key, f] of Object.entries(n.fields))
      if (f.by === name && (!best || f.at > best.at)) best = { scene: n.scene, key, at: f.at }
  return best
})
let followedSince = ''
let drawerBefore: { open: boolean; section: typeof ui.sceneSection } | null = null
watch(
  () => presence.followsAgent,
  (name) => {
    if (name) {
      followedSince = new Date().toISOString()
      return
    }
    if (drawerBefore) {
      ui.scenePage = drawerBefore.open
      ui.sceneSection = drawerBefore.section
      drawerBefore = null
    }
  },
)
watch(lastDetail, (d) => {
  if (!d || !presence.followsAgent || d.at <= followedSince) return
  // On a phone the drawer is a sheet over the whole page: it stays closed there.
  if (window.matchMedia('(max-width: 699px)').matches) return open({ scene: d.scene })
  drawerBefore ??= { open: ui.scenePage, section: ui.sceneSection }
  open({ scene: d.scene })
  if (NOTES_KEYS.has(d.key)) ui.openSection('notes')
  else {
    ui.scenePage = true
    ui.sceneSection = null
  }
})

/**
 * Who is followed, as the ring and the pill say it: a person, or an agent in its colour, also
 * while it is quiet between two calls.
 */
const followView = computed(() => {
  const p = followed.value
  if (p) return { name: peerName(p, t), colour: p.colour, tone: undefined }
  const name = presence.followsAgent
  return name ? { name, colour: 'var(--agent)', tone: agentBrand(name).tone } : null
})
</script>

<template>
  <div
    v-if="presence.peers.length || agents.length || made.length || followView"
    ref="wrap"
    class="presence-wrap"
  >
    <!-- An agent at work: a pill in its colour saying what and where, folded to its mark when it
         pauses (pick 6A). -->
    <button
      v-for="a in agents"
      :key="`agent:${a.key}`"
      type="button"
      class="agent-pill"
      :class="{ rest: resting(a), calm: stillWorking(a) }"
      :data-agent="agentBrand(a.name).tone"
      :aria-label="agentLabel(a)"
      :aria-expanded="pinned === `agent:${a.key}`"
      :aria-describedby="card === `agent:${a.key}` ? 'presence-card' : undefined"
      data-testid="presence-agent"
      @click="togglePin(`agent:${a.key}`)"
      @mouseenter="showCard(`agent:${a.key}`)"
      @mouseleave="hideCard"
      @focus="showCard(`agent:${a.key}`, true)"
      @blur="hideCard"
    >
      <AgentFace :name="a.name" :size="22" />
      <span class="ap-text" aria-hidden="true"
        ><component
          :is="placeIcon(a.place)"
          v-if="placeIcon(a.place)"
          :size="13"
          :stroke-width="2"
          class="ap-kind"
        />{{ agentPill(a) }}</span
      >
      <span class="ap-dots" aria-hidden="true"><i /><i /><i /></span>
    </button>
    <!-- Who is here: one overlapping stack, each colour as a small dot (it breathes while they
         type), the writer's own other devices last as their own face with the device's badge
         (picks 4A, 5C). Any face opens one list of everyone. -->
    <ul v-if="people.length" class="presence" :aria-label="t('presence.list')">
      <li v-for="(p, i) in shown" :key="p.key" :style="{ zIndex: shown.length - i }">
        <button
          type="button"
          class="face"
          :class="{ typing: p.typing && !p.away, self: p.self, away: !!p.away }"
          :style="{ '--peer': p.colour }"
          :aria-label="label(p)"
          :aria-disabled="whereOf(p) ? undefined : 'true'"
          data-testid="presence-face"
          :data-self="p.self ? 'true' : undefined"
          :aria-describedby="listOpen ? 'presence-card' : undefined"
          @click="open(p)"
          @mouseenter="showList(p.key)"
          @mouseleave="hideCard"
          @focus="showList(p.key, true)"
          @blur="hideCard"
        >
          <img v-if="p.photo" :src="p.photo" alt="" class="photo" />
          <span v-else class="initials" aria-hidden="true">{{ p.initials }}</span>
          <span v-if="p.self" class="badge" aria-hidden="true">
            <component :is="deviceIcon(p)" :size="9" :stroke-width="2.2" />
          </span>
          <span v-else class="dot" aria-hidden="true" />
        </button>
      </li>
      <li v-if="rest.length" :style="{ zIndex: 0 }">
        <button
          type="button"
          class="face more"
          :aria-label="t('presence.more', { n: rest.length, names: names(rest) })"
          @mouseenter="showList(rest[0]!.key)"
          @mouseleave="hideCard"
          @focus="showList(rest[0]!.key, true)"
          @blur="hideCard"
        >
          +{{ rest.length }}
        </button>
      </li>
    </ul>
    <section
      v-if="listOpen"
      id="presence-card"
      class="peer-card"
      data-testid="presence-card"
      data-follow-keep
      @mouseenter="showCard('list', true)"
      @mouseleave="hideCard"
    >
      <p class="pc-head">{{ t('presence.now') }}</p>
      <div v-for="p in listed" :key="p.key" class="pc-row" :style="{ '--peer': p.colour }">
        <div class="pc-who">
          <span class="face pc-face" :class="{ away: !!p.away, typing: p.typing && !p.away }">
            <img v-if="p.photo" :src="p.photo" alt="" class="photo" />
            <span v-else class="initials">{{ p.initials }}</span>
            <span v-if="p.self" class="badge">
              <component :is="deviceIcon(p)" :size="10" :stroke-width="2.2" />
            </span>
            <span v-else class="dot" />
          </span>
          <div class="pc-names">
            <p class="pc-name">{{ peerName(p, t) }}</p>
            <p class="pc-role">
              {{ [cardRole(p), cardState(p), whereOf(p)].filter(Boolean).join(' · ') }}
            </p>
          </div>
          <div v-if="whereOf(p)" class="pc-acts">
            <button
              type="button"
              class="shiro-button small primary"
              data-testid="presence-go"
              @click="goThere(p)"
            >
              {{ t('presence.card.go') }}
            </button>
            <button
              type="button"
              class="shiro-button small"
              data-testid="presence-follow"
              :aria-pressed="presence.following === p.key"
              :aria-label="
                presence.following === p.key ? t('presence.card.stop') : t('presence.card.follow')
              "
              @click="followFromCard(p)"
            >
              <Eye :size="14" aria-hidden="true" />
              {{
                presence.following === p.key ? t('presence.stopShort') : t('presence.card.follow')
              }}
            </button>
          </div>
        </div>
        <CollabChanges
          v-if="!p.self"
          :who="{ person: p.name }"
          :writing-in="p.typing ? p.scene : null"
          @go="goRow"
        />
      </div>
    </section>
    <section
      v-if="cardAgent"
      id="presence-card"
      class="peer-card"
      :data-agent="agentBrand(cardAgent.name).tone"
      data-testid="presence-agent-card"
      data-follow-keep
      @mouseenter="showCard(`agent:${cardAgent.key}`, true)"
      @mouseleave="hideCard"
    >
      <div class="pc-who">
        <AgentFace :name="cardAgent.name" :size="32" />
        <div class="pc-names">
          <p class="pc-name">{{ cardAgent.name }}</p>
          <p class="pc-role" data-testid="presence-agent-where">{{ agentPill(cardAgent) }}</p>
        </div>
        <div v-if="placeName(cardAgent.place)" class="pc-acts">
          <button
            type="button"
            class="shiro-button small primary"
            data-testid="presence-agent-go"
            @click="goAgent(cardAgent)"
          >
            {{ t('presence.card.go') }}
          </button>
          <button
            type="button"
            class="shiro-button small"
            data-testid="presence-agent-follow"
            :aria-pressed="presence.followsAgent === cardAgent.name"
            @click="followAgent(cardAgent)"
          >
            <Eye :size="14" aria-hidden="true" />
            {{
              presence.followsAgent === cardAgent.name
                ? t('presence.stopShort')
                : t('presence.card.follow')
            }}
          </button>
        </div>
      </div>
      <div v-if="trail.length" class="trail" data-testid="presence-agent-trail">
        <p class="pc-head">{{ t('agentNews.trail.title') }}</p>
        <ul>
          <li v-for="s in trail" :key="`${s.at}:${s.place.id}`">
            <button
              type="button"
              class="trail-row"
              @click="goAgent({ ...cardAgent, place: s.place })"
            >
              <component
                :is="placeIcon(s.place) ?? FileText"
                :size="14"
                :stroke-width="1.8"
                class="trail-icon"
                aria-hidden="true"
              />
              <span class="trail-name">{{ placeName(s.place) }}</span>
              <span class="trail-meta">{{ stepWords(s) }} · {{ agoMs(s.at) }}</span>
            </button>
          </li>
        </ul>
      </div>
      <CollabChanges
        :who="{ agent: cardAgent.name }"
        :writing-in="writingNow(cardAgent.name)"
        @go="goRow"
      />
    </section>
    <Teleport to="body">
      <div
        v-if="followView"
        class="follow-ring"
        :data-agent="followView.tone"
        :style="{ '--peer': followView.colour }"
        aria-hidden="true"
      />
      <div
        v-if="followView"
        class="follow-pill"
        :data-agent="followView.tone"
        :style="{ '--peer': followView.colour }"
        role="status"
        data-follow-keep
        data-testid="follow-pill"
      >
        <Eye :size="14" aria-hidden="true" />
        <span>{{ t('presence.following', { name: followView.name }) }}</span>
        <button type="button" data-testid="follow-stop" @click="presence.unfollow()">
          {{ t('presence.stopShort') }}
        </button>
      </div>
    </Teleport>
    <section
      v-if="lastMade"
      class="made"
      :data-agent="agentBrand(madeBy).tone"
      role="status"
      data-testid="agent-made"
    >
      <AgentFace :name="madeBy" :size="28" />
      <div class="made-body">
        <div class="made-top">
          <div class="made-titles">
            <p class="made-head">{{ madeHead }}</p>
            <p class="made-line">{{ madeLine }}</p>
          </div>
          <IconButton
            :label="t('states.dismiss')"
            :size="28"
            class="made-close"
            data-testid="agent-made-close"
            @click="agentNews.dismissMade()"
          >
            <X :size="16" :stroke-width="1.8" aria-hidden="true" />
          </IconButton>
        </div>
        <div class="made-acts">
          <button
            type="button"
            class="shiro-button small primary"
            data-testid="agent-made-beside"
            @click="openMade('beside')"
          >
            {{ t('agentNews.readBeside') }}
          </button>
          <button
            type="button"
            class="shiro-button small"
            data-testid="agent-made-compare"
            @click="openMade('compare')"
          >
            {{ t('alternatives.compare') }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* The hover card: under the faces, a ring of the person's colour on their face. */
.peer-card {
  position: absolute;
  top: calc(100% + 10px);
  right: -8px;
  z-index: 41;
  display: grid;
  gap: 8px;
  width: 360px;
  max-width: calc(100 * var(--vw) - 32px);
  padding: 12px;
  border-radius: var(--radius-card);
  background: var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  color: var(--ink);
  font: var(--type-ui-body);
  animation: made-in var(--dur-enter, 220ms) var(--ease) both;
}
.pc-head {
  margin: 0;
  color: var(--ink-faint);
  font: var(--type-ui-caption);
  font-weight: 600;
}
.pc-row {
  display: grid;
  gap: 6px;
}
.pc-who {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.pc-face {
  flex: none;
  width: 32px;
  height: 32px;
  font-size: 12px;
  cursor: default;
}
.pc-face:hover {
  transform: none;
}
.pc-names {
  flex: 1;
  min-width: 0;
}
.pc-name,
.pc-role,
.pc-where {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pc-name {
  font-weight: 600;
}
.pc-role,
.pc-where {
  color: var(--ink-muted);
  font: var(--type-ui-caption);
}
.pc-where {
  color: var(--ink);
  font: var(--type-ui-body);
}
.pc-acts {
  display: flex;
  flex: none;
  gap: 4px;
}
.pc-acts .shiro-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
/* Following: a ring of their colour around the window and a pill to stop. */
.follow-ring {
  position: fixed;
  inset: 0;
  z-index: 300;
  box-shadow: inset 0 0 0 3px var(--peer);
  pointer-events: none;
}
.follow-pill {
  position: fixed;
  top: calc(64px + env(safe-area-inset-top, 0px));
  left: 50%;
  z-index: 301;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100 * var(--vw) - 32px);
  padding: 5px 6px 5px 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--peer) 22%, var(--lift));
  box-shadow:
    inset 0 0 0 2px var(--peer),
    var(--shadow-float);
  color: var(--ink);
  font: var(--type-ui-body);
  font-weight: 600;
  transform: translateX(-50%);
}
.follow-pill span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.follow-pill button {
  flex: none;
  padding: 2px 10px;
  border: 0;
  border-radius: 999px;
  background: var(--peer);
  color: var(--sheet);
  font: inherit;
  cursor: pointer;
}
.follow-pill button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.presence-wrap {
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
  margin-right: 12px;
}
/* Who is here: faces overlap, a hairline of the sheet between them. */
.presence {
  display: flex;
  align-items: center;
  flex: none;
  margin: 0;
  padding: 4px;
  list-style: none;
}
.presence li {
  position: relative;
}
.presence li + li {
  margin-left: -4px;
}
.face {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--peer, var(--line-strong));
  color: var(--on-ink);
  font: var(--type-ui-caption);
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.01em;
  box-shadow: 0 0 0 2px var(--sheet);
  cursor: pointer;
  transition: transform var(--dur-press) var(--ease);
}
.face:hover {
  transform: translateY(-1px);
}
.face .photo {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
}
/* Their colour, as on their caret: a small dot that breathes while they type. */
.face .dot {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--peer);
  box-shadow: 0 0 0 2px var(--sheet);
}
.face:has(.photo) .dot {
  display: block;
}
.face:not(:has(.photo)) .dot {
  display: none;
}
.face.typing .dot {
  display: block;
  animation: face-typing 1.2s ease-in-out infinite;
}
@keyframes face-typing {
  50% {
    transform: scale(0.6);
    opacity: 0.6;
  }
}
/* The writer's own other device: their face, the device as a badge on its corner. */
.face .badge {
  position: absolute;
  right: -4px;
  bottom: -4px;
  display: grid;
  place-items: center;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--sheet);
  color: var(--ink);
  box-shadow: 0 0 0 1px var(--edge);
}
.face.more {
  background: var(--sheet-sunken);
  color: var(--ink-muted);
}
.face.away {
  opacity: 0.45;
  filter: grayscale(1);
}
.face[aria-disabled='true'] {
  cursor: default;
}
.face:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
/* Where an agent has been: a row per place, its kind's icon, what it did and when. */
.trail ul {
  display: grid;
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
}
.trail-row {
  display: grid;
  grid-template-columns: 14px minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
  width: 100%;
  padding: 5px 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.trail-row:hover {
  background: var(--hover);
}
.trail-row:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.trail-icon {
  color: var(--ink-faint);
}
.trail-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.trail-meta {
  color: var(--ink-muted);
  font: var(--type-ui-caption);
  white-space: nowrap;
}
.ap-kind {
  /* Inline with the words (svg is a block by default). */
  display: inline-block;
  margin-right: 4px;
  vertical-align: -2px;
}
/* An agent at work: a pill in its colour, folded to its mark when it pauses. */
.agent-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: 260px;
  height: 32px;
  padding: 0 12px 0 5px;
  border: 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--agent) 12%, var(--sheet));
  color: var(--ink);
  font: var(--type-ui-body);
  cursor: pointer;
  transition:
    max-width 400ms var(--ease),
    padding 400ms var(--ease),
    background 400ms var(--ease);
}
.agent-pill:hover {
  background: color-mix(in srgb, var(--agent) 20%, var(--sheet));
}
.agent-pill:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.agent-pill[aria-disabled='true'] {
  cursor: default;
}
.ap-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ap-dots {
  display: inline-flex;
  flex: none;
  gap: 2px;
}
.ap-dots i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--agent);
  animation: ap-hop 1.2s infinite;
}
.ap-dots i:nth-child(2) {
  animation-delay: 0.15s;
}
.ap-dots i:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes ap-hop {
  0%,
  60%,
  100% {
    opacity: 0.3;
    transform: none;
  }
  30% {
    opacity: 1;
    transform: translateY(-2px);
  }
}
/* Still working after reading: the pill stays, its dots slow, nothing else moves. */
.agent-pill.calm .ap-dots i {
  animation-duration: 2.4s;
}
.agent-pill.rest {
  max-width: 32px;
  padding: 0 5px;
  background: transparent;
}
.agent-pill.rest .ap-text,
.agent-pill.rest .ap-dots {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .face.typing .dot,
  .ap-dots i {
    animation: none;
  }
  .agent-pill {
    transition: none;
  }
}
/* The card when an agent makes a take: under the faces, in the agent's colour. */
.made {
  position: absolute;
  top: calc(100% + 10px);
  right: -8px;
  z-index: 40;
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 10px;
  width: 320px;
  padding: 12px 8px 12px 12px;
  border-radius: var(--radius-card);
  background:
    linear-gradient(
      color-mix(in srgb, var(--agent) 7%, transparent),
      color-mix(in srgb, var(--agent) 7%, transparent)
    ),
    var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  color: var(--ink);
  font: var(--type-ui-body);
  animation: made-in var(--dur-enter, 220ms) var(--ease) both;
}
@keyframes made-in {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
}
.made-body {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.made-top {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}
.made-titles {
  display: grid;
  gap: 2px;
  flex: 1;
  min-width: 0;
  padding-top: 2px;
}
.made-head,
.made-line {
  margin: 0;
}
.made-head {
  font: var(--type-ui-body-strong);
}
.made-line {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.made-close {
  margin-top: -4px;
}
.made-acts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.made-acts .shiro-button:not(.primary) {
  background: var(--sheet);
  box-shadow: 0 0 0 1px var(--edge);
}
.made-acts .shiro-button:not(.primary):hover {
  background: var(--hover);
}
.face.more {
  border-color: var(--line-strong);
  cursor: default;
}
@media (prefers-reduced-motion: reduce) {
  .face {
    transition: none;
  }
  .face.agent,
  .made {
    animation: none;
  }
  .face:hover {
    transform: none;
  }
}
</style>
