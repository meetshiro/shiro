<script setup lang="ts">
import RollingNumber from './RollingNumber.vue'
import PeerFaces from '../base/PeerFaces.vue'
import AgentFace from '../write/AgentFace.vue'
import { useSceneNews } from '../../composables/useSceneNews'
import { usePresenceStore } from '../../stores/presence'
import {
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  Layers,
  ListChecks,
  MapPin,
  MessageSquare,
  Scissors,
} from 'lucide-vue-next'
import {
  openingLine,
  parseShift,
  sceneTension,
  shiftField,
  splitPoint,
  tensionField,
  turnOf,
  scenePasses,
  scenesInPass,
  shiroSees,
  slotsFilled,
  structureBeatsOf,
  beatTextOf,
  openTips,
  sceneBeatList,
  tipsOf,
  detailOn,
  eighthsLabel,
  sceneScriptStyle,
  scriptPage,
  scriptPages,
  statusesFor,
} from '@shiro/core'
import { statusTone } from '../../composables/statusSteps'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, ref } from 'vue'
import Tooltip from '../base/Tooltip.vue'
import { useTooltip } from '../../composables/useTooltip'
import { useI18n } from 'vue-i18n'
import type { BoardScene } from '../../composables/useBoard'
import type { Tone } from '../../composables/useCardColor'
import type { CardFace } from '../../stores/board'
import { FACE_PARTS, storyOnFace, type CardPart } from './cardFaces'
import TensionMeter from './TensionMeter.vue'
import { useFieldFormat } from '../../composables/useFieldFormat'
import { useSchoolYear } from '../../composables/useSchoolYear'
import { useAlternativesStore } from '../../stores/alternatives'
import { useCommentsStore } from '../../stores/comments'
import { useNextScenesStore } from '../../stores/nextScenes'
import { usePassesStore } from '../../stores/passes'
import { useProseStore } from '../../stores/prose'
import { useWorkspaceStore } from '../../stores/workspace'
import { useStructuresStore } from '../../stores/structures'
import FaceStack from './FaceStack.vue'
import MarkdownText from '../base/MarkdownText.vue'

// A scene on the Board (board AppBoard): its number and title, tinted by its label, synopsis (or its
// opening line), place, keywords, the custom fields chosen for cards (docs/fields), tension and
// value shift, cast, and one line with its status chip and words. The card face (docs/board) chooses which of
// these show; a tone from Colour by marks its left edge. Unwritten scenes are outlined only; the
// scene open in Write has a fine ink ring, and the card the panel shows a firmer one.
//
// A card says what tells it apart (docs/board, "The card"): what its whole chapter shares is said
// once on the column's heading, and the Board tells the card to leave it out (`lonePov`,
// `joined`). Its status and label always show: the chapter heading only sums them up. Elsewhere (a chapter's page, the whiteboard) a card
// carries everything.
const props = withDefaults(
  defineProps<{
    scene: BoardScene
    current?: boolean
    selected?: boolean
    picked?: boolean
    untitled: string
    face?: CardFace
    /** Story time passed since the scene before that has one, in minutes (Continuity). */
    step?: number | null
    /** Minutes in a story day: 1440, or the book's own calendar's day. */
    dayLength?: number
    tone?: Tone | null
    /** Whether Shiro may summarize it from its card (AI on, the scene not hidden from it). */
    canSummarize?: boolean
    /** Whether the card offers to split the scene where its text breaks (the Board's cards). */
    canSplit?: boolean
    /** The scene's number in the book, before its title. */
    number?: number | null
    /** Its point of view is the book's only one: the card shows who else is there. */
    lonePov?: boolean
    /** It happens where the scene above does: a rail joins them and the place is not said again. */
    joined?: boolean
    /** It carries the same book beat as the card above it: the beat is named fainter, after ↳. */
    beatContinues?: boolean
    /** Its status chip is a menu of the book's statuses (the Board's cards, when the scene may change). */
    statusMenu?: boolean
    /**
     * It is not in the book yet: a scene of the outline waiting on the Board to be kept
     * (useWaitingCards), drawn dashed in Shiro's colour among the book's own cards.
     */
    waiting?: boolean
  }>(),
  {
    face: 'all',
    number: null,
    step: null,
    dayLength: 1440,
    tone: null,
    canSummarize: false,
    canSplit: false,
    statusMenu: false,
    waiting: false,
  },
)
const emit = defineEmits<{ split: []; summarize: []; status: [name: string] }>()
const { t, n } = useI18n()
const on = (p: CardPart) => FACE_PARTS[props.face].has(p)
const s = computed(() => props.scene)
const comments = useCommentsStore()
const next = useNextScenesStore()
/** Who is in this scene now: their faces in the corner, the card ringed in the first one's colour. */
const presence = usePresenceStore()
const here = computed(() => presence.inScene(s.value.node.id))
/**
 * What an outside agent changed here that the writer has not looked at yet: the card takes a wash
 * of the agent's colour, and its foot says who and what, until the writer has seen it.
 */
const {
  item: agentNote,
  by: agentBy,
  tone: agentTone,
  what: agentWhat,
  line: agentLine,
} = useSceneNews(() => (props.waiting ? null : s.value.node.id))
/** Open comments on the scene, people's and Shiro's. */
const open = computed(() =>
  on('comments') ? comments.forDoc(s.value.node.id).filter((c) => !c.resolved).length : 0,
)
const draft = computed(
  () => on('draft') && !!next.drafts[s.value.node.id] && !next.drafts[s.value.node.id]!.inBook,
)
/** The scene's alternatives (docs/alternatives): how many, and the one in the book. */
const alternatives = useAlternativesStore()
const alts = computed(() => (on('alts') ? alternatives.listFor(s.value.node.id) : []))
// Structures (docs/structures): the book beat it carries, and how many scene beat slots are
// filled once any is.
const structures = useStructuresStore()
/** The words the scene aims for: its own target, or its share of its act. */
const aim = computed(() =>
  on('aim') ? (structures.progress?.aims[s.value.node.id] ?? null) : null,
)
/** An aim that is the scene's share of its act, not a target the writer set: where it comes from. */
const share = computed(() => (aim.value ? structures.progress?.shares[s.value.node.id] : undefined))
const shareHint = computed(() =>
  share.value
    ? t('progress.shareHint', {
        part: share.value.part,
        words: n(share.value.words, 'count'),
        n: share.value.scenes,
      })
    : '',
)
/** What the aim's line says on hover: where a share comes from, else the words against it. */
const aimHint = computed(
  () =>
    shareHint.value ||
    (aim.value
      ? t('progress.aimLabel', {
          words: n(s.value.node.words, 'count'),
          aim: n(aim.value, 'count'),
        })
      : ''),
)
const bookBeats = computed(() =>
  structures.book && on('beats') ? structureBeatsOf(s.value.node) : [],
)
const shape = computed(() => structures.sceneStructureOf(s.value.node))
const filled = computed(() =>
  shape.value && on('beats') ? slotsFilled(s.value.node, shape.value) : 0,
)
/** What Shiro sees of the scene, shown on the card unless it is the default. */
const sees = computed(() => (on('sees') ? shiroSees(s.value.node) : 'request'))
/**
 * A script scene's length in eighths of a page, as productions measure scenes (docs/script):
 * null for prose.
 */
const eighths = computed(() => {
  void workspace.version
  const v = workspace.vault
  const style = v ? sceneScriptStyle(s.value.node.meta, v.project, v.series) : null
  if (!v || !style || !s.value.node.words) return null
  return scriptPages(v.bodyOf(s.value.node.id), scriptPage(style)).eighths
})
/** The one line at the foot: the scene's status, then its words (or its words against its aim). */
const words = computed(() =>
  eighths.value !== null
    ? t('board.scriptLength', { n: eighthsLabel(eighths.value) })
    : aim.value
      ? s.value.node.words
        ? t(share.value ? 'board.wordsAimShare' : 'board.wordsAim', {
            words: n(s.value.node.words, 'count'),
            aim: n(aim.value, 'count'),
          })
        : t(share.value ? 'board.aimShareAhead' : 'board.aimAhead', {
            aim: n(aim.value, 'count'),
          })
      : s.value.node.words
        ? t('board.wordsLong', { n: n(s.value.node.words, 'count') })
        : t('board.notStarted'),
)
/**
 * The scene's status, always, as a chip in the foot coloured by how far along the book's list it
 * is (statusTone): grey to begin, ochre on the way, moss when done. None when it has no status.
 */
const status = computed(() => {
  void workspace.version
  const own = on('status') && !offCards.value.has('status') ? s.value.info.status : undefined
  if (!own) return null
  const list = workspace.vault ? statusesFor(workspace.vault.project) : []
  return { name: own, tone: statusTone(list.indexOf(own), list.length) }
})
/** The book's statuses, toned as the chip is, for the chip's menu. */
const statusChoices = computed(() => {
  void workspace.version
  const list = workspace.vault ? statusesFor(workspace.vault.project) : []
  return list.map((name, i) => ({ name, tone: statusTone(i, list.length) }))
})
/** A label tints the card, unless the board is set not to show labels on cards. */
const tinted = computed(() => !!s.value.label && !offCards.value.has('label'))
const meta = computed(() => (on('words') && !offCards.value.has('words') ? [words.value] : []))
/** Who is in the scene: without the point of view when the whole book is told from it. */
const cast = computed(() => {
  const i = s.value.info
  if (offCards.value.has('cast')) return []
  return props.lonePov && i.pov ? i.cast.filter((c) => c !== i.pov) : i.cast
})
/** The point of view's face, unless cards leave it off or the whole book is told from it. */
const povFace = computed(() =>
  props.lonePov || offCards.value.has('pov') ? null : s.value.info.pov,
)
// The revision pass under way, if the scene is in it: a pip filled when done, faint in progress,
// outlined not started, dashed skipped, and the checklist ticked so far. Other passes are in the
// drawer; while none runs, cards carry nothing of them.
const passes = usePassesStore()
const workspace = useWorkspaceStore()
const pips = computed(() => {
  const v = workspace.vault
  const d = passes.active
  if (!on('pips') || !v || !d || !scenesInPass(v, d).some((x) => x.id === s.value.node.id))
    return []
  const mine = scenePasses(s.value.node)[d.id]
  return [
    {
      id: d.id,
      name: d.name,
      color: d.color,
      step: mine?.step ?? 'todo',
      checks: mine?.checks.length ?? 0,
      total: d.checklist.length,
    },
  ]
})
const pipsLabel = computed(() => {
  const p = pips.value[0]
  if (!p) return ''
  const step = t(`revise.steps.${p.step}`)
  return p.step === 'doing' && p.total
    ? t('revise.board.pipChecks', { name: p.name, step, n: p.checks, total: p.total })
    : t('revise.board.pip', { name: p.name, step })
})
const tasks = computed(() =>
  on('tasks') ? comments.tasks.filter((c) => c.doc === s.value.node.id && !c.resolved).length : 0,
)
/** Fields Shiro filled that the writer has not confirmed yet. */
const format = useFieldFormat()
/**
 * Fields the project shows on cards: a checkbox by its name when ticked, others as name and value,
 * with what the field measures on hover (a rating Shiro proposed says what its numbers mean).
 */
/** A chip's property, pointed at: its help shows in the shared tooltip, as in the drawer. */
const chipTip = useTooltip()
const chipField = ref<{ name: string; help?: string } | null>(null)
const cardFields = computed(() =>
  s.value.fields
    .filter(
      (f) => on('fields') && f.def.card && f.def !== tensionDef.value && f.def !== shiftDef.value,
    )
    .map((f) => ({
      key: f.def.key,
      name: f.def.name,
      help: f.def.help,
      text:
        f.def.type === 'checkbox'
          ? f.def.name
          : t('fields.chip', { name: f.def.name, value: format(f.def, f.value) }),
    })),
)
/** What the Board's Cards menu leaves off cards, of Shiro's own details (docs/fields). */
const offCards = computed(() => {
  void workspace.version
  const off = workspace.vault?.project.details?.offCards
  return new Set(Array.isArray(off) ? off : [])
})
const synopsisOn = computed(() => on('synopsis') && !offCards.value.has('synopsis'))
const showSynopsis = computed(() => synopsisOn.value && !!s.value.info.synopsis)
/**
 * With no description, what the scene's book beat asks for, faint: a prompt to write over, never
 * the writer's words (docs/templates, "The outline").
 */
const synopsisPrompt = computed(() =>
  s.value.info.synopsis || !synopsisOn.value ? '' : beatTextOf(s.value.node, structures.book),
)
/**
 * What the scene's plan holds besides its aim, in a line under it (docs/templates/README.md, “The
 * scene's plan”): “3 beats · 2 tips open”. Nothing when it holds neither.
 */
const planLine = computed(() => {
  void workspace.version
  if (!synopsisOn.value) return ''
  const node = s.value.node
  const beats = sceneBeatList(node).filter((x) => x.trim()).length
  const tips = tipsOf(node.meta).length
  const open = openTips(node.meta).length
  return [
    beats ? t('scenePlan.beatsCount', { n: n(beats) }, beats) : '',
    tips ? (open ? t('scenePlan.open', { n: n(open) }, open) : t('scenePlan.allDone')) : '',
  ]
    .filter(Boolean)
    .join(' · ')
})
/** With no description and no beat to prompt it, the scene's first sentence, faint. */
const opening = computed(() => {
  void workspace.version
  if (!synopsisOn.value || s.value.info.synopsis || synopsisPrompt.value || !s.value.node.words)
    return ''
  return openingLine(workspace.vault?.bodyOf(s.value.node.id) ?? '')
})
/** A heading or scene break inside the text: the card offers to split there. */
const split = computed(() => {
  void workspace.version
  if (!props.canSplit || !on('split') || s.value.node.words < 2) return null
  return splitPoint(workspace.vault?.bodyOf(s.value.node.id) ?? '')
})
const splitLabel = computed(() =>
  split.value
    ? split.value.title
      ? t('board.splitAt', { title: split.value.title })
      : t('board.splitAtBreak')
    : '',
)
const placeOn = computed(() => {
  void workspace.version
  const v = workspace.vault
  return !v || detailOn('location', v.project, v.series)
})
const showPlace = computed(
  () => on('place') && placeOn.value && !!s.value.info.location && !offCards.value.has('location'),
)
const cardKeywords = computed(() =>
  offCards.value.has('keywords') || !on('keywords') ? [] : s.value.keywords,
)
// Continuity: when the scene happens, and how long after the scene before.
const storyTime = computed(() =>
  on('storyTime') && !offCards.value.has('storyTime') ? s.value.info.storyTime : null,
)
const stepText = computed(() => {
  const m = props.step
  if (!on('step') || m === null) return ''
  if (m < 0) return t('board.step.back')
  if (m === 0) return t('board.step.same')
  const day = props.dayLength
  if (m < 60) return t('board.step.minutes', { n: m }, m)
  if (m < day) {
    const h = Math.round(m / 60)
    return t('board.step.hours', { n: h }, h)
  }
  const d = Math.round(m / day)
  return t('board.step.days', { n: d }, d)
})
// Tension (1 to 10) as a meter, and the value the scene turns, from the project's story fields.
const tensionDef = computed(() => tensionField(s.value.fields.map((f) => f.def)))
const tension = computed(() => {
  const d = tensionDef.value
  if (!d || !on('tension') || !storyOnFace(props.face, !!d.card)) return null
  return sceneTension(s.value.node, [d])
})
const shiftDef = computed(() => shiftField(s.value.fields.map((f) => f.def)))
const shift = computed(() => {
  const d = shiftDef.value
  if (!d || !on('shift') || !storyOnFace(props.face, !!d.card)) return null
  const v = parseShift(s.value.node.meta[d.key])
  return v ? { ...v, turn: turnOf(v) } : null
})
const sign = (p: '+' | '-') => (p === '+' ? '+' : '\u2212')
const shiftLabel = computed(() =>
  shift.value
    ? t(`board.shift.says.${shift.value.turn}`, {
        value: shift.value.value || shiftDef.value!.name,
      })
    : '',
)
/** When the text last changed, for Revise: today, days or weeks ago. */
const edited = computed(() => {
  void workspace.version
  if (!on('edited')) return ''
  const at = workspace.vault?.editedAt(s.value.node.id)
  if (!at) return ''
  const days = Math.floor((Date.now() - at) / 86_400_000)
  if (days < 1) return t('board.edited.today')
  if (days < 14) return t('board.edited.days', { n: days }, days)
  const weeks = Math.floor(days / 7)
  return t('board.edited.weeks', { n: weeks }, weeks)
})
const stale = computed(() => {
  const at = on('edited') ? workspace.vault?.editedAt(s.value.node.id) : null
  return !!at && Date.now() - at > 21 * 86_400_000
})
// The scene's reading grade against the book's readers (the Board's Reading level), when it is
// long enough to tell. Quiet at the readers' level; in the level's colour away from it.
const prose = useProseStore()
const { schoolYear, level: levelPhrase } = useSchoolYear()
const reading = computed(() => {
  if (offCards.value.has('reading') || !on('grade')) return null
  const r = prose.sceneReading.get(s.value.node.id)
  if (!r || r.grade === null || r.level === 'short') return null
  // At the readers' level a grade says nothing worth a card's room, but while revising.
  if (r.level === 'good' && props.face !== 'revise') return null
  const grade = schoolYear(r.grade)
  const v = workspace.vault
  return {
    level: r.level,
    grade,
    text: t('board.readsAt', { grade }),
    label: t(`board.reading.chapter.${r.level}`, {
      name: s.value.node.title || props.untitled,
      grade,
      level: v ? levelPhrase(v.project) : '',
    }),
  }
})
const aiFilled = computed(() => {
  const f = s.value.node.meta.ai_filled
  return Array.isArray(f) ? (f as string[]) : []
})
</script>

<template>
  <div
    class="card"
    :class="{
      todo: !s.node.words,
      waiting,
      current,
      selected,
      picked,
      toned: !!tone,
      stale,
      labelled: tinted,
      'with-peer': here.length > 0,
      'agent-new': !!agentNote,
    }"
    :style="{
      ...(here.length ? { '--peer': here[0]!.colour } : {}),
      ...(tone ? { '--tone': tone.color } : {}),
      ...(tinted ? { '--card-label': `var(--label-${s.label!.color})` } : {}),
    }"
    :data-label="tinted ? s.label!.name : undefined"
    :data-tone="tone?.name"
    :data-agent="agentNote ? agentTone : undefined"
  >
    <PeerFaces v-if="here.length" class="card-peers" :peers="here" :size="18" />
    <span v-if="bookBeats.length" class="kicker" :class="{ cont: beatContinues }"
      ><template v-if="beatContinues"
        ><span aria-hidden="true">↳ </span
        ><span data-testid="beat-continues">{{ bookBeats.join(' · ') }}</span></template
      ><span v-for="b in beatContinues ? [] : bookBeats" :key="b" data-testid="beat-chip">{{
        b
      }}</span></span
    >
    <b class="title">
      <span v-if="number !== null" class="num" data-testid="card-number"
        ><RollingNumber :value="number"
      /></span>
      <!-- The label is the card's tint; its name is read out, and shown in the drawer. -->
      <span v-if="tinted" class="sr-only">{{ s.label!.name }}</span>
      <!-- With AI's outline changes a waiting card's name and synopsis in place (OutlineDraftEditor). -->
      <slot name="name"
        ><span class="name">{{ s.node.title || untitled }}</span></slot
      >
    </b>
    <!-- Three lines at rest, formatted as written; the card the panel shows has it whole. The
         mark of a description Shiro filled leads its first line, so the clamp never cuts it off. -->
    <slot name="synopsis">
      <div
        v-if="showSynopsis"
        class="synopsis clamp"
        :class="{ filled: aiFilled.includes('synopsis'), arrived: !!agentNote?.fields.synopsis }"
        :title="aiFilled.includes('synopsis') ? t('board.aiFilled') : undefined"
      >
        <span v-if="aiFilled.includes('synopsis')" class="sr-only">{{ t('board.aiFilled') }}</span>
        <MarkdownText :text="s.info.synopsis" compact inert />
      </div>
      <span
        v-else-if="synopsisPrompt"
        class="synopsis prompt clamp"
        data-testid="synopsis-prompt"
        >{{ synopsisPrompt }}</span
      >
      <span v-else-if="opening" class="synopsis opening" data-testid="card-opening"
        ><span class="sr-only">{{ t('board.openingLine') }}</span
        ><span class="clamp">{{ opening }}</span
        ><button
          v-if="canSummarize"
          type="button"
          class="inline-act"
          tabindex="-1"
          data-testid="card-summarize"
          @click.stop="emit('summarize')"
          @dblclick.stop
        >
          {{ t('board.summarize') }}
        </button></span
      >
    </slot>
    <span v-if="planLine" class="plan-line" data-testid="card-plan">{{ planLine }}</span>
    <span
      v-if="showPlace"
      class="place"
      :class="{ 'sr-only': joined && !selected }"
      data-testid="card-place"
      :title="s.info.storyTime ? t('board.storyTime', { time: s.info.storyTime }) : undefined"
    >
      <MapPin :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ s.info.location }}</span>
    </span>
    <span v-if="storyTime || stepText" class="place when" data-testid="card-when">
      <Clock :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span v-if="storyTime">{{ storyTime }}</span>
      <em v-if="stepText" class="step" data-testid="card-step">{{ stepText }}</em>
    </span>
    <span v-if="tension !== null || shift" class="story" data-testid="card-story">
      <TensionMeter
        v-if="tension !== null"
        :value="tension"
        :name="tensionDef!.name"
        data-testid="card-tension"
      />
      <span
        v-if="shift"
        class="shift"
        :class="shift.turn"
        :title="shiftLabel"
        :aria-label="shiftLabel"
        role="img"
        data-testid="card-shift"
        >{{ shift.value ? `${shift.value} ` : '' }}<b>{{ sign(shift.from) }}</b
        ><span aria-hidden="true">→</span><b>{{ sign(shift.to) }}</b></span
      >
    </span>
    <span v-if="cardKeywords.length || cardFields.length" class="chips" data-testid="card-tags">
      <span v-for="k in cardKeywords" :key="k.name" class="chip kw" data-keyword>
        <i class="kw-dot" :style="{ background: `var(--label-${k.color})` }" aria-hidden="true" />{{
          k.name
        }}
      </span>
      <span
        v-for="f in cardFields"
        :key="f.key"
        class="chip"
        :data-card-field="f.key"
        v-on="f.help ? chipTip.on : {}"
        @pointerenter="chipField = f"
        >{{ f.text }}</span
      >
    </span>
    <span v-if="shape && filled" class="chips">
      <span class="chip" :title="shape.name">{{
        t('board.slots', { n: filled, of: shape.slots.length })
      }}</span>
    </span>
    <span
      v-if="pips.length"
      class="pips"
      role="img"
      :aria-label="pipsLabel"
      :title="pipsLabel"
      data-testid="pass-pips"
    >
      <template v-for="p in pips" :key="p.id">
        <i class="pip" :class="p.step" :style="{ '--rv': `var(--label-${p.color})` }" />
        <span v-if="p.step === 'doing' && p.total" class="checks" aria-hidden="true">{{
          t('revise.board.checks', { n: p.checks, total: p.total })
        }}</span>
      </template>
    </span>
    <button
      v-if="split"
      type="button"
      class="split"
      tabindex="-1"
      :title="t('board.splitHelp')"
      data-testid="card-split"
      @click.stop="emit('split')"
      @dblclick.stop
    >
      <Scissors :size="13" :stroke-width="1.8" aria-hidden="true" />{{ splitLabel }}
    </button>
    <!-- An agent's news: its face and what it changed, in its colour. -->
    <span v-if="agentNote" class="agent-note" :title="agentLine" data-testid="card-agent-news">
      <AgentFace :name="agentBy" :size="16" />
      <span class="sr-only">{{ agentLine }}</span>
      <span class="agent-what" aria-hidden="true">{{ agentWhat }}</span>
    </span>
    <span class="foot">
      <FaceStack v-if="on('cast')" :cast="cast" :pov="povFace" :mentioned="s.info.mentioned" />
      <span class="counts">
        <span v-if="draft" class="draft">{{ t('board.draft') }}</span>
        <span
          v-if="sees !== 'request'"
          class="count"
          role="img"
          :aria-label="t(`sees.badge.${sees}`)"
          :title="t(`sees.badge.${sees}`)"
          :data-sees="sees"
        >
          <EyeOff v-if="sees === 'never'" :size="14" :stroke-width="1.8" aria-hidden="true" />
          <Eye v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
        </span>
        <span v-if="tasks" class="count tasks" :title="t('worklist.title')">
          <ListChecks :size="14" :stroke-width="1.8" aria-hidden="true" />{{ tasks }}
        </span>
        <span
          v-if="alts.length"
          class="count"
          role="img"
          :aria-label="
            t(
              'board.alternatives',
              { n: alts.length, name: alternatives.inBook(s.node.id)?.name ?? '' },
              alts.length,
            )
          "
          :title="
            t(
              'board.alternatives',
              { n: alts.length, name: alternatives.inBook(s.node.id)?.name ?? '' },
              alts.length,
            )
          "
          data-testid="card-alternatives"
        >
          <Layers :size="14" :stroke-width="1.8" aria-hidden="true" />{{ alts.length }}
        </span>
        <span v-if="open" class="count" :title="t('board.comments', { n: open }, open)">
          <MessageSquare :size="14" :stroke-width="1.8" aria-hidden="true" />{{ open }}
        </span>
      </span>
      <span v-if="reading || edited || status || meta.length" class="meta" data-testid="card-meta">
        <!-- On the Board the chip sets the status from a menu of the book's statuses. -->
        <DropdownMenuRoot v-if="status && statusMenu">
          <DropdownMenuTrigger
            class="status pick tap-tall"
            :style="{ '--status': status.tone }"
            :aria-label="t('board.statusMenu', { status: status.name })"
            tabindex="-1"
            data-testid="card-status"
            @keydown.stop
            @click.stop
            @dblclick.stop
            >{{ status.name
            }}<ChevronDown class="chev" :size="12" :stroke-width="2" aria-hidden="true"
          /></DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4" @click.stop>
              <DropdownMenuRadioGroup
                :model-value="status.name"
                @update:model-value="(v) => emit('status', String(v))"
              >
                <DropdownMenuRadioItem
                  v-for="c in statusChoices"
                  :key="c.name"
                  :value="c.name"
                  class="shiro-menu-item with-icon"
                  data-testid="card-status-option"
                >
                  <span class="status-dot" :style="{ background: c.tone }" aria-hidden="true" />
                  <span class="shiro-menu-text">{{ c.name }}</span>
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
        <span
          v-else-if="status"
          class="status"
          :style="{ '--status': status.tone }"
          data-testid="card-status"
          >{{ status.name }}</span
        >
        <span
          v-if="reading"
          class="grade"
          :class="reading.level"
          :aria-label="reading.label"
          :title="reading.label"
          data-testid="card-grade"
          >{{ reading.text }}</span
        >
        <span v-if="edited" :class="{ stale }" data-testid="card-edited">{{ edited }}</span>
        <span
          v-for="(m, i) in meta"
          :key="i"
          :title="m === words && aimHint ? aimHint : undefined"
          :data-testid="m === words && aim ? 'card-aim' : undefined"
          :data-share="m === words && share ? '' : undefined"
          >{{ m }}</span
        >
      </span>
    </span>
    <Tooltip
      v-if="chipTip.anchor.value"
      :id="chipTip.id"
      :anchor="chipTip.anchor.value"
      :label="chipField?.name ?? ''"
      :hint="chipField?.help"
    />
  </div>
</template>

<style scoped>
.pips {
  display: flex;
  align-items: center;
  gap: 6px;
}
.checks {
  font: var(--type-mono-count);
  color: var(--ink-faint);
}
.pip {
  width: 16px;
  height: 5px;
  border-radius: 3px;
  border: 1px solid var(--line-strong);
  background: var(--card-inset);
}
.pip.done {
  border-color: var(--rv);
  background: var(--rv);
}
.pip.doing {
  border-color: var(--rv);
  background: color-mix(in srgb, var(--rv) 40%, var(--card));
}
.pip.skip {
  border-style: dashed;
  background: transparent;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border-radius: 10px;
  /* Told apart by its fill, not an outline (docs/design, "Lines and dividers"): in Ink the card is
     a step off the sheet and its edge is its own colour; Paper keeps its hairline and shadow. */
  background: var(--card);
  box-shadow:
    var(--shadow-card),
    0 0 0 1px var(--card-edge);
  --face-fill: var(--card-inset);
  --face-ground: var(--card);
  text-align: left;
  /* Picked up, the card lifts toward the eye; put down, it settles back. */
  transition:
    transform var(--dur-press) var(--ease-out),
    box-shadow var(--dur-press) var(--ease);
  color: var(--ink);
}
[data-contrast='high'] .card {
  --card-edge: var(--line-control);
}
/* Under the pointer, a faint ring: never as strong as the open scene's or the panel's. */
.card:hover {
  box-shadow:
    var(--shadow-card),
    0 0 0 1px var(--line-strong);
}
.card.todo {
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--line-strong);
  --face-fill: var(--sheet-sunken);
  --face-ground: var(--sheet);
}
.card.waiting {
  background: color-mix(in srgb, var(--ai-soft) 60%, transparent);
  box-shadow: none;
  outline: 1.5px dashed color-mix(in srgb, var(--ai) 55%, var(--line));
  outline-offset: -1.5px;
}
/* An outside agent changed it and the writer has not looked yet: a wash and an edge of the
   agent's colour. Who is there now, and the card picked, keep their own rings over it. */
.card.agent-new {
  background-image: linear-gradient(
    140deg,
    color-mix(in srgb, var(--agent) 11%, transparent),
    transparent 62%
  );
  box-shadow:
    var(--shadow-card),
    0 0 0 1.5px color-mix(in srgb, var(--agent) 50%, var(--card-edge));
}
.agent-note {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font: var(--type-ui-caption);
  color: color-mix(in srgb, var(--agent) 62%, var(--ink));
}
.agent-what {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* The description it wrote, marked on its left in its colour. */
.synopsis.arrived {
  margin-left: -8px;
  padding-left: 6px;
  border-left: 2px solid color-mix(in srgb, var(--agent) 60%, transparent);
}
/* The card the panel shows has a firm ring; the scene open in Write, a fine one. */
.card.current {
  box-shadow:
    var(--shadow-card),
    0 0 0 1px var(--ink-muted);
}
.card.selected {
  box-shadow:
    var(--shadow-card),
    0 0 0 1.5px var(--ink);
}
/* Colour by: the card's left edge takes its tone. */
.card.with-peer {
  box-shadow:
    var(--shadow-card),
    0 0 0 2px var(--peer);
}
.card-peers {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 1;
}
.card {
  position: relative;
}
.card.toned::before {
  content: '';
  position: absolute;
  top: 10px;
  bottom: 10px;
  left: 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--tone);
}
.card.picked {
  box-shadow:
    var(--shadow-lift),
    0 0 0 2px var(--focus);
  transform: scale(1.02);
}
/* The title leads, in the interface font like the rest of the card: one family on the Board
   card, the number before the title in the faint caption. */
.title {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font: var(--type-ui-body-strong);
  font-weight: 600;
}
/* The book beat the scene carries, as a kicker over its title; a scene that goes on with the beat
   of the card above it names it fainter, after ↳. */
.kicker {
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--label-vermilion);
  overflow-wrap: anywhere;
}
.kicker [data-testid='beat-chip'] + [data-testid='beat-chip']::before {
  content: ' · ';
}
.kicker.cont {
  color: color-mix(in srgb, var(--label-vermilion) 55%, transparent);
}
.name {
  overflow-wrap: anywhere;
}
.num {
  flex: none;
  font: var(--type-ui-caption);
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
/* A label tints the whole card, written or not, and its edge in the same colour. */
.card.labelled {
  --card-edge: color-mix(in srgb, var(--card-label) 32%, transparent);
  background: color-mix(in srgb, var(--card-label) 12%, var(--card));
}
.card.labelled.todo {
  box-shadow:
    var(--shadow-card),
    0 0 0 1px var(--card-edge);
}
/* The scene's status: a small chip in its step's colour, before the words. */
.status {
  flex: none;
  padding: 0 7px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--status) 14%, transparent);
  color: color-mix(in srgb, var(--status) 80%, var(--ink));
  font-weight: 500;
}
/* The Board's chip is a menu: a button that keeps the chip's look, its chevron showing under the
   pointer, while its menu is open and by touch. */
.status.pick {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  border: 0;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}
.status.pick:hover,
.status.pick[data-state='open'] {
  background: color-mix(in srgb, var(--status) 24%, transparent);
}
.status.pick:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.status.pick .chev {
  width: 0;
  margin-right: -2px;
  opacity: 0;
  transition:
    width var(--dur-press) var(--ease),
    opacity var(--dur-press) var(--ease);
}
.card:hover .status.pick .chev,
.status.pick:focus-visible .chev,
.status.pick[data-state='open'] .chev {
  width: 12px;
  opacity: 1;
}
.status-dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin: 0 3px;
  border-radius: 50%;
}
@media (hover: none) {
  .status.pick .chev {
    width: 12px;
    opacity: 0.7;
  }
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.chip {
  padding: 0 7px;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  background: var(--card-inset);
  font: var(--type-ui-body);
  font-size: 12px;
  line-height: 17px;
  color: var(--ink-muted);
}
.chip.kw {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.kw-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
/* The description in the interface font, as the drawer sets it, so the serif is the title's
   alone. What stands in for one (the beat's prompt, the scene's opening line) is fainter. */
.synopsis {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.plan-line {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.synopsis.prompt,
.synopsis.opening {
  color: var(--ink-faint);
}
/* The beat's prompt is marked by a rule on its left, like a quote, so it never passes for the
   writer's own description. */
.synopsis.prompt {
  padding-left: 9px;
  box-shadow: inset 2px 0 0 var(--line-strong);
}
.synopsis.opening {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}
.clamp {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
}
.card.selected .clamp {
  display: block;
  -webkit-line-clamp: none;
  line-clamp: none;
}
.place {
  display: flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-caption);
  font-weight: 400;
  color: var(--ink-faint);
  white-space: nowrap;
  overflow: hidden;
}
.place span {
  overflow: hidden;
  text-overflow: ellipsis;
}
/* Who is there and what waits on the scene, then its line of status and words at the right. In a
   narrow card the line goes under them whole rather than being cut short. */
.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  min-height: 20px;
}
.counts {
  display: inline-flex;
  align-items: center;
}
/* One line of status and words, and what else the face asks for, kept apart by a middle dot. */
.meta {
  flex: 1 0 auto;
  display: inline-flex;
  justify-content: flex-end;
  gap: 0 6px;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  font: var(--type-ui-caption);
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
  text-align: right;
}
.meta > span {
  overflow: hidden;
  text-overflow: ellipsis;
}
/* By touch the status chip takes a finger's height (.tap-tall): the line it sits on, which crops
   what does not fit, leaves it the room above and below. */
@media (pointer: coarse) {
  .meta:has(.status.pick) {
    padding-block: 14px;
    margin-block: -14px;
  }
}
.meta > span:last-child {
  flex: none;
}
.meta > span + span::before {
  content: '·';
  margin-right: 6px;
}
/* The status chip stands apart by its fill: no dot after it. */
.meta > .status + span::before {
  content: none;
}
.meta .stale {
  color: var(--warning);
}
.inline-act,
.split {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ai);
  font: var(--type-ui-caption);
  font-style: normal;
  cursor: pointer;
}
.inline-act {
  margin-left: -6px;
}
.split {
  align-self: flex-start;
  margin-left: -6px;
  color: var(--ink-muted);
}
.inline-act:hover,
.split:hover {
  background: var(--hover);
  color: var(--ink);
}
.when .step {
  font-style: normal;
  color: var(--ink-muted);
}
.story {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.shift {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  min-width: 0;
  overflow: hidden;
  font: var(--type-ui-caption);
  font-weight: 400;
  color: var(--ink-muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}
.shift b {
  font: 600 12px/14px var(--font-mono);
}
.shift.up b:last-child {
  color: var(--success);
}
.shift.down b:last-child {
  color: var(--danger);
}
/* The mark of a description Shiro filled, before its first line. */
.synopsis.filled :deep(.md-text > :first-child)::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 5px;
  border-radius: 50%;
  background: var(--ai);
  vertical-align: middle;
}
.synopsis.filled :deep(.md-text > ul:first-child)::before,
.synopsis.filled :deep(.md-text > ol:first-child)::before {
  display: block;
  margin-bottom: 2px;
}
.count,
.draft {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-right: 8px;
  font: var(--type-ui-caption);
  font-weight: 400;
  color: var(--ink-faint);
}
.draft {
  color: var(--ai);
}
.grade.fair,
.grade.young {
  color: var(--warning);
}
.grade.hard {
  color: var(--danger);
}
</style>
