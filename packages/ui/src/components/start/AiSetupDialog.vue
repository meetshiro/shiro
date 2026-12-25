<script setup lang="ts">
import { bookStep, STYLE_STEP, styleStep, type Attachment } from '@shiro/ai'
import {
  answerWords,
  langOf,
  listRows,
  readPublish,
  type SetupQuestion,
  type TemplateStep,
} from '@shiro/core'
import { DialogContent, DialogDescription, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { MessageSquare, Pause, X } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { styleOffered } from '../../composables/useBookStyle'
import { bookDraftKey, useSparkDraft } from '../../composables/useSparkDraft'
import { composing } from '../../composables/composing'
import { importHandoff } from '../../composables/importHandoff'
import { draftSource } from '../../draftHint'
import { usePlatform } from '../../platform'
import { useAiStore } from '../../stores/ai'
import { useCommentsStore } from '../../stores/comments'
import { useNextScenesStore } from '../../stores/nextScenes'
import { useOutlineDraftStore } from '../../stores/outlineDraft'
import { useSettingUpStore } from '../../stores/settingUp'
import {
  answerMarks,
  useSetupCommentsStore,
  withAnswer,
  withRow,
  type SetupTarget,
} from '../../stores/setupComments'
import {
  SETUP_LOCKED,
  SETUP_NO_MODEL,
  SETUP_LEFT,
  SETUP_OFF,
  SETUP_STOPPED,
  useShiroStore,
} from '../../stores/shiro'
import { stageOf, stepLabelKey, useStartStore } from '../../stores/start'
import { COVER_STEP, NO_COVER, useStartCoverStore } from '../../stores/startCover'
import { useWorkspaceStore } from '../../stores/workspace'
import AiButton from '../base/AiButton.vue'
import ModelNote from '../shell/ModelNote.vue'
import ShiroError from '../shell/ShiroError.vue'
import JobReason from './JobReason.vue'
import SetupScreen, { type SetupMake } from '../home/SetupScreen.vue'
import StartCovers from './StartCovers.vue'
import BookColumns from './BookColumns.vue'
import DraftBook from './DraftBook.vue'
import { bookWords, useDraftStop } from './draftStop'
import DraftReview from './DraftReview.vue'
import WithAiRail from './WithAiRail.vue'
import ShiroVoice from './ShiroVoice.vue'
import OutlineDraftEditor from './OutlineDraftEditor.vue'
import MakingBook from './MakingBook.vue'
import StartFailureNote from './StartFailureNote.vue'
import StartSpark from './StartSpark.vue'
import SetupMargin from './SetupMargin.vue'

// With AI's steps in the book (docs/start-with-ai, "The steps Shiro writes"): the template's own
// setup screen, in the dialog a template's setup comes back in, with the steps Shiro wrote for
// this book. First the book itself (its kind and length, to correct), then Shiro's, every answer
// already given. Reading shows here while it runs; From an idea starts here with Spark. Closing it
// keeps everything, and a strip on the Board says where the setup stands.
const { t, n, locale } = useI18n()
const settingUp = useSettingUpStore()
const start = useStartStore()
const cover = useStartCoverStore()
const workspace = useWorkspaceStore()
const platform = usePlatform()
const ai = useAiStore()

const draft = useOutlineDraftStore()
const shiro = useShiroStore()
const router = useRouter()

/**
 * The outline (docs/start-with-ai, "The outline"): once the book is made, the same sheet asks for
 * it, the chat beside it to change it. Shiro's outline is the writer's draft to shape (drag, rename,
 * add, remove); nothing is in the book until the foot keeps it. Then the beats fill on the same
 * sheet, and its foot drafts the first scenes. The sheet stays until then: no closing it, no veil
 * over the chat.
 */
const onSheet = computed(() => settingUp.onSheet)
/**
 * The outline stage itself, the sheet showing: where an outline is written, waited for or asked
 * again. Never the beats or the draft, where the outline is in the book and none waits: `onSheet`
 * there once asked for a second outline just after Keep.
 */
const outlining = computed(() => settingUp.showing && settingUp.outlining)
/** The beats, once the outline is kept: the same sheet, the book's columns filling. */
const beating = computed(() => settingUp.beating)
/** The first draft, after the beats: the same sheet, each scene's text coming in. */
const drafting = computed(() => settingUp.drafting)
const nextScenes = useNextScenesStore()
/**
 * Shiro is writing the outline, in the setting up's own chat (never the open one, so `shiro.busy`
 * cannot say it): the sheet says so in its middle, never "no outline".
 */
const writing = computed(() => shiro.setupBusy && !draft.chapters.length)
/** Shiro is changing the outline: writing it, or answering a comment on the sheet. */
const changing = computed(() => shiro.setupBusy || comments.busy)
/**
 * The outline did not come: why, as the book's outline file keeps it (read again when the book
 * opens), else from Shiro's last answer in the setting up's chat.
 */
const outlineFailed = computed(() =>
  outlining.value && !draft.chapters.length && !shiro.setupBusy
    ? draft.failed || shiro.setupFailed
    : null,
)
/** Stopped: by the writer, or by opening another book while it was written. */
const halted = (why?: string | null) => why === SETUP_STOPPED || why === SETUP_LEFT
/** The rest of an outline that came short is being written ("Write the rest"). */
const writingRest = computed(() => shiro.outlineWriting && !!draft.chapters.length)
const keeping = computed(() => draft.keeping || start.beatsJob.job?.state === 'running')
const canKeep = computed(
  () => !!draft.chapters.length && !keeping.value && !changing.value && !moving.value,
)
/**
 * Keeps the outline as it now stands and goes on to the beats, on this sheet. Kept straight from
 * the draft, without the Board's Undo notice: going back is a step of the flow, not an undo.
 */
/** Between the keep and the beats: the outline is in the book, the beats step not yet up. */
const moving = ref(false)
async function keep() {
  if (!canKeep.value) return
  moving.value = true
  // Keep belongs to the book it was pressed in: another opened meanwhile, the beats are not set
  // going in that one (SH2).
  const book = workspace.currentId
  try {
    // A write that fails leaves the chapters not written waiting, to keep again: the ones in
    // the book have left the outline.
    const made = await draft.keep().catch(() => null)
    if (!made || made.left || workspace.currentId !== book || draft.chapters.length) return
    if (!made.scenes.length && !made.folders.length) return
    await toBeats(book)
  } finally {
    moving.value = false
  }
}
/** The outline is in the book: on to the beats, on this sheet. */
async function toBeats(book = workspace.currentId) {
  if (!book || book !== workspace.currentId) return
  // AI off, or in the chat only: the outline is kept, the beats wait for AI (the foot says so).
  if (ai.toolsOff) return
  // The outline is the book's now: its comments' Undo is the Board's to give, not theirs.
  comments.settle()
  // The step first, then the run: a run that cannot start no longer left the sheet waiting for
  // good on an empty outline.
  const going = start.fillBeats(t(stepLabelKey('beats')), book).catch(() => {})
  void shiro.guide(t('start.guide.beats'), chatTitle.value, t('start.flow.stage.beats'))
  await Promise.race([until(() => beating.value), going])
}
// The app closed between the keep and the beats: the outline is in the book, nothing is asked
// again, and the sheet goes on to the beats. Once a book: a move that fails is not tried again
// each time it ends, a line of Shiro's added each time.
let resumedFor: string | null = null
watch(
  () =>
    outlining.value &&
    draft.kept &&
    !draft.chapters.length &&
    !draft.loading &&
    !moving.value &&
    !ai.toolsOff,
  async (on) => {
    if (!on || resumedFor === workspace.currentId) return
    resumedFor = workspace.currentId
    moving.value = true
    try {
      await toBeats()
    } finally {
      moving.value = false
    }
  },
  { immediate: true },
)
/** Resolves once `f` holds. */
const until = (f: () => boolean) =>
  new Promise<void>((done) => {
    const stop = watch(f, (v) => v && (stop(), done()), { immediate: true })
  })
/** The job the beats or the draft step runs. */
const runner = computed(() => (drafting.value ? nextScenes.book : start.beatsJob))
const job = computed(() => runner.value.job)
/** Scenes still without beats, or without text: the job stopped, failed, or the book came back. */
/** What Pause says: a passage on its way is written to its end first; pressed again, it stops. */
const pauseKey = computed(() =>
  (drafting.value ? nextScenes.pausing : start.beatsJob.pausing)
    ? 'start.draftPage.pauseNow'
    : 'inline.next.pause',
)
const left = computed(() => {
  void workspace.version
  if (drafting.value) return nextScenes.toWrite().length
  return beating.value ? start.unplanned().length : 0
})
/** The book's words, for the draft's foot: counted as the review counts them. */
const words = computed(() => {
  void workspace.version
  return bookWords()
})
/**
 * What the whole draft will take, said once beside the button that starts it, on a model that
 * costs something (docs/start-with-ai, "Time and cost up front"): about how long, and about what
 * it costs in credits or on the writer's key. Nothing on a model on this computer.
 */
const draftCost = computed(() => {
  if (!beating.value || job.value?.state === 'running') return ''
  void workspace.version
  const e = nextScenes.estimate()
  if (!e || (!e.credits && !e.usd)) return ''
  const m = e.minutes
  const r = Math.round(m / 10) * 10
  const time =
    m < 60
      ? t('start.plan.minutes', { n: n(m) })
      : t('start.plan.hours', { h: n(Math.floor(r / 60)), m: n(r % 60) })
  const cost: string[] = []
  if (e.credits) cost.push(t('start.plan.credits', { n: n(Math.ceil(e.credits / 10) * 10) }))
  if (e.usd) {
    const usd = new Intl.NumberFormat(locale.value, {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: e.usd < 10 ? 2 : 0,
    }).format(e.usd)
    cost.push(t('start.plan.usd', { usd }))
  }
  return t('start.plan.estimate', { time, cost: cost.join(', ') })
})
/** Why the whole draft stands still, said by its card in the book and in one line in the foot. */
const draftStop = useDraftStop()
const stopLine = computed(() => {
  switch (draftStop.kind.value) {
    case 'taste':
      return t('start.flow.waiting')
    case 'paused':
      return t('start.draftPage.paused')
    case 'credits':
      return t('credit.waiting')
    default:
      return t('start.draftPage.failed')
  }
})
/** The foot's Continue writing: whatever gets the stopped draft going again, as its card does. */
function stopGo() {
  if (ai.toolsOff) return
  switch (draftStop.kind.value) {
    case 'taste':
      return tasteGo()
    case 'paused':
      return nextScenes.resumeBook()
    // Credits that came another way (another request held the way on, the month turned): the
    // draft goes on; still short, it waits again.
    case 'credits':
      return nextScenes.book.job?.state === 'paused'
        ? nextScenes.resumeBook()
        : nextScenes.writeBook(t('start.draftPage.kept'))
    default:
      return nextScenes.writeBook(t('start.draftPage.kept'))
  }
}
/** The taste check after the first chapter, its own stop (5A), the rest of the draft waiting. */
const tasting = computed(() => drafting.value && nextScenes.ledger.taste === 'asked')
/**
 * The foot's Continue writing at the taste check: the draft goes on with what the writer said in
 * the check's own card (DraftStop), as it is when they said nothing; comments on the chapter's own
 * words count too (nextScenes.tasteDone).
 */
function tasteGo() {
  if (nextScenes.tasting) return
  return nextScenes.tasteDone(nextScenes.tasteNote, t('start.taste.voiceTitle'))
}
/** Every scene drafted, nothing running: the whole looked over before Write (6A). */
const reviewing = computed(
  () =>
    drafting.value &&
    !left.value &&
    !!Object.keys(nextScenes.drafts).length &&
    (!job.value || job.value.state === 'done'),
)
/** The setting up's chat, where Shiro says each stage (3A). */
const chatTitle = computed(() => t('start.guide.title', { book: title.value }))
// Said as it happens, not again when the sheet opens on it.
watch(
  tasting,
  (v) =>
    v && void shiro.guide(t('start.guide.taste'), chatTitle.value, t('start.flow.stage.draft')),
)
watch(reviewing, (v) => {
  if (v)
    void shiro.guide(
      t('start.guide.done', {
        words: t('start.draftPage.words', { n: n(words.value) }, words.value),
      }),
      chatTitle.value,
      t('start.flow.stage.draft'),
    )
})
/** Resume, from the foot: never with AI off or in the chat only. */
function resume() {
  if (ai.toolsOff) return
  if (drafting.value) void nextScenes.resumeBook()
  else runner.value.resume()
}
function runAgain() {
  if (ai.toolsOff) return
  if (drafting.value) void nextScenes.writeBook(t('start.draftPage.kept'))
  else void start.beatsJob.start(start.unplanned())
}
/** The foot's line: how far the job is, or what is left. */
const progress = computed(() => {
  const j = job.value
  const d = drafting.value
  if (j?.state === 'running')
    // The scene being written, counted from one: never "0 of 5".
    return d
      ? t('start.flow.scene', {
          n: n(Math.min(j.done + 1, j.scenes.length)),
          total: n(j.scenes.length),
        })
      : start.beatsJob.pausing
        ? t('start.beatsPage.pausing')
        : t('start.strip.filling', { done: n(j.done), total: n(j.scenes.length) })
  // The way on pressed with scenes left without beats: the question, until it is answered.
  if (!d && confirmDraft.value && bareScenes.value)
    return t('start.beatsPage.ask', { n: n(bareScenes.value) }, bareScenes.value)
  if (j?.state === 'failed') return t(d ? 'start.draftPage.failed' : 'start.beatsPage.failed')
  // Through to the end, with scenes it could not do: how many, the reason under the foot.
  if (j?.state === 'done' && j.failed.length)
    return d
      ? t('start.draftPage.someFailed', { n: n(j.failed.length) }, j.failed.length)
      : t('start.beatsPage.someFailed', { n: n(j.failed.length) }, j.failed.length)
  // Stopped by Shiro Cloud: the credit card has the way on, and the run goes on by itself after.
  if (!d && j?.state === 'paused' && start.beatsShort) return t('credit.waiting')
  if (left.value)
    return d
      ? t('start.draftPage.left', { n: n(left.value) }, left.value)
      : t('start.beatsPage.left', { n: n(left.value) }, left.value)
  if (d) return t('start.draftPage.done', { n: n(words.value) }, words.value)
  // Scenes without a synopsis get no beats: said, where "Beats filled" passed them over.
  const bare = beating.value ? start.unsynopsised() : 0
  return bare ? t('start.beatsPage.noSynopsis', { n: n(bare) }, bare) : t('start.beatsPage.done')
})
/** Why the run stopped, or why the scenes it could not do were left; null while all is well. */
const jobReason = computed(() => {
  const j = job.value
  if (!j || j.state === 'running') return null
  if (j.state === 'failed') return j.reason
  return j.state === 'done' ? (j.failed[0]?.reason ?? null) : null
})
/**
 * Scenes are left without beats and no run is going (it failed, left some, was paused, or the app
 * closed on it): Fill the beats or Resume is the way on then, and writing the draft a quiet choice.
 */
const beatsShy = computed(() => beating.value && !!left.value && job.value?.state !== 'running')
/**
 * Going on to the draft with scenes left without beats asks first: the draft writes them from
 * their synopsis alone, or not at all without one. Set by the first press, until things change.
 */
const confirmDraft = ref(false)
const bareScenes = computed(() => {
  void workspace.version
  return beating.value ? left.value + start.unsynopsised() : 0
})
watch([bareScenes, () => job.value?.state], () => (confirmDraft.value = false))
/** The foot's notches: every section of the job, those done, the one being written. */
const meter = computed(() => {
  const j = job.value
  if (!j?.scenes.length || j.state === 'failed') return null
  return {
    total: j.scenes.length,
    done: Math.min(j.done, j.scenes.length),
    running: j.state === 'running',
  }
})
/**
 * One live region a stage (round 5; SH6): on the first draft, Shiro's line when it speaks (it names
 * the scene), else the foot's state; the rail's line is never one, and the bar is named by its label.
 */
const footLive = computed(() => !(drafting.value && !!voiceLine.value))
/** On the rail, under the stage the writer is on: how far it is. */
const detail = computed(() => {
  if (beating.value || drafting.value)
    return tasting.value ? t('start.flow.waiting') : progress.value
  if (asking.value && steps.value.length) return `${steps.value[index.value]?.title ?? ''}`
  return ''
})
/** How far the stage the writer is on has gone, 0 to 1: the ensō on the rail draws as much. */
const stageDone = computed(() => {
  void workspace.version
  if (beating.value || drafting.value) {
    const all = workspace.vault?.scenes().length ?? 0
    return all ? (all - left.value) / all : 0
  }
  if (onSheet.value) return draft.chapters.length ? 0.5 : 0.15
  if (start.making) return 0.9
  if (asking.value && steps.value.length) return (index.value + 1) / (steps.value.length + 1)
  if (sparking.value) return sparkSending.value ? 0.8 : 0.25
  return 0.1
})
/** On: from the beats to the first draft; from the draft into Write, the setting up done. */
async function goOn() {
  if (job.value?.state === 'running') return
  // The draft runs on AI: with it off or in the chat only, the foot says so instead.
  if (ai.toolsOff && beating.value) return
  // A scene planned again from its card: its beats are not in yet.
  if (beating.value && start.replanning.length) return
  if (beating.value && bareScenes.value && !confirmDraft.value) {
    confirmDraft.value = true
    return
  }
  if (beating.value) {
    void shiro.guide(t('start.guide.draft'), chatTitle.value, t('start.flow.stage.draft'))
    return void start.writeDraft(t(stepLabelKey('draft')), t('start.draftPage.kept'))
  }
  const id = workspace.currentId
  const scene = await start.finish(t('start.draftPage.kept'))
  // Another book opened meanwhile: Write does not open on it.
  if (id && workspace.currentId === id)
    void router.push({
      name: 'lens',
      params: { projectId: id, lens: 'write' },
      // The first scene on its own, its draft waiting; the stepper goes on to the next.
      ...(scene ? { query: { scene, scope: 'scene' } } : {}),
    })
}
/** From the beats straight to the Board: the setting up ends there, the draft left to the writer. */
async function toBoard() {
  if (job.value?.state === 'running' || start.replanning.length) return
  await start.finish()
  const id = workspace.currentId
  if (id) void router.push({ name: 'lens', params: { projectId: id, lens: 'board' } })
}
/**
 * The outline asked again (it failed, or the app was closed while it waited): the same request
 * when this session made it, else one from what the book now holds.
 */
function askAgain() {
  // An outline the writer emptied stays theirs until one comes: stopped or failed, its editor is
  // still there, and it is never written again by itself.
  void shiro.outlineAgain(asked())
}
/** The outline's request as it can be made again from what the book holds now. */
function asked() {
  const project = workspace.vault?.project
  const premise = [project?.title, project ? readPublish(project).description : '']
    .filter(Boolean)
    .join('\n\n')
  return {
    message: t('start.outlineAsk'),
    title: chatTitle.value,
    outline: {
      premise,
      options: { invent: true },
      title: t('start.outlineAsk'),
      reply: (o: { chapters: unknown[]; fields?: { name: string }[] } | null) =>
        outlineReply(o ? o.chapters.length : 0, o?.fields?.map((f) => f.name) ?? []),
    },
  }
}
/** "Write the rest" of an outline that came short: from the chapter after those waiting. */
function writeRest() {
  void shiro.outlineRest(asked())
}

const open = computed({
  get: () => settingUp.showing,
  set: (o: boolean) => {
    settingUp.showing = o
  },
})
/**
 * The sheet's ✕ (2026-12-03, in place of Finish later): back to Home at any stage,
 * everything kept. A job from the outline on goes on; Reading or the steps being written are
 * cancelled with the book (their reply could not be kept in a closed book), and start again when
 * it opens. The book is not the writer's until With AI is through, so never the book behind: Home
 * says where the setting up stands, and the book opens on it again.
 */
async function later() {
  // What the last keystrokes changed is written before the book closes behind Home.
  await start.flush()
  void router.push('/')
}
const step = computed(() => settingUp.current?.step ?? 'reading')
// A saved state that could not be read shows its failure, not an empty idea box to write over it.
const sparking = computed(() => step.value === 'spark' && start.failed !== 'unloaded')
const title = computed(() => workspace.vault?.project.title || t('home.create.untitled'))

/** The first step, the app's: Reading's kind and length, to correct. */
const first = computed(() => {
  const r = start.state?.reading
  return r
    ? bookStep(
        r,
        start.words,
        {
          title: t('start.book.title'),
          description: t('start.book.description'),
          kind: t('start.book.kind'),
          fiction: t('book.fiction'),
          nonFiction: t('book.nonFiction'),
          length: t('start.book.length'),
          unit: t('start.book.unit'),
          found: (items) => t('start.book.found', { items: items.join(' · ') }),
          template: t('start.book.template'),
          noTemplate: t('start.book.noTemplate'),
        },
        start.templateChoices,
      )
    : null
})
/**
 * The last step, the app's too (docs/start-with-ai, "How it reads"): how the book reads, the
 * styles Shiro wrote with the first lines in each, its pick ticked. Made into a skill at Make.
 */
const style = computed(() => {
  const w = start.state?.written
  if (!w?.style) return null
  const lang = langOf(workspace.vault?.project.language)
  return styleStep(w.style, {
    labels: {
      title: t('start.style.title'),
      description: t('start.style.description'),
      question: t('start.style.question'),
      own: t('start.style.own'),
      ownLine: t('start.style.ownLine'),
      pages: t('start.style.pages'),
      pagesLine: t('start.style.pagesLine'),
      written: t('start.style.written'),
      library: t('start.style.library'),
      shiros: t('start.style.shiros'),
    },
    skills: styleOffered(lang, locale.value),
    pages: start.pagesEnough,
  })
})
/**
 * The cover (docs/start-with-ai, "The cover"): a step of the app's after How it reads, when an
 * image model runs for the writer. Shiro's three are its choices, made while the questions were
 * answered; going on keeps Shiro's pick, and the page says which look it is.
 */
/** The cover step's line under its question: what is there now, never three that did not come. */
const coverLine = computed(() => {
  if (!cover.revealing && cover.list.some((c) => cover.shown(c))) return t('start.cover.line')
  const making =
    cover.revealing || cover.pending || cover.thinking || cover.list.some((c) => c.state === 'busy')
  return making ? t('start.cover.lineMaking') : t('start.cover.lineFailed')
})
/**
 * On the cover question itself: Skip, next to Next, goes on without a cover. Never on the last look,
 * which carries the last step's id, the cover's when there is one.
 */
const onCover = computed(
  () => asking.value && screen.value?.stepId === COVER_STEP && !screen.value?.last,
)
function skipCover() {
  cover.pick(NO_COVER)
  void next()
}
const coverStep = computed<{ steps: TemplateStep[]; ask: SetupQuestion[] } | null>(() => {
  if (!cover.available || !start.state?.written) return null
  const choices = [
    ...cover.list.map((c) => ({ id: c.key, label: c.look || t('start.cover.own') })),
    { id: NO_COVER, label: t('start.cover.none') },
  ]
  return {
    steps: [{ id: COVER_STEP, title: t('start.cover.title'), description: coverLine.value }],
    ask: [
      {
        id: COVER_STEP,
        question: t('start.cover.question'),
        type: 'choice',
        step: COVER_STEP,
        into: COVER_STEP,
        choices,
        default: cover.picked ?? '',
      },
    ],
  }
})
const ready = computed(() => !!first.value && !!start.state?.written)
/** On the steps (SetupScreen): the sheet is the template's sentence page, its cover bled left. */
const asking = computed(() => !onSheet.value && ready.value && !start.making && !sparking.value)
const steps = computed<TemplateStep[]>(() =>
  ready.value
    ? [
        ...first.value!.steps,
        ...start.state!.written!.steps,
        ...(style.value?.steps ?? []),
        ...(coverStep.value?.steps ?? []),
      ]
    : [],
)
const ask = computed<SetupQuestion[]>(() =>
  ready.value
    ? [
        ...first.value!.ask,
        ...start.state!.written!.ask,
        ...(style.value?.ask ?? []),
        ...(coverStep.value?.ask ?? []),
      ]
    : [],
)
/** The stage the writer is on (pick 2A), its name the sheet's title. */
const stage = computed(() => stageOf(step.value))
const stageName = computed(() => t(`start.flow.stage.${stage.value}`))
/** Under the stage's name: what happens in it, at more length than the rail's line. */
const stageLine = computed(() =>
  drafting.value
    ? t('start.draftPage.line')
    : beating.value
      ? t('start.beatsPage.line')
      : onSheet.value
        ? t('start.outlinePage.line')
        : t(`start.flow.stageLine.${stage.value}`),
)
const kicker = computed(() =>
  drafting.value
    ? t('start.draftPage.kicker')
    : beating.value
      ? t('start.beatsPage.kicker')
      : onSheet.value
        ? t('start.outlinePage.kicker')
        : start.state?.reading
          ? t('start.kicker', { kind: start.fiction ? t('book.fiction') : t('book.nonFiction') })
          : t('start.kickerPlain'),
)

/** Every answer: the writer's and Shiro's, each question's default where none is kept. */
const answers = computed<Record<string, string>>({
  get: () => ({
    ...Object.fromEntries(ask.value.map((q) => [q.id, q.default])),
    ...start.answers,
  }),
  set: (a) => {
    const now = answers.value
    const changed = Object.fromEntries(Object.entries(a).filter(([k, v]) => now[k] !== v))
    start.setAnswers(changed)
  },
})
const at = computed<string>({
  get: () =>
    start.state?.at && steps.value.some((x) => x.id === start.state!.at)
      ? start.state.at
      : (steps.value[0]?.id ?? 'book'),
  set: (id) => void start.at(id, steps.value.find((x) => x.id === id)?.title),
})
/**
 * The length's lines: the chapters it makes, each about how long (2026-12-03, chapters set
 * beside the words). Under the chapters, a chapter's words; on the last look, both.
 */
const hints = computed<Record<string, string>>(() => {
  const c = start.chapters
  const out: Record<string, string> = {}
  if (!c) return out
  const w = start.chaptersSet ? start.chapterWords : Math.round(start.words / c)
  const per = n(Math.round(w / (w >= 2000 ? 500 : 100)) * (w >= 2000 ? 500 : 100))
  out.chapters = t('start.book.perChapter', { n: per })
  out.words = t('start.book.chaptersLook', { n: n(c), w: per }, c)
  return out
})

/**
 * The last look's other half (1F): what Make the book will make of the answers, as make() does,
 * in its order. The outline comes after, beside the chat, kept only if the writer keeps it.
 */
const makes = computed<SetupMake[]>(() => {
  if (!ready.value) return []
  const list = (xs: string[]) =>
    new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(xs)
  const out: SetupMake[] = []
  const tpl = start.template
  if (tpl) out.push({ id: 'template', text: t('start.makes.template', { name: tpl.name }) })
  out.push({ id: 'goal', text: t('start.makes.goal', { n: n(start.words) }) })
  const names = start.people.map((p) => p.name.trim()).filter(Boolean)
  if (names.length)
    out.push({
      id: 'cast',
      text: t('start.makes.cast', { names: list(names), n: names.length }, names.length),
    })
  const premise = !!tpl && start.checklist.story.some((x) => x.into === 'note.premise')
  if (start.logline && !premise)
    out.push({ id: 'logline', text: t('start.makes.logline', { name: t('start.loglineNote') }) })
  const a = answers.value
  const noted = steps.value.filter((st) =>
    ask.value.some(
      (q) =>
        q.step === st.id &&
        (q.into === 'note' || q.into === 'questions') &&
        answerWords(q, a[q.id]).trim(),
    ),
  )
  if (noted.length)
    out.push({
      id: 'notes',
      text: t(
        'start.makes.notes',
        { names: list(noted.map((x) => x.title)), n: noted.length },
        noted.length,
      ),
    })
  if (start.movements.length) out.push({ id: 'description', text: t('start.makes.description') })
  if (start.state?.braindump.trim())
    out.push({
      id: 'braindump',
      text: t('start.makes.braindump', { name: t('start.braindumpNote') }),
    })
  const sq = style.value?.ask[0]
  const sid = sq ? (a[STYLE_STEP] ?? sq.default) : ''
  const sname =
    sid === 'describe'
      ? a['style-own']?.trim()
        ? t('start.style.described')
        : ''
      : sid === 'own'
        ? ''
        : (sq?.choices.find((x) => x.id === sid)?.label ?? '')
  if (sname) out.push({ id: 'style', text: t('start.makes.style', { name: sname }) })
  if (cover.keeps) out.push({ id: 'cover', text: t('start.makes.cover') })
  const c = start.chapters
  if (c) out.push({ id: 'outline', text: t('start.makes.outline', { n: n(c) }, c), later: true })
  return out
})

// Reading runs as the dialog opens on it, and writes the steps in the same call; a book that comes
// back read but without its steps has them written here. A failure waits for Try again, and a
// stop that clears by itself (Shiro Cloud's credits, once the writer goes on) runs the step again.
watch(
  [open, step, () => start.state, () => start.busy, () => start.failed],
  () => {
    if (!open.value || sparking.value || start.busy || start.failed || !start.state) return
    if (start.making || onSheet.value) return
    if (!start.state.reading) void start.read()
    else if (!start.state.written) void start.writeSteps()
  },
  { immediate: true },
)
// The cover (docs/start-with-ai, "The cover"): Shiro describes and makes three as soon as the
// steps are written, so they are ready by the last look. Without an image model, nothing runs.
watch(
  [open, ready],
  ([o, r]) => {
    if (o && r) void cover.prepare()
  },
  { immediate: true },
)

// No model, or the keychain locked: nothing failed, so the step runs by itself once that is no
// longer true (a model chosen in Settings, the keychain allowed), and when the sheet opens again.
watch([open, () => ai.locked, () => ai.disabled, () => ai.models], () => {
  if (
    open.value &&
    (start.failed === 'model' || start.failed === 'locked' || start.failed === 'unread')
  )
    start.failed = null
})
/**
 * AI off, or on in the chat only (docs/start-with-ai, "AI off, no model, Local"): nothing runs, and
 * the sheet says so on any step before the Board's, with Turn AI on and Start blank. Turned on, the
 * step runs again by itself.
 */
const aiOff = computed(() => ai.toolsOff && !onSheet.value)
// The outline not asked for want of AI is asked once AI is on again, as the steps before it run.
watch(
  () => ai.toolsOff,
  (off) => {
    if (!off && outlineFailed.value === SETUP_OFF) askAgain()
  },
)
watch(
  [open, aiOff, () => start.failed, () => start.busy, () => start.making],
  () => {
    if (!open.value) return
    if (aiOff.value && !start.failed && !start.busy && !start.making) start.failed = 'off'
    else if (!aiOff.value && start.failed === 'off') start.failed = null
  },
  { immediate: true },
)
/**
 * What was cut to fit the model, said once and plainly: the notes or files longer than it reads
 * whole, of which it reads the start.
 */
const cutLine = computed(() =>
  start.cut.length
    ? t('start.cut.line', {
        items: start.cut.map((name) => name || t('start.cut.notes')).join(', '),
      })
    : '',
)
/** What Reading found: as its reply streams in, then as it was kept. */
const found = computed(
  () => start.state?.reading?.found ?? (start.doing === 'reading' ? start.foundSoFar : []),
)
function retry() {
  if (start.failed === 'unloaded') return void start.load()
  start.failed = null
  if (!start.state?.reading) void start.read()
  else void start.writeSteps()
}
/** Back to the idea, what was given kept: to take a file out or say it another way. */
async function changeIdea() {
  await start.go('spark', t(stepLabelKey('spark')))
  start.failed = null
}
/** A blank book in its place: the setting up ends, the book as New project made it. */
async function startBlank() {
  await start.leave()
}
/**
 * Not now, on the idea step of a book that was there before (From an idea): the setting up ends
 * and the book is as it was, never left behind the sheet with no way back to it.
 */
const existing = computed(() => !!settingUp.current?.existing)
async function notNow() {
  if (sparkSending.value) return
  await start.leave()
}

const screen = ref<InstanceType<typeof SetupScreen>>()
/**
 * Make the book was pressed on the last look: the questions, drawn again when it stops or fails,
 * open there, not on the last step's first question.
 */
const fromLook = ref(false)
watch(screen, (s) => {
  if (s) fromLook.value = false
})
// Made, or another book: the next questions open at their start.
watch([stage, () => workspace.currentId], () => (fromLook.value = false))
const index = computed(() =>
  Math.max(
    0,
    steps.value.findIndex((x) => x.id === at.value),
  ),
)
/** The last look (SetupScreen's own last screen): Make the book. */
const last = computed(() => ready.value && !!screen.value?.last)

// Written, the steps take over from Reading: Home says the step the book is on ("Setting up · The
// book").
watch(ready, (r) => {
  if (r && step.value === 'reading') void start.at(at.value, steps.value[index.value]?.title)
})
// The questions taking Reading's place take the focus too: their first answer, ready to change.
watch(ready, async (r) => {
  if (!r || !open.value) return
  await nextTick()
  screen.value?.focus()
})

/**
 * Next, or Make the book on the last look. Leaving the first step, a kind or a template changed
 * there writes the rest again; so does one changed in place on the last look, before the book is
 * made (it was made on Reading's template all the same, under a page naming the new one).
 */
async function next() {
  if (start.making || !ready.value) return
  const making = last.value
  // While Shiro writes one answer again the writer goes on through the questions; the book is made
  // once it has landed.
  if (start.busy && (start.doing !== 'again' || making)) return
  if (((at.value === 'book' && screen.value?.stepEnds) || making) && !(await start.confirmBook()))
    return
  // A kind or template changed in place on the last look: its questions were written again, and
  // the writer sees them before the book is made from them, at the next press.
  if (making && start.rewrote) return
  // Written again on leaving the first step, the questions are the next ones shown: nothing to
  // say of them on the last look.
  start.rewrote = 0
  // Make the book asks Shiro for its notes, its style and its outline: not with AI off.
  if (making && ai.toolsOff) return void (start.failed = 'off')
  if (making) return void make()
  // Leaving the cover with Next keeps the cover showing picked: the writer's pick from now on.
  if (onCover.value && !start.answers[COVER_STEP] && cover.picked) cover.pick(cover.picked)
  screen.value?.next()
}
function back() {
  screen.value?.back()
}
/** Shiro is at work on more than one answer: the foot waits (one answer written again does not). */
const held = computed(() => start.busy && start.doing !== 'again')
/** Next waits for an answer, as the first run's Continue does; Enter goes on all the same. */
function waitsForAnswer(e: MouseEvent) {
  if (screen.value?.skippable && e.detail > 0) e.preventDefault()
}
/** A list's Set aside or Shiro also sees, as the screen changed them, by question. */
function setRows(which: 'aside' | 'extras', next: Record<string, string[]>) {
  const was = start.state?.[which] ?? {}
  for (const [id, rows] of Object.entries(next))
    if (rows !== was[id]) start.setRows(which, id, rows)
}
/**
 * Enter with the focus on the sheet itself, as after a click on a chip in WebKit, which gives a
 * button no focus: the steps go on, as the foot says. Elsewhere the form and the screen take it.
 */
function onSheetEnter(e: KeyboardEvent) {
  if (e.target !== e.currentTarget || composing(e) || e.defaultPrevented || !asking.value) return
  e.preventDefault()
  // Held, or just after a screen came in: it would go on from a screen not yet seen.
  if (e.repeat || screen.value?.settling()) return
  void next()
}
/** Escape steps back, as on the first run, and never closes the sheet (4A): Finish later does. */
function onEscape(e: KeyboardEvent) {
  e.preventDefault()
  // The Escape that cancels a word being composed is the input method's, not a step back.
  if (composing(e)) return
  // Escape in the line under Another closes that line alone.
  const el = e.target instanceof HTMLElement ? e.target : document.activeElement
  if (el instanceof HTMLElement && el.closest('[data-steer]')) return
  if (onSheet.value || (start.asking && start.doing !== 'again')) return
  if (asking.value && (screen.value?.index ?? 0) > 0) back()
}

/** Make the outline (8A): the back cover lifts away first, then the making begins. */
const leaving = ref(false)
async function make() {
  if (leaving.value) return
  leaving.value = true
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  if (still && !still.matches) await new Promise((r) => setTimeout(r, 360))
  try {
    await doMake()
  } finally {
    leaving.value = false
  }
}
async function doMake() {
  fromLook.value = true
  await start.make({
    braindump: t('start.braindumpNote'),
    logline: t('start.loglineNote'),
    synopsis: t('start.synopsisNote'),
    outline: t('start.outlineAsk'),
    step: t(stepLabelKey('outline')),
    chat: chatTitle.value,
    stage: t('start.flow.stage.outline'),
    steps: Object.fromEntries(steps.value.map((x) => [x.id, x.title])),
    reply: outlineReply,
    styleTitle: t('start.plan.styleTitle'),
    history: t('start.makeHistory'),
  })
}
/** Shiro's line over its outline: the ratings it proposed are said once, the cards show them. */
function outlineReply(k: number, rated: string[]) {
  return [
    t('start.outlineDone', { n: k }, k),
    rated.length === 1 && t('start.outlineRated.one', { name: rated[0] }),
    rated.length > 1 && t('start.outlineRated.two', { a: rated[0], b: rated[1] }),
  ]
    .filter(Boolean)
    .join('\n\n')
}

// ---------------------------------------------------------------- Spark, in a book that was there

const sparkEl = ref<InstanceType<typeof StartSpark>>()
/**
 * What the writer tells Shiro is kept for the book until Read it: the dialog closed and opened
 * again, or the app quit, it is still there. An encrypted book's stays in memory (useSparkDraft).
 */
const sparkDraft = useSparkDraft({
  key: () => (sparking.value && workspace.currentId ? bookDraftKey(workspace.currentId) : null),
  sealed: () => !!workspace.current?.e2e,
  initial: () => ({
    text: start.state?.braindump ?? '',
    files: (start.state?.files ?? []).map((att, id) => ({
      id,
      name: att.name,
      kind: att.kind,
      att,
    })),
  }),
})
/** Set from the press until Reading has started: the words, the button and Cmd+Enter wait. */
const sparkSending = ref(false)
// Files dropped on the chat's box: the idea box takes them once it is open on its draft and the
// Notebook they are saved in is open.
watch(
  [sparkEl, () => start.handed, () => workspace.world, () => sparkDraft.loaded.value],
  ([el, hand, w, loaded]) => {
    if (!el || !hand.length || !w || !loaded) return
    start.handed = []
    void el.add(hand)
  },
)
async function onSpark(text: string, _files: File[], saved: Attachment[]) {
  if (sparkSending.value) return
  sparkSending.value = true
  try {
    await start.spark(text, saved, t(stepLabelKey('reading')))
    await sparkDraft.done()
    sparkDraft.reset()
  } finally {
    sparkSending.value = false
  }
}

/**
 * A file given to the idea that looks like a manuscript: Home's From a file or folder takes it, as
 * if just picked there, and makes a book of it (docs/start-with-ai, "Spark").
 */
function importDraft(f: File) {
  importHandoff.value = draftSource(f)
  void router.push({ name: 'home' })
}

/** What the status line says while Shiro works. */
const working = computed(() => {
  if (start.doing === 'writing') return t('start.reading.writing')
  const files = start.state?.files.length ?? 0
  return files ? t('start.reading.busyFiles', { n: n(files) }, files) : t('start.reading.busy')
})

// ---------------------------------------------------------------- Shiro's voice (one conversation)
/** Shiro's line said before this sheet opened: not said on the sheet again. */
const before = shiro.setupSaid?.id ?? null
/**
 * Shiro's newest line in the chat, from the outline on: it stays on the sheet and is in the chat
 * at once, the same words in both places (2026-12-04, no flight between them).
 */
const fresh = computed(() => {
  const s = shiro.setupSaid
  return s && s.id !== before && (onSheet.value || beating.value || drafting.value) ? s : null
})
/**
 * What Shiro says on the sheet, where the stage's help line was (picks 1A, 4A): what it is doing
 * while it works, else its newest line, in the chat's words.
 */
const voiceLine = computed<{ text: string; busy: boolean } | null>(() => {
  // The taste check asks in the chat, its question kept on the sheet above the chapter.
  if (tasting.value && nextScenes.tasting) return { text: t('start.voice.tasting'), busy: true }
  // Keeping says how far it is, scene by scene.
  if (outlining.value && moving.value && draft.keepProgress?.total)
    return { text: t('start.voice.keepingCount', { ...draft.keepProgress }), busy: true }
  // A long outline, written part by part, says how far it is; its rest too.
  if (outlining.value && (writing.value || writingRest.value) && shiro.outlineProgress)
    return { text: t('start.voice.outlineCount', { ...shiro.outlineProgress }), busy: true }
  if (outlining.value && (writing.value || moving.value))
    return {
      text: moving.value ? t('start.voice.keeping') : withMissed(t('start.voice.outline')),
      busy: true,
    }
  // Not there yet, and nothing failed: about to be written (the moment before the call starts).
  // Emptied by the writer, it is theirs to fill: nothing is being written.
  if (outlining.value && !draft.chapters.length && !outlineFailed.value && !draft.emptied)
    return { text: withMissed(t('start.voice.outline')), busy: true }
  // A comment changing the outline: Shiro says it is reading it, over the outline.
  if (outlining.value && comments.busy) return { text: t('start.voice.commenting'), busy: true }
  if (tasting.value) return { text: t('start.guide.taste'), busy: false }
  // The draft written into the book on the sheet: what Shiro is doing, step by step, over it, so
  // a page that waits never looks stuck (2026-12-04).
  if (drafting.value && settingUp.streaming) return doing.value
  // Stopped on a section: why, and the way on.
  if (drafting.value && job.value?.state === 'failed')
    return {
      text: nextScenes.stalled
        ? t('start.draftPage.stalled')
        : t('start.draftPage.stopped', { title: stoppedOn.value }),
      busy: false,
    }
  if (fresh.value) return { text: fresh.value.text, busy: false }
  if (onSheet.value || beating.value || drafting.value) return null
  if (sparking.value) return { text: t('start.voice.idea'), busy: false }
  if (start.making) return { text: makingLine.value, busy: true }
  if (start.failed) return null
  return { text: working.value, busy: start.busy || !ready.value }
})
/** The whole draft as it is written: the section Shiro is on and what it does there. */
const doing = computed<{ text: string; busy: boolean }>(() => {
  if (job.value?.state === 'paused') return { text: t('start.draftPage.paused'), busy: false }
  if (nextScenes.pausing) return { text: t('start.draftPage.pausing'), busy: true }
  void workspace.version
  const l = nextScenes.live
  const title = (l && workspace.vault?.node(l.scene)?.title) || ''
  const phase = l?.phase
  const text =
    phase === 'reading'
      ? t('start.draftPage.reading')
      : phase === 'brief' && title
        ? t('start.draftPage.planning', { title })
        : phase === 'writing' && title
          ? t('start.draftPage.writingScene', { title })
          : phase === 'checking'
            ? t('start.draftPage.noting')
            : phase === 'planning'
              ? t('start.draftPage.planningBook')
              : phase === 'chapter'
                ? t('start.draftPage.checking')
                : phase === 'comments'
                  ? t('start.draftPage.comments')
                  : t('start.draftPage.streaming')
  return { text, busy: true }
})
/** The section the draft stopped on: the first one not drafted. */
const stoppedOn = computed(() => {
  const id = draftStop.stopAt.value
  return (id && workspace.vault?.node(id)?.title) || ''
})
/**
 * The style picked could not be made (no model to learn a voice, out of credits): said in the line
 * the writer sees from then on while the book is made, and first on the outline's stage.
 */
const styleMissed = computed(() => {
  const l = start.makeLog
  if (!l.styleMissed) return ''
  return l.style
    ? t('start.phases.styleMissed', { name: l.style })
    : t('start.phases.styleMissedNone')
})
const withMissed = (line: string) => (styleMissed.value ? `${styleMissed.value}. ${line}` : line)
/** Making the book, said step by step (pick 3A): the people named as they are met. */
const makingLine = computed(() => {
  const p = start.made
  if (!p) return t('start.voice.making')
  const e = start.makeLog.entries.at(-1)
  if (p === 'cast' && e) return t('start.voice.steps.met', { name: e.name })
  const line = t(`start.voice.steps.${p === 'cast' && !start.fiction ? 'castNonFiction' : p}`)
  return p === 'style' || p === 'cover' || p === 'outline' ? withMissed(line) : line
})
/** Reading and writing the steps: nothing else on the sheet, so Shiro speaks in its middle. */
const reading = computed(
  () =>
    !onSheet.value &&
    !beating.value &&
    !drafting.value &&
    !sparking.value &&
    !start.making &&
    !ready.value,
)
/**
 * Nothing else on the sheet while Shiro works (reading, making the book, writing the outline): its
 * words alone in the middle, the cover staying in the rail (2026-12-03).
 */
const centred = computed(
  () =>
    reading.value ||
    (start.making && !start.failed) ||
    (outlining.value && !draft.chapters.length && !moving.value && !draft.emptied),
)
/** The chat's place beside the outline, from before comments: the outline alone now (1A). */
const beside = computed(() => onSheet.value)

// ---------------------------------------------------------------- comments (one way to talk)
/**
 * With AI talks through comments (2026-12-04, picks 1A to 7A): Suggest a change, a row's
 * bubble, a chapter's or a scene's open one in the margin, and Shiro answers under it, changing
 * the answer or the outline at once, with Undo.
 */
const comments = useSetupCommentsStore()
const frameEl = ref<HTMLElement | null>(null)
/** The margin holds a comment on this stage: the stage keeps clear of it. */
const margined = ref(false)
function suggestChange(q: SetupQuestion) {
  comments.start({ kind: 'question', q: q.id })
}
/** The questions Shiro wrote, by id. */
const questionOf = (id: string) => start.written.find((x) => x.id === id) ?? null
/** A row's name ("Low tide"), from "Name: what it covers". */
const rowName = (row: string) => row.split(/\s?[:：]\s/)[0]!.trim()
/** What a comment is on, for its card away from it (a phone) and for Shiro. */
function aboutOf(tg: SetupTarget): string {
  if (tg.kind === 'passage')
    return `“${tg.quote.length > 60 ? `${tg.quote.slice(0, 60)}…` : tg.quote}”`
  if (tg.kind === 'question') {
    const q = questionOf(tg.q)
    if (tg.row === undefined) return q?.question ?? ''
    // The row by its words, wherever it has moved.
    const rows = listRows(start.state?.answers?.[tg.q] ?? q?.default ?? '')
    const at = tg.text !== undefined ? rows.indexOf(tg.text) : tg.row
    const words = tg.text ?? rows[tg.row] ?? ''
    return t('start.comments.about.row', { n: (at < 0 ? tg.row : at) + 1, name: rowName(words) })
  }
  const ci = draft.chapters.findIndex((c) => c.key === tg.chapter)
  const ch = draft.chapters[ci]
  if (!ch) return t('start.comments.about.outline')
  const chapter = t('start.comments.about.chapter', {
    n: ci + 1,
    name: draft.headOf(ch).title || ch.title,
  })
  const sc = tg.scene ? ch.scenes.find((x) => x.key === tg.scene) : null
  return sc ? t('start.comments.about.scene', { name: sc.title, chapter }) : chapter
}
/** Resolves once the outline being written has come (or the comment was stopped meanwhile). */
function restWritten(signal: AbortSignal) {
  return new Promise<void>((done) => {
    const end = () => {
      off()
      done()
    }
    const off = watch(
      () => shiro.outlineWriting,
      (w) => !w && end(),
    )
    signal.addEventListener('abort', end, { once: true })
  })
}
comments.answer = async (th, text, o) => {
  const tg = th.target
  // Words of the first chapter: a comment of the book's own on them, which Shiro takes up with the
  // answer as the writer goes on (6C): rules for the chapters to come, and its reply in Write.
  if (tg.kind === 'passage') {
    const writer = th.turns.at(-1)?.author ?? ''
    const made = await useCommentsStore().add(tg.scene, tg.quote, `@Shiro ${text}`, writer)
    await nextScenes.hold(made.id)
    return { text: t('start.comments.passageHeld') }
  }
  // A question: its answer, or one row of it, written again with what the writer said. One is
  // written again at a time: a comment sent while Shiro writes the styles or the steps waits.
  if (tg.kind === 'question') {
    await whenFree(o.signal)
    const q = questionOf(tg.q)
    const s = start.state
    if (!q || !s || o.signal.aborted) return null
    // That question's answer and its marks, as they were: Undo puts back only those.
    const was = answerMarks(s, q.id)
    const answerNow = () => start.state?.answers?.[q.id] ?? q.default
    const before = answerNow()
    // A row: found by its words, which the thread keeps as the rows move.
    const old = tg.row === undefined ? null : (tg.text ?? listRows(before)[tg.row] ?? null)
    let fresh: string | null = null
    const got = await start.again(q, {
      note: text,
      ...(tg.row !== undefined ? { row: tg.row } : {}),
      ...(old !== null ? { text: old } : {}),
      signal: o.signal,
      rewrote: (r) => (fresh = r),
    })
    // Stopped, or the thread let go of: the reply is dropped, and nothing is said.
    if (o.signal.aborted) return null
    if (got === null) {
      const changed = old !== null ? !listRows(answerNow()).includes(old) : answerNow() !== before
      return { text: t(changed ? 'start.comments.changed' : 'start.comments.failed'), error: true }
    }
    if (old !== null && fresh !== null) {
      const row: string = fresh
      const done = t('start.comments.rowDone', {
        n: listRows(got).indexOf(row) + 1,
        name: rowName(row),
      })
      comments.retarget(th.id, row)
      say(done)
      return {
        text: done,
        // That row alone goes back: the others stay as the writer has them since.
        undo: () => putRowBack(q, row, old, th.id),
        undoable: () => listRows(answerNow()).includes(row),
      }
    }
    say(`${q.question} · ${t('start.comments.answerDone')}`)
    return {
      text: t('start.comments.answerDone'),
      undo: () => {
        if (start.state) start.patch(withAnswer(start.state, was))
      },
    }
  }
  // While "Write the rest" adds chapters, a comment waits for them: an answer with a whole new
  // outline would otherwise land under the chapters still coming.
  if (shiro.outlineWriting) await restWritten(o.signal)
  if (o.signal.aborted) return null
  // The outline: Shiro changes it with its outline tools, in place.
  const back = draft.chapters
  const ratings = draft.fields
  const from = draft.from
  const before = draft.revision
  const r = await shiro.runSetupComment({
    text,
    about: tg.chapter || tg.scene ? aboutOf(tg) : t('start.comments.about.outline'),
    thread: th.turns.slice(0, -1).map((x) => ({ shiro: x.shiro, text: x.text })),
    signal: o.signal,
    onText: o.onText,
  })
  if (!r) return { text: t('start.comments.noModel'), error: true }
  const changed = draft.revision !== before
  // Undo while the outline is as this change left it: then it puts back the outline and the
  // ratings as they were, and takes nothing made since with it.
  const after = draft.revision
  return {
    text:
      r.error ??
      (r.text || t(changed ? 'start.comments.outlineDone' : 'start.comments.outlineSame')),
    model: r.model,
    error: !!r.error,
    undo: changed ? () => draft.restore(back, from, ratings) : null,
    undoable: changed ? () => draft.revision === after : null,
  }
}
/** Waits until no other call of Shiro's runs (the styles, the steps), or until stopped. */
function whenFree(signal: AbortSignal) {
  return new Promise<void>((done) => {
    if (!start.busy || signal.aborted) return done()
    const end = () => {
      off()
      signal.removeEventListener('abort', end)
      done()
    }
    const off = watch(
      () => start.busy,
      (b) => !b && end(),
    )
    signal.addEventListener('abort', end)
  })
}
/** Undo on a row Shiro wrote again: its words before, in its place now; the rest as they are. */
function putRowBack(q: SetupQuestion, now: string, old: string, thread: string) {
  const back = start.state && withRow(start.state, q.id, now, old, q.default)
  if (!back) return
  start.patch(back)
  comments.retarget(thread, old)
}
/** An answer Shiro wrote again, said to a screen reader as it lands: the card says it to the eye. */
const said = ref('')
function say(text: string) {
  said.value = ''
  void nextTick(() => (said.value = text))
}
/**
 * On the outline stage with no outline, none being written and none failed (the app was closed
 * while it waited, and the outline with it): Shiro writes it again by itself, the sheet saying so,
 * instead of showing an empty stage. A moment's wait first: the outline's call starts as the stage
 * opens.
 */
const idle = computed(
  () =>
    open.value &&
    outlining.value &&
    !draft.chapters.length &&
    // The writer emptied it, to build it by hand: asked again only when they ask.
    !draft.emptied &&
    // What waited in the book is being read: it may be there.
    !draft.loading &&
    !shiro.setupBusy &&
    !shiro.setupFailed &&
    // Stopped or failed before the app closed, as the book's file says: Try again, never by itself.
    !draft.failed &&
    !moving.value &&
    !start.making,
)
let idleTimer: ReturnType<typeof setTimeout> | null = null
watch(
  idle,
  (i) => {
    if (idleTimer) clearTimeout(idleTimer)
    idleTimer = i ? setTimeout(() => idle.value && askAgain(), 1500) : null
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  comments.answer = null
  if (idleTimer) clearTimeout(idleTimer)
})
// Once Shiro has read the notes and written its questions, it says what it found, in the chat
// the outline will open on (5A): the conversation starts with the book.
watch(ready, (r, was) => {
  const found = start.state?.reading?.found ?? []
  if (r && was === false)
    void shiro.guide(
      found.length
        ? t('start.guide.read', { found: found.join(' · ') })
        : t('start.guide.readPlain'),
      chatTitle.value,
      t('start.flow.stage.questions'),
    )
})

/**
 * Enter goes on from anywhere in the step but a button or a field that keeps it. Only the sheet's
 * own form: a comment's form in the draft's book is a form too, and its send reached this one and
 * ended With AI with the book half drafted.
 */
function onSubmit(e: Event) {
  if (e.target !== e.currentTarget) return
  // The taste check is answered in the chat; Enter on the sheet does not skip it.
  if (tasting.value) return
  else if (beating.value || drafting.value) void goOn()
  else if (onSheet.value) void keep()
  else if (sparking.value) sparkEl.value?.read()
  else void next()
}
</script>

<template>
  <!-- One modality from the idea to the first draft (SH4): never reka's modal, which kept the
       credit card and the notices under its veil and out of reach, and remounted the sheet at the
       first question. Before the book is made the shell behind is inert (settingUp.holding), and
       the veil is the sheet's own. -->
  <DialogRoot v-model:open="open" :modal="false">
    <DialogPortal>
      <div v-if="!beside" class="shiro-overlay" aria-hidden="true" />
      <DialogContent
        class="shiro-dialog ai-setup"
        :class="{ outlining: beside, margined }"
        data-testid="setting-up-sheet"
        @escape-key-down="onEscape"
        @keydown.enter="onSheetEnter"
        @keydown="sparking && sparkEl?.catchKey($event)"
        @interact-outside="$event.preventDefault()"
      >
        <!-- One sheet from the idea to the first draft (pick 7A): the rail on its left says where
             the writer is (1A), the stage on its right, its way on at its foot (4A). No ✕: Finish
             later, at the foot, closes it, keeping everything. -->
        <!-- Closing goes to Home (a ✕, as the app's other sheets): never the book behind. -->
        <button
          v-if="!start.making"
          type="button"
          class="sheet-close"
          :aria-label="t('start.flow.close')"
          :title="t('start.flow.close')"
          data-testid="setting-up-close"
          @click="later"
        >
          <X :size="20" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <div class="sheet-shell">
          <WithAiRail :detail="detail" :progress="stageDone" />
          <form
            ref="frameEl"
            class="frame"
            :class="{ asking, outlining: onSheet, drafting }"
            @submit.prevent="onSubmit"
          >
            <!-- On the questions, the question alone in the middle (round 3 pick 2A): the stage's
                 name and kicker are for screen readers, the rail says where the writer is. -->
            <template v-if="asking || centred">
              <DialogTitle class="sr-only">{{ title }}</DialogTitle>
              <DialogDescription class="sr-only">{{ kicker }}</DialogDescription>
            </template>
            <header v-else class="head">
              <DialogTitle class="title" data-testid="with-ai-stage-title">{{
                stageName
              }}</DialogTitle>
              <DialogDescription class="sr-only">{{ stageLine }}</DialogDescription>
              <!-- Shiro says it, where the stage's help line was (1A); the story ledger has its
                   own words. -->
              <ShiroVoice v-if="voiceLine" :text="voiceLine.text" :busy="voiceLine.busy" />
            </header>

            <div class="body">
              <template v-if="drafting">
                <!-- Every scene drafted: a look at the whole before Write (6A). -->
                <DraftReview v-if="reviewing" class="focus-area" />
                <!-- The whole book as Shiro writes it, to read and comment anywhere (1A, 7A); after
                     the first chapter, the same book stops on it for how it reads (5A), so nothing
                     changes on the sheet but the foot. -->
                <DraftBook v-else :tasting="tasting" class="focus-area" />
              </template>
              <BookColumns v-else-if="beating" show="beats" class="columns" />
              <template v-else-if="onSheet">
                <template v-if="draft.chapters.length || moving || (draft.emptied && !writing)">
                  <!-- A long outline that came short: how many came, why the rest did not, and
                       the way to ask for it from the next chapter. -->
                  <div
                    v-if="draft.short && draft.chapters.length && !moving"
                    class="outline-short"
                    data-testid="setting-up-outline-short"
                  >
                    <p class="came">
                      {{
                        t('start.outlinePage.came', {
                          n: draft.chapters.length,
                          m: draft.short.asked,
                        })
                      }}
                      <button
                        v-if="writingRest"
                        type="button"
                        class="link again"
                        data-testid="setting-up-outline-stop"
                        @click="shiro.stopOutline()"
                      >
                        {{ t('shiro.stop') }}
                      </button>
                      <button
                        v-else
                        type="button"
                        class="link again"
                        data-testid="setting-up-outline-rest"
                        :disabled="changing"
                        @click="writeRest"
                      >
                        {{ t('start.outlinePage.writeRest') }}
                      </button>
                    </p>
                    <ShiroError
                      v-if="!writingRest && draft.short.why && !halted(draft.short.why)"
                      :error="draft.short.why"
                      :say="{ other: t('start.outlinePage.failed') }"
                    />
                  </div>
                  <!-- Emptied by the writer, then asked again: why it did not come, the editor
                       still theirs below. -->
                  <div
                    v-else-if="draft.emptied && outlineFailed"
                    class="outline-short"
                    data-testid="setting-up-outline-failed"
                  >
                    <StartFailureNote v-if="outlineFailed === SETUP_OFF" off :retry="false" />
                    <p v-else-if="halted(outlineFailed)" class="came">
                      {{
                        t(`start.outlinePage.${outlineFailed === SETUP_LEFT ? 'left' : 'stopped'}`)
                      }}
                    </p>
                    <ShiroError
                      v-else
                      :error="outlineFailed"
                      :say="{ other: t('start.outlinePage.failed') }"
                    />
                  </div>
                  <OutlineDraftEditor class="columns" @again="askAgain" />
                </template>
                <section v-else class="reading" data-testid="setting-up-outline-waiting">
                  <!-- It did not come: why, and Try again, as the other stages say it. -->
                  <div v-if="outlineFailed" class="start-failure">
                    <!-- AI off, or in the chat only: Turn AI on, and the outline is asked then. -->
                    <StartFailureNote v-if="outlineFailed === SETUP_OFF" off :retry="false" />
                    <!-- Stopped by the writer: said, with the way to ask again. -->
                    <p v-else-if="halted(outlineFailed)" class="stopped">
                      {{
                        t(`start.outlinePage.${outlineFailed === SETUP_LEFT ? 'left' : 'stopped'}`)
                      }}
                      <button
                        type="button"
                        class="link again"
                        data-testid="setting-up-outline-again"
                        @click="askAgain"
                      >
                        {{ t('shiro.errors.tryAgain') }}
                      </button>
                    </p>
                    <template
                      v-else-if="outlineFailed === SETUP_NO_MODEL || outlineFailed === SETUP_LOCKED"
                    >
                      <ModelNote
                        :kind="outlineFailed === SETUP_LOCKED ? 'locked' : 'noModel'"
                        @allowed="askAgain"
                      />
                      <button
                        type="button"
                        class="link again"
                        data-testid="setting-up-outline-again"
                        @click="askAgain"
                      >
                        {{ t('shiro.errors.tryAgain') }}
                      </button>
                    </template>
                    <ShiroError
                      v-else
                      :error="outlineFailed"
                      :say="{ other: t('start.outlinePage.failed') }"
                      retry
                      @retry="askAgain"
                    />
                    <!-- The book is made: the way out is the Board, to outline it by hand. -->
                    <p class="ways-out">
                      <button
                        type="button"
                        class="link other"
                        data-testid="setting-up-outline-board"
                        @click="toBoard"
                      >
                        {{ t('start.beatsPage.board') }}
                      </button>
                    </p>
                  </div>
                  <!-- While it writes, Shiro says so in the middle, as at every stage, with Stop. -->
                  <template v-else-if="voiceLine">
                    <ShiroVoice class="centred" :text="voiceLine.text" :busy="voiceLine.busy" />
                    <button
                      v-if="writing"
                      type="button"
                      class="shiro-button quiet"
                      data-testid="setting-up-outline-stop"
                      @click="shiro.stopOutline()"
                    >
                      {{ t('shiro.stop') }}
                    </button>
                  </template>
                </section>
              </template>

              <StartSpark
                v-else-if="sparking && start.failed !== 'off'"
                ref="sparkEl"
                :keeper="sparkDraft"
                :locked="sparkSending"
                @read="onSpark"
                @import="importDraft"
              />

              <!-- Make the book: the book filling up, its steps ticked as it goes. -->
              <section v-else-if="start.making" class="reading">
                <ShiroVoice
                  v-if="voiceLine && centred"
                  class="centred"
                  :text="voiceLine.text"
                  :busy="voiceLine.busy"
                />
                <MakingBook />
              </section>

              <SetupScreen
                v-else-if="ready"
                ref="screen"
                v-model:answers="answers"
                v-model:step="at"
                :from-look="fromLook"
                :steps="steps"
                :ask="ask"
                :material="start.material"
                :asking="start.asking"
                :asking-part="start.askingPart"
                :asking-row="start.askingRow"
                :aside="start.state?.aside ?? {}"
                :extras="start.state?.extras ?? {}"
                :hints="hints"
                chapters-for="words"
                :chapters-guess="start.chaptersGuess"
                :language="langOf(workspace.vault?.project.language)"
                look
                alone
                :makes="makes"
                :class="{ leaving }"
                @change="suggestChange"
                @styles="void start.writeStyles()"
                @update:aside="setRows('aside', $event)"
                @update:extras="setRows('extras', $event)"
              >
                <template #cover>
                  <StartCovers @again="next" />
                </template>
              </SetupScreen>

              <!-- Reading, then the steps being written. -->
              <section v-else class="reading" data-testid="start-reading">
                <!-- Reading: Shiro says what it is doing in the middle of the sheet, where you are
                     looking (1A, 4A); a stop says why. -->
                <ShiroVoice
                  v-if="voiceLine && !(start.failed && !start.busy)"
                  class="centred"
                  :text="voiceLine.text"
                  :busy="voiceLine.busy"
                />
                <StartFailureNote v-else-if="start.failed" @retry="retry" />
                <!-- A step that cannot succeed (files too long for the model, no model to be had,
                     the month's credits used, AI off) is never a dead end: back to the idea with
                     what was given, or a blank book. Never for a saved state that could not be
                     read: leaving would end the setting up it still holds. -->
                <p
                  v-if="start.failed && start.failed !== 'unloaded' && !start.busy"
                  class="ways-out"
                >
                  <button
                    v-if="start.failed !== 'off'"
                    type="button"
                    class="link other"
                    data-testid="start-change-idea"
                    @click="changeIdea"
                  >
                    {{ t('start.changeIdea') }}
                  </button>
                  <button
                    type="button"
                    class="link other"
                    data-testid="start-blank"
                    @click="startBlank"
                  >
                    {{ t('start.startBlank') }}
                  </button>
                </p>
                <!-- What Reading found, as its reply comes in, then as it was kept. -->
                <ul v-if="found.length" class="found">
                  <li v-for="f in found" :key="f">{{ f }}</li>
                </ul>
                <p v-if="cutLine" class="cut-note" data-testid="start-cut">{{ cutLine }}</p>
              </section>
            </div>
            <p
              v-if="ready && cutLine && !start.making && !onSheet && !sparking"
              class="foot-failed cut-note"
              data-testid="start-cut"
            >
              {{ cutLine }}
            </p>

            <p
              v-if="ready && last && start.rewrote && !start.making && !start.busy"
              class="foot-failed cut-note"
              role="status"
              data-testid="start-rewrote"
            >
              {{ t('start.rewrote', { n: start.rewrote }, start.rewrote) }}
            </p>
            <StartFailureNote
              v-if="ready && start.failed && !start.making"
              class="foot-failed"
              :retry="false"
              blank
              @blank="startBlank"
              @retry="start.failed = null"
            />
            <!-- AI off, or in the chat only, once the book is made: the outline can be kept, and
                 nothing runs on a model until AI is on (the outline says it in its middle). -->
            <StartFailureNote
              v-if="onSheet && ai.toolsOff && outlineFailed !== SETUP_OFF"
              class="foot-failed"
              off
              :retry="false"
            />
            <!-- Why the beats or the draft stopped, or left scenes it could not do: Try again
                 takes those last. -->
            <JobReason
              v-if="(beating || drafting) && jobReason"
              class="foot-failed"
              :reason="jobReason"
              :say="t(drafting ? 'start.draftPage.why' : 'start.beatsPage.why')"
              @retry="runAgain"
            />
            <!-- Shiro's notes on the story so far failed again and again: the draft goes on
                 without them, and says so once. -->
            <p
              v-if="drafting && nextScenes.notesOff"
              class="foot-failed notes-off"
              role="status"
              data-testid="draft-notes-off"
            >
              {{ t('start.draftPage.notesOff') }}
            </p>

            <!-- One foot at every stage (pick 4A): where things stand in the middle, Back, a quiet
               way, the Enter hint and the primary on the right. The ✕ closes, in the corner. -->
            <footer class="foot">
              <!-- Stopped, for any reason (pick 5D): the card in the book has the way on; the foot
                   says why in one line and brings the card back into view. -->
              <template v-if="drafting && draftStop.kind.value">
                <span
                  class="or stop-line"
                  :role="footLive ? 'status' : undefined"
                  data-testid="setting-up-job-state"
                  ><span class="stop-dot" :class="draftStop.kind.value" aria-hidden="true" />{{
                    stopLine
                  }}</span
                >
                <span class="spacer" />
                <!-- Continue writing (2026-12-05): the card's way on, from the foot. Out of
                     credits too: the credit card may hold another request's way on. -->
                <button
                  type="button"
                  class="shiro-button"
                  :class="draftStop.kind.value === 'taste' ? 'primary' : 'quiet'"
                  data-testid="draft-stop-go"
                  :disabled="draftStop.kind.value === 'taste' && nextScenes.tasting"
                  @click="stopGo"
                >
                  {{
                    t(
                      draftStop.kind.value === 'taste' && nextScenes.tasting
                        ? 'start.taste.going'
                        : 'start.stop.go',
                    )
                  }}
                </button>
                <button
                  v-if="draftStop.kind.value !== 'taste'"
                  type="submit"
                  class="shiro-button primary"
                  data-testid="setting-up-open-write"
                >
                  {{ t('start.draftPage.open') }}
                </button>
              </template>
              <template v-else-if="beating || drafting">
                <!-- Pause sits with how far it is, on the left (2026-12-05): a round
                     outlined icon, never the filled button on the right, which always means the way
                     on. A passage on its way is written to its end first; pressed again, it stops,
                     and says so in words. -->
                <button
                  v-if="job?.state === 'running'"
                  type="button"
                  class="pause-ring"
                  :class="{ pausing: drafting ? nextScenes.pausing : start.beatsJob.pausing }"
                  :aria-label="t(pauseKey)"
                  :title="t(pauseKey)"
                  data-testid="setting-up-job-pause"
                  @click="drafting ? nextScenes.pauseBook() : runner.pause()"
                >
                  <Pause :size="14" :stroke-width="2" aria-hidden="true" /><span
                    v-if="drafting ? nextScenes.pausing : start.beatsJob.pausing"
                    >{{ t(pauseKey) }}</span
                  >
                </button>
                <!-- How far it is (2026-12-04): one notch a section, the one being
                     written filling, its words beside them. -->
                <div v-if="meter" class="meter">
                  <span
                    id="setting-up-meter-label"
                    class="meter-label"
                    :role="footLive ? 'status' : undefined"
                    data-testid="setting-up-job-state"
                    >{{ progress }}</span
                  >
                  <span
                    class="notches"
                    :class="{ fine: meter.total > 24 }"
                    role="progressbar"
                    :aria-valuemin="0"
                    :aria-valuemax="meter.total"
                    :aria-valuenow="meter.done"
                    aria-labelledby="setting-up-meter-label"
                  >
                    <i
                      v-for="k in meter.total"
                      :key="k"
                      :class="{ done: k <= meter.done, now: meter.running && k === meter.done + 1 }"
                    />
                  </span>
                </div>
                <span
                  v-else
                  class="or"
                  :role="footLive ? 'status' : undefined"
                  data-testid="setting-up-job-state"
                  >{{ progress }}</span
                >
                <span class="spacer" />
                <!-- Held while a scene is planned again from its card: the run would plan it too. -->
                <button
                  v-if="job?.state === 'paused'"
                  type="button"
                  class="shiro-button"
                  :class="beatsShy ? 'primary' : 'quiet'"
                  :disabled="beating && !!start.replanning.length"
                  data-testid="setting-up-job-resume"
                  @click="resume"
                >
                  {{ t('inline.next.resume') }}
                </button>
                <button
                  v-else-if="left && job?.state !== 'running'"
                  type="button"
                  class="shiro-button"
                  :class="beatsShy ? 'primary' : 'quiet'"
                  :disabled="beating && !!start.replanning.length"
                  data-testid="setting-up-job-again"
                  @click="runAgain"
                >
                  {{ t(drafting ? 'start.draftPage.again' : 'start.beatsPage.fill') }}
                </button>
                <button
                  v-if="beating"
                  type="button"
                  class="shiro-button"
                  data-testid="setting-up-board"
                  :disabled="job?.state === 'running' || !!start.replanning.length"
                  @click="toBoard"
                >
                  {{ t('start.beatsPage.board') }}
                </button>
                <!-- No Enter hint: the focus is in a beat or in the book, or on nothing there, and
                     Enter never reached the way on. The draft's time and cost instead, once, beside
                     the button that starts it. -->
                <span
                  v-if="draftCost"
                  id="setting-up-draft-cost"
                  class="or"
                  data-testid="draft-estimate"
                  >{{ draftCost }}</span
                >
                <button
                  v-if="!(drafting && job?.state === 'running')"
                  type="submit"
                  class="shiro-button"
                  :class="{ primary: !beatsShy }"
                  :data-testid="drafting ? 'setting-up-open-write' : 'setting-up-draft'"
                  :aria-describedby="draftCost ? 'setting-up-draft-cost' : undefined"
                  :disabled="job?.state === 'running' || (beating && !!start.replanning.length)"
                >
                  {{
                    t(
                      drafting
                        ? 'start.draftPage.open'
                        : confirmDraft
                          ? 'start.beatsPage.writeAnyway'
                          : 'start.draftPage.write',
                    )
                  }}
                </button>
              </template>
              <template v-else-if="onSheet">
                <!-- The whole outline takes a comment too (3A), beside the way on. -->
                <button
                  v-if="draft.chapters.length"
                  type="button"
                  class="shiro-button quiet"
                  data-testid="setting-up-comment-outline"
                  :disabled="changing || moving"
                  @click="comments.start({ kind: 'outline' })"
                >
                  <MessageSquare :size="15" :stroke-width="1.8" aria-hidden="true" />{{
                    t('start.comments.onOutline')
                  }}
                </button>
                <span class="spacer" />
                <span class="or">{{ t('start.outlinePage.next') }}</span>
                <button
                  type="submit"
                  class="shiro-button primary"
                  data-testid="setting-up-beats"
                  :disabled="!canKeep"
                >
                  {{ t('start.strip.keepAndBeats') }}
                </button>
              </template>
              <template v-else-if="start.making">
                <!-- Make the book can be stopped (a slow or hung model): what is made stays, and
                     Make the outline goes on from there. -->
                <span class="spacer" />
                <button
                  type="button"
                  class="shiro-button"
                  data-testid="setting-up-make-stop"
                  @click="start.stopMake()"
                >
                  {{ t('shiro.stop') }}
                </button>
              </template>
              <template v-else-if="ready && !start.making">
                <!-- Back sits at the left edge, the way on at the right (2026-12-04). -->
                <button
                  v-if="(screen?.index ?? 0) > 0"
                  type="button"
                  class="shiro-button"
                  data-testid="setting-up-back"
                  :disabled="held"
                  @click="back"
                >
                  {{ t('start.back') }}
                </button>
                <span class="spacer" />
                <span v-if="start.doing === 'writing'" class="working small">{{ working }}</span>
                <span class="sr-only" role="status" data-testid="setting-up-said">{{ said }}</span>
                <button
                  v-if="onCover"
                  type="button"
                  class="shiro-button quiet"
                  data-testid="setting-up-cover-skip"
                  :disabled="held"
                  @click="skipCover"
                >
                  {{ t('home.create.setup.skip') }}
                </button>
                <button
                  v-if="screen?.skippable"
                  type="button"
                  class="shiro-button quiet"
                  data-testid="setting-up-skip"
                  :disabled="held"
                  @click="screen?.skip()"
                >
                  {{ t('home.create.setup.skip') }}
                </button>
                <span class="or enter-hint">{{
                  screen?.modEnter
                    ? t('home.create.orModEnter', { mod: platform.mac ? '⌘' : 'Ctrl' })
                    : t('home.create.orEnter')
                }}</span>
                <button
                  type="submit"
                  class="shiro-button primary"
                  data-testid="setting-up-next"
                  :disabled="held || (last && start.busy)"
                  :aria-disabled="screen?.skippable ? 'true' : undefined"
                  @click="waitsForAnswer($event)"
                >
                  {{ last ? t('start.make') : t('home.create.setup.next') }}
                </button>
              </template>
              <template v-else-if="sparking">
                <!-- A book that was there before: Not now leaves it as it was. -->
                <button
                  v-if="existing"
                  type="button"
                  class="shiro-button quiet"
                  data-testid="start-not-now"
                  :disabled="sparkSending"
                  @click="notNow"
                >
                  {{ t('start.spark.notNow') }}
                </button>
                <span class="spacer" />
                <!-- What Start spends, on a metered model: beside the button it is for. -->
                <span
                  v-if="sparkEl?.estimate"
                  id="start-estimate"
                  class="or"
                  data-testid="start-estimate"
                  >{{ sparkEl.estimate }}</span
                >
                <span v-if="!sparkSending" class="or enter-hint">{{
                  t('home.create.orModEnter', { mod: platform.mac ? '⌘' : 'Ctrl' })
                }}</span>
                <AiButton
                  variant="primary"
                  type="submit"
                  data-testid="start-read"
                  :aria-describedby="sparkEl?.estimate ? 'start-estimate' : undefined"
                  :busy="sparkSending"
                  :disabled="!sparkEl?.ready"
                >
                  {{ sparkSending ? t('start.reading.busy') : t('start.spark.read') }}
                </AiButton>
              </template>
              <template v-else>
                <!-- No Stop while Shiro reads or writes the steps: only the first draft has Pause / Play
                     (2026-12-05). -->
                <span class="spacer" />
              </template>
            </footer>
          </form>
          <!-- With AI's comments, in a right margin as in Write (picks 2A, 3A, 6C). -->
          <SetupMargin :root="frameEl" :about="aboutOf" @used="margined = $event" />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
/* One sheet from the idea to the first draft (7A): the book's own sheet, edge to edge less the
   desk's margin (AppShell's desk gap), at every stage. */
.shiro-dialog.ai-setup {
  top: var(--desk-gap);
  left: var(--desk-gap);
  transform: none;
  width: calc(100 * var(--vw) - var(--desk-gap) * 2);
  height: calc(100 * var(--vh) - var(--desk-gap) * 2);
  max-height: none;
  overflow: hidden;
  padding: 0;
  border-radius: var(--radius-sheet);
}
/* The rail on the left, the stage beside it. */
.sheet-close {
  position: absolute;
  top: var(--space-3);
  right: var(--space-3);
  z-index: 2;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  cursor: pointer;
}
.sheet-close:hover {
  background: var(--hover);
}
.sheet-shell {
  position: absolute;
  inset: 0;
  display: flex;
}
.frame {
  position: relative;
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  /* Centred by the auto margins of the head and the foot, which give way when the step is taller
     than the window, so its top never scrolls out of reach. */
  gap: var(--space-4);
  padding: var(--space-6) var(--space-6) 0;
}
.head {
  margin-top: auto;
  width: min(980px, 100%);
  text-align: left;
}
.kicker {
  margin: 0;
  font: var(--type-overline);
  color: var(--ink-faint);
  text-transform: uppercase;
}
.title {
  margin: 0;
  font: var(--type-page-title);
  color: var(--ink);
}
.body {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: min(980px, 100%);
}
/* One question at a time (SetupScreen): the sheet holds still, the question scrolls in its own
   column, and the way along and the foot stay in sight. */
.frame.asking {
  overflow-y: hidden;
  gap: 0;
  padding: 0;
  align-items: stretch;
}
.frame.asking .foot {
  flex: none;
  width: 100%;
  margin: 0;
  padding: var(--space-4) var(--space-6) var(--space-5);
}
.frame.asking .body {
  flex: 1;
  min-height: 0;
  width: 100%;
  align-items: stretch;
}
/* Every other stage holds still the same way (7A): the head at the top, the foot at the bottom, the
   stage taking the room between them. */
.frame:not(.asking) {
  overflow-y: hidden;
}
.frame:not(.asking) .head,
.frame:not(.asking) .foot {
  flex: none;
  margin-top: 0;
  margin-bottom: 0;
}
.frame:not(.asking) .body {
  flex: 1;
  min-height: 0;
}
.frame.outlining .body {
  align-items: stretch;
}
/* Before the book is made (the idea, Reading, Making the book): the stage scrolls on its own. */
.frame:not(.asking):not(.outlining) .body {
  overflow-y: auto;
}
.frame:not(.asking):not(.outlining) .reading {
  flex: 1;
}
.body > :deep(.spark) {
  width: 100%;
}
.reading {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: var(--space-3);
  width: 100%;
  min-height: 320px;
  text-align: center;
}
.working {
  margin: 0;
  font: var(--type-ui-heading);
  color: var(--ink);
}
.working.small {
  font: var(--type-ui-meta);
  color: var(--ai);
}
.reading .start-failure {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  max-width: 560px;
}
/* A long outline that came short, over its columns: how many came, and Write the rest. */
.outline-short {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  width: min(980px, 100% - var(--gutter) * 2);
  margin: 0 auto var(--space-3);
}
.outline-short .came {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: baseline;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.outline-short .link:disabled {
  color: var(--ink-faint);
  cursor: default;
}
/* The outline stopped by the writer: a plain line, not an error. */
.start-failure .stopped {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.reading .centred {
  align-items: center;
  text-align: center;
}
.found {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
  max-width: 560px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.found li {
  padding: 3px 10px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ai) 12%, transparent);
  font: var(--type-ui-meta);
  color: var(--ink);
}
.foot-failed {
  width: min(980px, 100%);
  font: var(--type-ui-meta);
}
.notes-off {
  margin: 0;
  color: var(--ink-muted);
}
/* The template's foot: a hairline over the way on, the link on the left, Back, the Enter hint and
   the primary button on the right. */
/* Pause, beside how far the job is: a round outlined icon, so it never passes for the way on. Once
   pressed, while the passage on its way is finished, it opens into words: pressed again, it stops. */
.pause-ring {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  white-space: nowrap;
  transition:
    background var(--dur-base, 0.22s) var(--ease, ease),
    color var(--dur-base, 0.22s) var(--ease, ease);
}
.pause-ring:hover {
  background: var(--hover);
  color: var(--ink);
}
.pause-ring.pausing {
  width: auto;
  padding: 0 12px 0 10px;
  color: var(--ink);
}
/* How far the job is: its words over one notch a section. */
.meter {
  display: grid;
  gap: 6px;
  min-width: 0;
  flex: 0 1 320px;
}
.meter-label {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.notches {
  display: flex;
  gap: 3px;
  height: 4px;
}
.notches.fine {
  gap: 1px;
}
.notches i {
  flex: 1;
  min-width: 2px;
  border-radius: 2px;
  background: var(--paper-sunken);
  overflow: hidden;
  transition: background var(--dur-base, 0.22s) var(--ease, ease);
}
.notches i.done {
  background: var(--ai);
}
/* The section being written fills slowly, again and again, while Shiro is on it. */
.notches i.now {
  background: linear-gradient(to right, var(--ai) 0 50%, var(--paper-sunken) 50% 100%) 100% 0 / 200%
    100% no-repeat;
  animation: notch-fill 2.4s var(--ease, ease) infinite;
}
@keyframes notch-fill {
  from {
    background-position: 100% 0;
  }
  to {
    background-position: 0 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .notches i.now {
    animation: none;
    background: color-mix(in srgb, var(--ai) 45%, var(--paper-sunken));
  }
}
/* While the draft is read on the sheet, its text runs to the foot's rule: no blank band above it. */
.frame.drafting .foot {
  margin-top: calc(-1 * var(--space-4));
}
.foot {
  margin-bottom: auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  width: min(980px, 100%);
  margin-top: var(--space-3);
  padding: var(--space-4) 0 var(--space-5);
  border-top: 1px solid var(--line);
}
/* Wrapped, the way on stays together at the right: the primary is never cut. */
.foot > .primary,
.foot > :deep(.primary) {
  flex: none;
  margin-left: auto;
}
.spacer {
  flex: 1;
}
.stop-line {
  display: inline-flex;
  gap: 8px;
  align-items: center;
}
.stop-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ai);
}
.stop-dot.credits {
  background: var(--label-ochre);
}
.stop-dot.stalled,
.stop-dot.failed {
  background: var(--danger);
}
.stop-dot.paused {
  background: var(--ink-faint);
}
.or {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ai);
  font: inherit;
  cursor: pointer;
}
.link.other {
  color: var(--ink);
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 4px;
  font: var(--type-ui-meta);
}
.link.other:hover:not(:disabled) {
  text-decoration-color: currentColor;
}
.link:disabled {
  opacity: 0.5;
  cursor: default;
}
.cut-note {
  margin: var(--space-4) 0 0;
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.ways-out {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-5);
  margin: var(--space-4) 0 0;
}
/* The outline: the same sheet over the window, nothing dimmed, edge to edge on the book's own sheet
   (AppShell's desk gap). */
.shiro-dialog.ai-setup.outlining {
  z-index: 5;
}
/* A comment in the margin (picks 2A, 3A): the stage keeps clear of it, as Write's text keeps clear
   of the comments beside it. Narrower, the comment rises from the bottom instead (SetupMargin). */
.frame {
  transition: padding-right var(--dur-base, 0.22s) var(--ease, ease);
}
@media (min-width: 700px) {
  .shiro-dialog.ai-setup.margined .frame {
    padding-right: var(--setup-margin, 296px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .frame {
    transition: none;
  }
}
.line {
  max-width: 640px;
  margin: var(--space-2) 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* The outline and the beats in columns (sheetColumns.css). They scroll sideways across the whole
   sheet, not cut at the head's column: at rest the first column lines up with the title, and what
   scrolls past fades into the sheet's edges as Write's text does (editor-fade). */
.frame.outlining {
  --gutter: var(--space-6);
  padding-inline: 0;
}
.frame.outlining .head,
.frame.outlining .foot {
  width: min(980px, 100% - var(--gutter) * 2);
}
.frame.outlining .body {
  width: 100%;
}
.ledger {
  flex: 1;
  min-height: 0;
}
.focus-area {
  flex: 1;
  min-height: 0;
}
.columns {
  flex: 1;
  width: 100%;
  min-height: 0;
  overflow: auto;
  overscroll-behavior-x: contain;
  padding-inline: max(var(--gutter), (100% - 980px) / 2);
  scroll-padding-inline: max(var(--gutter), (100% - 980px) / 2);
  mask-image: linear-gradient(
    to right,
    transparent,
    black var(--gutter),
    black calc(100% - var(--gutter)),
    transparent
  );
}
.link.again {
  font: var(--type-ui-body);
}
.link.again:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
@media (max-width: 699px) {
  .shiro-dialog.ai-setup {
    height: calc(100 * var(--dvh) - var(--desk-gap) * 2);
  }
  .sheet-shell {
    flex-direction: column;
  }
  .frame {
    padding: var(--space-6) var(--space-4) 0;
  }
  .frame.outlining {
    --gutter: var(--space-4);
  }
  /* The Enter hints alone: no keyboard to press it on. The run's state, the stop's line, the
     question before drafting and the draft's time and cost share its look and stay. */
  .enter-hint {
    display: none;
  }
  .columns {
    grid-auto-columns: min(272px, 80 * var(--vw));
  }
}
</style>
