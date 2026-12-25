<script setup lang="ts">
import {
  answerList,
  answerWords,
  fillSetupNames,
  keptPeople,
  numberOf,
  setupNames,
  beatCards,
  templateStructures,
  type BookTemplate,
  type SetupQuestion,
  type TemplateQuestion,
  type TemplateStep,
} from '@shiro/core'
import {
  AlignLeft,
  Feather,
  Image as ImageIcon,
  ListTree,
  Shapes,
  StickyNote,
  Target,
  Users,
} from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, useSlots, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { composing } from '../../composables/composing'
import { useSlideIn } from '../../stepMotion'
import { useSetupCommentsStore } from '../../stores/setupComments'
import ShiroSelect from '../base/ShiroSelect.vue'
import MarkedText from '../start/MarkedText.vue'
import SetupCurve from './SetupCurve.vue'
import SetupChoices from './SetupChoices.vue'
import SetupStyles from './SetupStyles.vue'
import SetupField from './SetupField.vue'
import SetupLeads from './SetupLeads.vue'
import SetupList from './SetupList.vue'
import SetupMany from './SetupMany.vue'
import SetupNumber from './SetupNumber.vue'
import SetupPeople from './SetupPeople.vue'
import SetupTell from './SetupTell.vue'
import SetupTropes from './SetupTropes.vue'

/**
 * A book template's setup screen (docs/templates, "Setup screens"), one thing at a time, as the
 * first run asks (2026-12-01, picks 1A+1D 2A 3A 4A 6A 7B): on the right one question, big,
 * with its why line and its answers; on the left the book's page, filling in line by line as the
 * answers come. A step is a short run of questions ("Your method · 2 of 3"); the leads, the tension
 * curve and the length each have a screen of their own. A hairline of segments, one a step, says
 * where the writer is and takes them to a step.
 *
 * Going on follows the first run: a question with one answer goes on as soon as it is picked (a
 * click, a number key, Enter or Space on it) when the screen came in with nothing picked; with an
 * answer already showing (Shiro's, or one given before), a pick only picks and Next or Enter goes
 * on (docs/design, "Steppers: when a pick goes on"). The others go on with Next or Enter. Every question may be left out (Skip): the template's default, or Shiro's answer,
 * holds. Back and Escape step back, and the answer stays.
 *
 * New project shows it before the book is made; Settings › Book › Setup opens it again. With AI
 * shows the steps Shiro wrote for a book on it too (docs/start-with-ai, "The steps Shiro writes"):
 * `steps` and `ask` in place of a template, every answer already given, the writer's words shaded
 * and Shiro's dotted (`material`), a line to tell Shiro what should change under a text or a list
 * (SetupTell, in place of Another), and a last look at the end (`look`).
 */
const props = defineProps<{
  template?: BookTemplate
  /** Steps and questions without a template: the ones Shiro wrote. */
  steps?: TemplateStep[]
  ask?: SetupQuestion[]
  /** The writer's material, to mark their words in a text answer; with it, placeholders are Shiro's. */
  material?: string
  /** The question Shiro is answering again, if any. */
  asking?: string | null
  /** What of a list Shiro is writing again: all of it, one row, or more rows beside it. */
  askingPart?: 'all' | 'more' | number | null
  /** The words of the row Shiro is writing again: held wherever it moves. */
  askingRow?: string | null
  /** A line under a number answer's unit, by question id ("about 15 chapters"). */
  hints?: Record<string, string>
  /**
   * The length question with chapters beside it (2026-12-03): how many chapters, guessed
   * from the words until the writer sets them, kept as the `chapters` answer. Its hint is the
   * `chapters` one ("about 3,000 words a chapter").
   */
  chaptersFor?: string
  /** The chapters the length makes, while the writer has set none. */
  chaptersGuess?: number | null
  /** The template's language, for its structure's beats: the interface's. */
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** Lengths to choose from on the last step, in words; none hides the choice. */
  lengths?: number[]
  /** A last screen of its own: every answer on the page, one click from its question. */
  look?: boolean
  /** Opens on the last look: the writer comes back to the screen they left it from. */
  fromLook?: boolean
  /** On the last look, beside what was said: what making the book will make of it. */
  makes?: SetupMake[]
  /** The cover's colour, with a `head` (kicker and title): the page is the sheet's cover, its
   *  whole height from the sheet's left edge, as on the template's sentence step. */
  tone?: string
  /**
   * The question alone in the middle of the sheet, as the first run asks (With AI, 2026-12-03,
   * round 3 pick 2A): no page beside it until the last look, where every answer comes
   * back; a choice's answers as the first run's pictured cards.
   */
  alone?: boolean
}>()
/** With a head, the page is the sheet's cover, bled to its edges (the parent drops its padding). */
const bleed = computed(() => !!useSlots().head)
/** One thing the book will hold once made; `later` comes after (the outline, beside the chat). */
export interface SetupMake {
  id: string
  text: string
  later?: boolean
}
/** Suggest a change under Shiro's answer: the chat takes it from there. */
const emit = defineEmits<{
  change: [q: SetupQuestion]
  /** With AI's style question: Write two others. */
  styles: []
}>()
/** A list's rows let go of, and the rows Shiro also sees, by question (Shiro's steps). */
const asides = defineModel<Record<string, string[]>>('aside', { default: () => ({}) })
const extras = defineModel<Record<string, string[]>>('extras', { default: () => ({}) })
/** The parts of a book, the movements of a story: a first sketch the outline grows from. */
const sketch = (q: SetupQuestion) => shiro.value && q.type === 'list' && q.into === 'synopsis'
const answers = defineModel<Record<string, string>>('answers', { required: true })
const target = defineModel<number | null>('target', { default: null })
const step = defineModel<string>('step', { required: true })

const { t, n } = useI18n()
/** In With AI, a question takes a comment for Shiro, in the margin beside it (pick 2A). */
const setupComments = useSetupCommentsStore()
/**
 * Where a comment on a question is drawn: its answer, not the whole question (2026-12-04),
 * so the ring and the card's tie are on what Shiro changes.
 */
const commentAt = (q: { id: string }) => (setupComments.on && shiro.value ? `q:${q.id}` : undefined)

const steps = computed(() => props.template?.steps ?? props.steps ?? [])
const asked = computed<SetupQuestion[]>(() => props.template?.ask ?? props.ask ?? [])
/** Shiro's steps: answers it gave, and its words to take. */
const shiro = computed(() => props.material !== undefined)

/** The questions the leads' block asks, side by side, on the step of the first lead's name. */
const leadIds = computed(
  () =>
    new Set(
      (props.template?.extras.leads ?? []).flatMap((id) => [
        id,
        `${id}-type`,
        `${id}-wound`,
        `${id}-lie`,
      ]),
    ),
)
const leadsStep = computed(() =>
  leadIds.value.size
    ? asked.value.find((q) => q.id === props.template?.extras.leads[0])?.step
    : undefined,
)
/**
 * A name for someone only an answer brings ("A slow romance" brings the love interest) is asked
 * while that answer is picked (docs/templates/README.md, “Setup screens”). Someone the book always
 * has is always asked.
 */
function brought(q: SetupQuestion): boolean {
  const slot = q.type === 'name' ? q.into : undefined
  if (!slot?.startsWith('cast.') || !props.template) return true
  if (props.template.binder?.cast.some((c) => c.slot === slot)) return true
  const by = asked.value.flatMap((x) =>
    x.choices.filter((c) => c.cast?.some((m) => m.slot === slot)).map((c) => ({ x, c })),
  )
  if (!by.length) return true
  return by.some(({ x, c }) => answerList(answers.value[x.id] ?? x.default).includes(c.id))
}
/** What the writer has given: an answer kept, not a default. */
const given = (id: string) => (answers.value[id] ?? '').trim() !== ''
/** A choice shows picked only once the writer (or Shiro) picked it: a template's default waits. */
const picked = (q: SetupQuestion) => answers.value[q.id] ?? ''
function placeholderOf(q: SetupQuestion) {
  const of = q.after ? asked.value.find((x) => x.id === q.after) : undefined
  const id = of && (answers.value[of.id] ?? of.default)
  return of?.choices.find((c) => c.id === id)?.example ?? q.placeholder
}
/** A plain prompt for an empty answer whose question brings no example (Shiro's or the template's). */
function promptOf(q: SetupQuestion) {
  return q.type === 'text' || q.type === 'line' || q.type === 'name'
    ? t(`home.create.setup.prompt.${q.type}`)
    : undefined
}
/**
 * The question the template's second line reads (`line` in `outline.yaml`, Romance's heat), whose
 * answer the curve draws, and the step the curve shows on: its own. With no line, the tension alone
 * shows on the last step.
 */
const lineQ = computed(() => {
  const line = props.template?.extras.line
  return line ? asked.value.find((q) => q.id === line.question && q.type === 'choice') : undefined
})
const curveStep = computed(() =>
  props.template?.extras.curve.length ? (lineQ.value?.step ?? steps.value.at(-1)?.id) : undefined,
)
const level = computed(() => {
  const q = lineQ.value
  if (!q) return null
  const i = q.choices.findIndex((c) => c.id === (answers.value[q.id] ?? q.default))
  return i < 0 ? null : i / Math.max(1, q.choices.length - 1)
})

// ---------------------------------------------------------------- one thing at a time

/**
 * The screens, in order: each step's questions one by one, a line that refines a pick on its
 * card's screen (it comes in once the card is picked), and the blocks that need the room.
 */
type Screen = {
  key: string
  step: string
  kind: 'q' | 'leads' | 'curve' | 'length' | 'intro' | 'look'
  q?: SetupQuestion
  /** The lines that refine this question's pick, under it. */
  then: SetupQuestion[]
}
const screens = computed<Screen[]>(() => {
  const out: Screen[] = []
  const lastStep = steps.value.at(-1)?.id
  for (const s of steps.value) {
    const before = out.length
    if (leadsStep.value === s.id) out.push({ key: 'leads', step: s.id, kind: 'leads', then: [] })
    const here = asked.value.filter(
      (q) => q.step === s.id && !leadIds.value.has(q.id) && brought(q),
    )
    for (const q of here) {
      if (q.after && here.some((x) => x.id === q.after)) continue
      out.push({
        key: `q:${q.id}`,
        step: s.id,
        kind: 'q',
        q,
        then: here.filter((x) => x.after === q.id),
      })
    }
    if (curveStep.value === s.id) out.push({ key: 'curve', step: s.id, kind: 'curve', then: [] })
    if (s.id === lastStep && props.lengths?.length)
      out.push({ key: 'length', step: s.id, kind: 'length', then: [] })
    if (out.length === before)
      out.push({ key: `intro:${s.id}`, step: s.id, kind: 'intro', then: [] })
  }
  if (props.look && lastStep) out.push({ key: 'look', step: lastStep, kind: 'look', then: [] })
  return out
})

/** The screen in sight, by its key, so a question an answer brings in does not move the writer. */
const atKey = ref('')
const index = computed(() => {
  const i = screens.value.findIndex((x) => x.key === atKey.value)
  if (i >= 0) return i
  const first = screens.value.findIndex((x) => x.step === step.value)
  return Math.max(0, first)
})
const screen = computed(() => screens.value[index.value])
const current = computed(() => steps.value.find((s) => s.id === screen.value?.step))
const stepIndex = computed(() =>
  Math.max(
    0,
    steps.value.findIndex((s) => s.id === screen.value?.step),
  ),
)
// The step outside (a step's segment, Settings, the run picked up again) takes the writer to its
// first screen; the screen in sight says which step it is on.
watch(
  step,
  (id) => {
    if (screen.value?.step === id && screens.value[index.value]?.key === atKey.value) return
    const first = screens.value.find((x) => x.step === id)
    if (first) atKey.value = first.key
  },
  { immediate: true },
)
watch(
  () => screen.value?.step,
  (id) => {
    if (id && id !== step.value) step.value = id
  },
)
// Drawn again after the last look was left (Make the book stopped or failed), it opens there.
if (props.fromLook) {
  const look = screens.value.find((x) => x.key === 'look')
  if (look) {
    atKey.value = look.key
    if (step.value !== look.step) step.value = look.step
  }
}
/** This step's screens, and where in them the writer is ("2 of 3"). */
const ofStep = computed(() => screens.value.filter((x) => x.step === screen.value?.step))
const inStep = computed(() => ofStep.value.findIndex((x) => x.key === screen.value?.key))
const last = computed(() => index.value === screens.value.length - 1)
/** The last screen of its step: leaving it leaves the step. */
const stepEnds = computed(() => inStep.value === ofStep.value.length - 1)

/** The furthest screen the writer has reached: the steps before it are behind them. */
const furthest = ref(0)
watch(index, (i) => (furthest.value = Math.max(furthest.value, i)), { immediate: true })
function stepDone(id: string) {
  const lastOf = screens.value.findLastIndex((x) => x.step === id)
  return id !== screen.value?.step && lastOf >= 0 && lastOf < furthest.value
}
/** How far a step's segment is filled: a step behind is full, the one in sight by its screens. */
function fill(id: string, i: number) {
  if (id === screen.value?.step) return (inStep.value + 1) / Math.max(1, ofStep.value.length)
  return stepDone(id) || i < stepIndex.value ? 1 : 0
}

/** The screen's question, and the lines refining its pick once it is picked. */
const shownQs = computed(() => {
  const s = screen.value
  if (s?.kind !== 'q' || !s.q) return []
  const on = !!answers.value[s.q.id]
  return [s.q, ...s.then.filter((x) => on || !!answers.value[x.id])]
})
/**
 * Whether the screen came in with an answer already showing picked: Shiro's, or the writer's on a
 * screen come back to. Such a screen waits for Next (docs/design, "Steppers: when a pick goes on").
 */
const openedPicked = ref(false)
/**
 * When the screen in sight came in. The second click of a double-click, an Enter or a number key
 * waits `SETTLE` ms after it, and a held key is never taken: they would land on the screen drawn
 * under them, skip its question unseen or change its answer without a word. A single click counts
 * at once: the writer has seen what they click.
 */
const SETTLE = 300
let shownAt = 0
const settling = () => Date.now() - shownAt < SETTLE
watch(
  () => screen.value?.key,
  () => {
    const q = screen.value?.kind === 'q' ? screen.value.q : undefined
    openedPicked.value = !!q && given(q.id)
    shownAt = Date.now()
  },
  { immediate: true, flush: 'sync' },
)
/**
 * One answer, nothing to refine it, and nothing picked when the screen came in: picked, it goes on
 * at once. With an answer already showing, a click only picks; Next or Enter goes on.
 */
const atOnce = computed(
  () =>
    screen.value?.kind === 'q' &&
    screen.value.q?.type === 'choice' &&
    !screen.value.then.length &&
    !openedPicked.value,
)
/** The screen holds an answer: Next goes on with it. Without one, Skip leaves it to the default. */
const canGo = computed(() => {
  const s = screen.value
  if (!s) return false
  if (s.kind === 'q') {
    const q = s.q!
    if (q.type === 'number') return given(q.id) || !!q.default
    // The cover has Shiro's pick already: going on keeps it, as a cover is never a stop.
    if (q.into === 'cover') return true
    return given(q.id)
  }
  if (s.kind === 'leads') return [...leadIds.value].some(given)
  return true
})
const skippable = computed(() => !canGo.value)

/** The chapters beside the length: a number of their own, kept as the `chapters` answer. */
const chaptersQ = computed<SetupQuestion>(() => {
  const c = numberOf(answers.value.chapters) ?? props.chaptersGuess ?? 2
  return {
    id: 'chapters',
    question: t('start.book.chaptersLabel'),
    type: 'number',
    choices: [],
    default: '',
    unit: t('start.book.chaptersUnit', c),
    min: 1,
    max: 60,
    by: 1,
  }
})

function set(q: SetupQuestion, value: string) {
  answers.value = { ...answers.value, [q.id]: value }
  const suggested = q.choices.find((c) => c.id === value)?.target
  if (suggested) target.value = suggested
  // Picked, the line that refines it is next.
  const next = asked.value.find((x) => x.after === q.id)
  if (next)
    void nextTick(() =>
      panel.value
        ?.querySelector<HTMLElement>(`#setup-q-${next.id}`)
        ?.focus({ preventScroll: true }),
    )
}
/**
 * A card picked on a question with one answer: the pick shows for a moment, then on. The answer
 * already showing picked, picked again, goes on at once, as Next does (docs/design, "Steppers: when
 * a pick goes on").
 */
let going = 0
function pick(q: SetupQuestion, id: string) {
  if (!last.value && picked(q) === id && shownQs.value.includes(q)) {
    window.clearTimeout(going)
    return submitScreen(panel.value ?? null)
  }
  set(q, id)
  if (!atOnce.value || screen.value?.q?.id !== q.id || last.value) return
  window.clearTimeout(going)
  going = window.setTimeout(() => goTo(index.value + 1), 220)
}
onBeforeUnmount(() => window.clearTimeout(going))
/** Cards that show Shiro's pick ticked (the styles, the cover): picked again, on; else a pick. */
function pickShown(q: SetupQuestion, id: string) {
  if (!last.value && (picked(q) || q.default) === id) return submitScreen(panel.value ?? null)
  set(q, id)
}

const panel = ref<HTMLElement>()
/**
 * The new screen takes the focus as the first run's do: a field where there is one to type in, the
 * picked answer, else the question, from where the arrows reach the answers.
 */
function focusScreen() {
  const root = panel.value
  if (!root) return
  // The style cards' own-words line is a way out, not the answer: the picked card first.
  const field = root.querySelector<HTMLElement>(
    'input:not([type=hidden]):not([data-aside]), textarea:not([data-aside]), [contenteditable=true]',
  )
  // A one-answer question's picked card; never a chip of a many-answer one, where Enter (going
  // on) would then sit on a chip and Space would untick it by surprise.
  const answer = root.querySelector<HTMLElement>('[role=radio][aria-checked=true]')
  ;(field ?? answer ?? root.querySelector<HTMLElement>('.ask'))?.focus({ preventScroll: true })
}
function goTo(i: number) {
  window.clearTimeout(going)
  const s = screens.value[Math.min(screens.value.length - 1, Math.max(0, i))]
  if (!s) return
  // The field in use is left before its screen goes: a cast card and a typed number keep their
  // answer as they are left, and a field removed with the focus in it may never say it changed
  // (Cmd+Enter, Escape).
  const el = document.activeElement
  if (el instanceof HTMLElement && panel.value?.contains(el)) el.blur()
  atKey.value = s.key
  step.value = s.step
  void nextTick(focusScreen)
}
function goStep(id: string) {
  const first = screens.value.findIndex((x) => x.step === id)
  if (first >= 0) goTo(first)
}
/** Next or Enter: on with the answer, or, with none, the screen left out. */
function next() {
  if (!canGo.value) return skip()
  goTo(index.value + 1)
}
/** Leaves the screen to its default, or to Shiro's answer, and goes on. */
function skip() {
  const s = screen.value
  if (!s) return
  const ids =
    s.kind === 'leads'
      ? [...leadIds.value]
      : s.kind === 'q'
        ? [s.q!.id, ...s.then.map((x) => x.id)]
        : []
  if (ids.some((id) => id in answers.value)) {
    const kept = { ...answers.value }
    for (const id of ids) delete kept[id]
    answers.value = kept
  }
  goTo(index.value + 1)
}
/** Skip the rest: to the last look, the answers given kept and the defaults holding. */
function toEnd() {
  goTo(screens.value.length - 1)
}
/**
 * A screen with a text to write in several lines, or rows to fill: Enter breaks the line or makes
 * a row there, so Cmd+Enter (Ctrl+Enter off a Mac) goes on, and the foot's hint says so.
 */
const modEnter = computed(() => shownQs.value.some((q) => q.type === 'text' || q.type === 'list'))
defineExpose({
  /** Puts the focus on the screen's answer, as a new screen does. */
  focus: focusScreen,
  next,
  skip,
  toEnd,
  back: () => goTo(index.value - 1),
  last,
  index,
  stepEnds,
  canGo,
  skippable,
  modEnter,
  /** The screen came in a moment ago: an Enter on the sheet waits too. */
  settling,
  /** The step of the screen showing: the sheet's foot says what it can do there. */
  stepId: computed(() => screen.value?.step),
})

/** On with the screen, as the foot's Next: the form's submit where there is one. */
function submitScreen(from: HTMLElement | null) {
  const form = from?.closest('form')
  if (form) form.requestSubmit()
  else next()
}
/**
 * Enter on the screen (docs/design, "Steppers: when a pick goes on"). Cmd+Enter (Ctrl+Enter) goes
 * on from anywhere, a text field too. Enter on the picked answer goes on: the card, a button, would
 * otherwise take it as a click picking it again, and a screen that came in with it picked would
 * stay. A card not picked yet takes Enter as a click, as it always did. On a chip of a question
 * with many answers, Enter goes on too and Space ticks or unticks it, as in any checkbox list.
 */
function onEnter(e: KeyboardEvent, el: HTMLElement | null) {
  if (composing(e) || e.defaultPrevented || e.altKey || e.shiftKey) return
  // The last look's lines keep their own Enter.
  if (el?.closest('.book-page')) return
  // Held, or just after the screen came in: an Enter that would go on (or pick) waits. A line
  // break in a text is left alone.
  if (
    (e.repeat || settling()) &&
    (e.metaKey || e.ctrlKey || !el?.closest('textarea, [contenteditable=true]'))
  ) {
    e.preventDefault()
    return
  }
  if (e.metaKey || e.ctrlKey) {
    e.preventDefault()
    submitScreen(el)
    return
  }
  // The question or the sheet around it (where the screen puts the focus): Enter goes on.
  // A control of its own (a slider, a card) is in the tab order; the question is only focused.
  const quiet =
    !!el &&
    el.tabIndex < 0 &&
    !el.closest('button, a, input, textarea, select, [contenteditable=true]')
  if (quiet || el?.hasAttribute('aria-pressed')) {
    e.preventDefault()
    submitScreen(el)
    return
  }
  if (el?.getAttribute('role') !== 'radio' || el.getAttribute('aria-checked') !== 'true') return
  if (atOnce.value) return
  e.preventDefault()
  submitScreen(el)
}
/**
 * Number keys pick the answers of a question with one answer, as on the cards' keys; arrows move
 * along them (the first run's radio group).
 */
function onKey(e: KeyboardEvent) {
  const el = e.target instanceof HTMLElement ? e.target : null
  if (e.key === 'Enter') return onEnter(e, el)
  if (e.altKey || e.ctrlKey || e.metaKey || composing(e) || e.defaultPrevented || e.repeat) return
  if (el?.closest('input, textarea, select, [contenteditable=true]')) return
  // Plain choice cards only: the style cards hide some under More, the cover's may be disabled.
  const q = screen.value?.kind === 'q' ? screen.value.q : undefined
  if (!q || q.type !== 'choice' || q.into === 'style' || q.into === 'cover') return
  if (/^[1-9]$/.test(e.key)) {
    const c = q.choices[Number(e.key) - 1]
    if (!c) return
    e.preventDefault()
    if (settling()) return
    pick(q, c.id)
    void nextTick(() =>
      panel.value?.querySelector<HTMLElement>('[role=radio][aria-checked=true]')?.focus(),
    )
  }
}

/** The second click of a double-click, on the screen just drawn under it: dropped. */
function onClick(e: MouseEvent) {
  if (e.detail > 1 && settling()) {
    e.stopPropagation()
    e.preventDefault()
  }
}

// ---------------------------------------------------------------- moving between screens

/** A screen comes in from the side it is on (stepMotion.ts). */
const stage = ref<HTMLElement>()
useSlideIn(stage, () => index.value)

// ---------------------------------------------------------------- the book being built

const structure = computed(() =>
  props.template ? templateStructures(props.template, props.language).book : null,
)
// Someone not named yet goes by their role on the curve: "The loss of the mentor" (3.3).
const names = computed(() =>
  props.template ? setupNames(props.template, answers.value) : new Map<string, string>(),
)
/** The cards as the answers make them: the curve places them. */
const cards = computed(() =>
  (props.template && structure.value
    ? beatCards(props.template, structure.value, answers.value)
    : []
  ).map((c) => ({
    id: c.id,
    name: fillSetupNames(c.name, names.value, props.language),
    at: c.at,
    promise: !!c.promise,
  })),
)

/**
 * The book's page, on the left: a row a step, a line an answer. What the writer (or Shiro) gave is
 * in ink; a template's default, which holds until then, is faint; a question not reached is a bar.
 * A line takes the writer back to its question.
 */
function words(q: SetupQuestion): string {
  const a = answers.value[q.id] ?? q.default
  if (q.type === 'people')
    return keptPeople(a)
      .map((p) => p.name)
      .join(' · ')
  if (q.type === 'number') {
    const v = Number(a)
    const w =
      a === '' || !Number.isFinite(v)
        ? answerWords(q, a)
        : q.id === 'words'
          ? t('home.create.setup.words', { n: n(v) })
          : n(v)
    return [w, props.hints?.[q.id]].filter(Boolean).join(' · ')
  }
  return answerWords(q, a).split('\n').filter(Boolean).join(' · ')
}
type Line = { key: string; text: string; own: boolean; at: number; q?: SetupQuestion }
const page = computed(() =>
  steps.value.map((s) => {
    const lines: Line[] = []
    screens.value.forEach((x, at) => {
      if (x.step !== s.id) return
      if (x.kind === 'leads') {
        const ids = props.template?.extras.leads ?? []
        const named = ids.map((id) => (answers.value[id] ?? '').trim()).filter(Boolean)
        lines.push({ key: x.key, text: named.join(' & '), own: named.length > 0, at })
      } else if (x.kind === 'q') {
        for (const q of [x.q!, ...x.then])
          lines.push({ key: `${x.key}:${q.id}`, text: words(q), own: given(q.id), at, q })
      } else if (x.kind === 'length' && target.value) {
        lines.push({
          key: x.key,
          text: t('home.create.setup.words', { n: n(target.value) }),
          own: true,
          at,
        })
      }
    })
    return { id: s.id, title: s.title, lines }
  }),
)
const reached = (at: number) => at <= furthest.value

/**
 * The back cover (With AI's last look, 2026-12-04, pick 6C without the cover moving): the
 * logline is its blurb, in serif at the top, and the rows hold the rest. The blurb is the line, so it
 * changes as any line does.
 */
const backCover = computed(() => looking.value && !!props.alone)
const blurb = computed<Line | undefined>(() =>
  backCover.value
    ? page.value
        .flatMap((r) => r.lines)
        // Emptied to be typed again, it stays the blurb while it is being changed: the field and
        // its caret stay where they are.
        .find((l) => l.q?.into === 'logline' && ((l.text && l.own) || editing.value === l.key))
    : undefined,
)
const rows = computed(() =>
  blurb.value
    ? page.value
        .map((r) => ({ ...r, lines: r.lines.filter((l) => l.key !== blurb.value!.key) }))
        .filter((r) => r.lines.length)
    : page.value,
)

// ---------------------------------------------------------------- the last look, changed in place

const looking = computed(() => screen.value?.kind === 'look')
const makesIcon: Record<string, unknown> = {
  goal: Target,
  cast: Users,
  logline: StickyNote,
  notes: StickyNote,
  braindump: StickyNote,
  description: AlignLeft,
  template: Shapes,
  outline: ListTree,
  style: Feather,
  cover: ImageIcon,
}
/** The answers the last look changes where they are: a word, a line, a number, one choice. */
const inPlace = (q: SetupQuestion) => ['text', 'line', 'name', 'number', 'choice'].includes(q.type)
/** The line being changed on the last look, and its answer before, for Escape. */
const editing = ref<string | null>(null)
let before: string | undefined
let editingQ: SetupQuestion | undefined
function onLine(l: Line) {
  if (!looking.value || !l.q || !inPlace(l.q)) return goTo(l.at)
  before = answers.value[l.q.id]
  editingQ = l.q
  editing.value = l.key
  void nextTick(() =>
    document
      .querySelector<HTMLElement>(
        `[data-edit="${l.key}"] :is(input, textarea, [role=radio][aria-checked=true], [role=radio])`,
      )
      ?.focus(),
  )
}
/**
 * A number typed on the last look, as the field reads it ("1.5" is 1.5, never 15), rounded; kept
 * within its question's bounds once the writer leaves it, as the question's own field keeps it.
 */
function typedNumber(q: SetupQuestion, el: HTMLInputElement) {
  const x = el.valueAsNumber
  set(q, Number.isFinite(x) ? String(Math.round(x)) : '')
}
function keep() {
  const key = editing.value
  const q = editingQ
  editing.value = null
  editingQ = undefined
  const x = q?.type === 'number' && key ? numberOf(answers.value[q.id]) : null
  if (q && x !== null) {
    const kept = Math.min(q.max ?? Infinity, Math.max(q.min ?? 0, x))
    if (kept !== x) set(q, String(kept))
  }
  if (key)
    void nextTick(() =>
      document.querySelector<HTMLElement>(`[data-testid="setup-page-${key}"]`)?.focus(),
    )
}
function undo(q: SetupQuestion) {
  answers.value = { ...answers.value, [q.id]: before ?? '' }
  keep()
}
/** Enter keeps the line, Escape puts it back: not the keys that end a word being composed. */
function entered(e: KeyboardEvent) {
  if (composing(e)) return
  e.preventDefault()
  e.stopPropagation()
  keep()
}
function escaped(e: KeyboardEvent, q: SetupQuestion) {
  if (composing(e)) return
  e.preventDefault()
  e.stopPropagation()
  undo(q)
}
/**
 * Leaving the editor for somewhere outside it keeps what was typed. The pills close only on a
 * press outside them, or on Tab to another control: WebKit gives no button the focus as it is
 * clicked, so pressing a pill moves the focus to the sheet before its click arrives.
 */
function blurred(e: FocusEvent) {
  const to = e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null
  if ((e.currentTarget as HTMLElement).contains(to)) return
  if (editingQ?.type === 'choice' && !(to && to.tabIndex >= 0)) return
  keep()
}
function pressedOutside(e: PointerEvent) {
  if (editing.value && !(e.target instanceof Element && e.target.closest('.page-edit'))) keep()
}
watch(editing, (on) => {
  document.removeEventListener('pointerdown', pressedOutside, true)
  if (on) document.addEventListener('pointerdown', pressedOutside, true)
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', pressedOutside, true))
/** Arrows move along the pills, Home and End to the ends, as on the question's own cards. */
function pillArrows(e: KeyboardEvent) {
  const all = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=radio]')]
  const i = all.indexOf(e.target as HTMLElement)
  const to =
    i < 0
      ? -1
      : e.key === 'ArrowDown' || e.key === 'ArrowRight'
        ? (i + 1) % all.length
        : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
          ? (i - 1 + all.length) % all.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? all.length - 1
              : -1
  if (to < 0) return
  e.preventDefault()
  all[to]?.focus()
}
/** Just arrived on the last look: the ensō draws, then the words settle (7A), once. */
const arriving = ref(false)
let arrived: ReturnType<typeof setTimeout> | undefined
watch(
  looking,
  (on) => {
    if (!on) editing.value = null
    clearTimeout(arrived)
    arriving.value = on
    if (on) arrived = setTimeout(() => (arriving.value = false), 1300)
  },
  { immediate: true },
)
onBeforeUnmount(() => clearTimeout(arrived))
</script>

<template>
  <div
    class="setup"
    :class="{ looking, bleed, plain: bleed && !tone, centred: alone, back: backCover, arriving }"
    :style="tone ? { '--tone': tone } : undefined"
    data-testid="setup-screen"
    @keydown="onKey"
  >
    <!-- The book's page: what the answers make, filling in as they come. -->
    <aside class="book-page" data-testid="setup-page" :aria-label="t('home.create.review.title')">
      <div v-if="bleed" class="page-head"><slot name="head" /></div>
      <!-- Arriving on the back cover (7A): the ensō draws once, then the words settle on it. -->
      <svg v-if="backCover && arriving" class="look-enso" viewBox="0 0 40 40" aria-hidden="true">
        <path d="M30 9 A14 14 0 1 0 33.5 24" />
      </svg>
      <p v-if="!backCover" class="page-title">
        {{ looking && makes?.length ? t('home.create.setup.said') : t('home.create.review.title') }}
      </p>
      <div :class="backCover ? 'back-main' : 'contents'">
        <button
          v-if="blurb && editing !== blurb.key"
          type="button"
          class="blurb"
          :data-testid="`setup-page-${blurb.key}`"
          @click="onLine(blurb)"
        >
          {{ blurb.text }}
        </button>
        <div
          v-else-if="blurb && blurb.q"
          class="page-edit"
          :data-edit="blurb.key"
          @focusout="blurred"
          @keydown.esc="escaped($event, blurb.q)"
        >
          <textarea
            class="page-field blurb-field"
            rows="2"
            :readonly="asking === blurb.q.id"
            :aria-label="blurb.q.question"
            :value="answers[blurb.q.id] ?? blurb.q.default ?? ''"
            @input="set(blurb.q, ($event.target as HTMLTextAreaElement).value)"
            @keydown.enter.exact="entered"
          />
        </div>
        <dl class="page-rows">
          <div
            v-for="row in rows"
            :key="row.id"
            class="page-row"
            :class="{ now: row.id === screen?.step }"
            :data-page-step="row.id"
          >
            <dt>{{ row.title }}</dt>
            <dd>
              <template v-for="l in row.lines" :key="l.key">
                <!-- Changed in place on the last look: Enter keeps it, Escape puts it back. -->
                <div
                  v-if="editing === l.key && l.q"
                  class="page-edit"
                  :data-edit="l.key"
                  @focusout="blurred"
                  @keydown.esc="escaped($event, l.q)"
                >
                  <div
                    v-if="l.q.type === 'choice'"
                    class="page-choices"
                    role="radiogroup"
                    :aria-label="l.q.question"
                    @keydown="pillArrows"
                  >
                    <button
                      v-for="c in l.q.choices"
                      :key="c.id"
                      type="button"
                      role="radio"
                      class="page-choice"
                      :aria-checked="(answers[l.q.id] ?? l.q.default) === c.id"
                      @click="(set(l.q, c.id), keep())"
                    >
                      {{ c.label }}
                    </button>
                  </div>
                  <textarea
                    v-else-if="l.q.type === 'text'"
                    class="page-field"
                    rows="3"
                    :readonly="asking === l.q.id"
                    :aria-label="l.q.question"
                    :value="answers[l.q.id] ?? l.q.default ?? ''"
                    @input="set(l.q, ($event.target as HTMLTextAreaElement).value)"
                    @keydown.enter.exact="entered"
                  />
                  <input
                    v-else
                    class="page-field"
                    :type="l.q.type === 'number' ? 'number' : 'text'"
                    :min="l.q.min"
                    :max="l.q.max"
                    :step="l.q.by"
                    :readonly="asking === l.q.id"
                    :aria-label="l.q.question"
                    :value="
                      l.q.type === 'number'
                        ? (numberOf(answers[l.q.id] ?? l.q.default) ?? '')
                        : (answers[l.q.id] ?? l.q.default ?? '')
                    "
                    @input="
                      l.q.type === 'number'
                        ? typedNumber(l.q, $event.target as HTMLInputElement)
                        : set(l.q, ($event.target as HTMLInputElement).value)
                    "
                    @keydown.enter.exact="entered"
                  />
                </div>
                <button
                  v-else-if="l.text && (l.own || reached(l.at))"
                  type="button"
                  class="page-line"
                  :class="{ own: l.own, here: l.at === index }"
                  :data-testid="`setup-page-${l.key}`"
                  @click="onLine(l)"
                >
                  {{ l.text }}
                </button>
                <!-- An answer left empty, on the last look: a line to click, to give one. -->
                <button
                  v-else-if="looking && l.q"
                  type="button"
                  class="page-line empty"
                  :data-testid="`setup-page-${l.key}`"
                  @click="onLine(l)"
                >
                  {{ t('home.create.setup.noAnswer') }}
                </button>
                <span v-else class="page-gap" aria-hidden="true" />
              </template>
            </dd>
          </div>
        </dl>
      </div>
      <!-- On the back cover, what making the book puts inside it. -->
      <section v-if="backCover && makes?.length" class="inside" data-testid="setup-makes">
        <p class="page-title">{{ t('home.create.setup.inside') }}</p>
        <ul>
          <li v-for="m in makes" :key="m.id" :class="{ later: m.later }" :data-makes="m.id">
            <component
              :is="makesIcon[m.id] ?? StickyNote"
              class="makes-icon"
              :size="14"
              aria-hidden="true"
            />
            <span>{{ m.text }}</span>
          </li>
        </ul>
      </section>
      <p v-else-if="shiro" class="page-note">{{ t('home.create.setup.written') }}</p>
    </aside>

    <section
      ref="panel"
      class="panel"
      :aria-labelledby="`setup-ask-${screen?.key}`"
      @click.capture="onClick"
    >
      <div ref="stage" class="stage">
        <div :key="screen?.key" class="screen" :data-screen="screen?.key">
          <p
            v-if="!(ofStep.length === 1 && (screen?.kind === 'leads' || screen?.kind === 'intro'))"
            class="crumb"
            data-testid="setup-crumb"
          >
            {{
              screen?.kind === 'look'
                ? t('home.create.setup.lastLook')
                : ofStep.length > 1
                  ? t('home.create.setup.crumb', {
                      step: current?.title,
                      n: inStep + 1,
                      total: ofStep.length,
                    })
                  : current?.title
            }}
          </p>

          <!-- The last look: every answer on the page, a click from its question. -->
          <template v-if="screen?.kind === 'look'">
            <h2 :id="`setup-ask-${screen.key}`" class="ask" tabindex="-1">
              {{ t('home.create.setup.lookTitle') }}
            </h2>
            <p class="why" data-testid="setup-look">{{ t('home.create.setup.lookLine') }}</p>
            <!-- Beside what was said, on the page: what making the book makes of it. -->
            <section v-if="makes?.length && !backCover" class="makes" data-testid="setup-makes">
              <p class="page-title">{{ t('home.create.setup.makes') }}</p>
              <ul>
                <li v-for="m in makes" :key="m.id" :class="{ later: m.later }" :data-makes="m.id">
                  <component
                    :is="makesIcon[m.id] ?? StickyNote"
                    class="makes-icon"
                    :size="15"
                    aria-hidden="true"
                  />
                  <span>{{ m.text }}</span>
                </li>
              </ul>
            </section>
          </template>

          <!-- The leads, side by side: one screen. -->
          <template v-else-if="screen?.kind === 'leads'">
            <h2 :id="`setup-ask-${screen.key}`" class="ask" tabindex="-1">
              {{ current?.title }}
            </h2>
            <p v-if="current?.description" class="why">{{ current.description }}</p>
            <SetupLeads v-model:answers="answers" :template="template!" />
          </template>

          <template v-else-if="screen?.kind === 'curve'">
            <!-- The curve carries its own title. -->
            <h2 :id="`setup-ask-${screen.key}`" class="ask sr-only" tabindex="-1">
              {{ t('home.create.setup.curve.titleTension') }}
            </h2>
            <SetupCurve
              v-model:answers="answers"
              :template="template!"
              :cards="cards"
              :level="level"
            />
          </template>

          <template v-else-if="screen?.kind === 'length'">
            <h2 :id="`setup-ask-${screen.key}`" class="ask" tabindex="-1">
              {{ t('templates.sheet.length') }}
            </h2>
            <ShiroSelect
              v-model="target"
              class="length"
              name="setup-length"
              data-testid="setup-length"
              :aria-label="t('templates.sheet.length')"
            >
              <option v-for="w in lengths" :key="w" :value="w">
                {{ t('home.create.setup.words', { n: n(w) }) }}
              </option>
            </ShiroSelect>
          </template>

          <template v-else-if="screen?.kind === 'intro'">
            <h2 :id="`setup-ask-${screen.key}`" class="ask" tabindex="-1">
              {{ current?.title }}
            </h2>
            <p v-if="current?.description" class="why">{{ current.description }}</p>
          </template>

          <!-- One question, and the lines that refine its pick. -->
          <template v-else-if="screen">
            <div
              v-for="(q, qi) in shownQs"
              :key="q.id"
              class="q"
              :class="{ follows: qi > 0 }"
              :data-question="q.id"
            >
              <h2 v-if="qi === 0" :id="`setup-ask-${screen.key}`" class="ask" tabindex="-1">
                <label
                  v-if="
                    q.type === 'name' ||
                    q.type === 'text' ||
                    q.type === 'line' ||
                    q.type === 'number'
                  "
                  :id="`setup-q-${q.id}-label`"
                  :for="`setup-q-${q.id}`"
                  >{{ q.question }}</label
                >
                <span v-else :id="`setup-q-${q.id}-label`">{{ q.question }}</span>
              </h2>
              <label
                v-else
                :id="`setup-q-${q.id}-label`"
                class="q-label"
                :for="`setup-q-${q.id}`"
                >{{ q.question }}</label
              >
              <!-- Its why; a question without one says, on its step's first screen, what the step
                   is for. -->
              <p v-if="sketch(q)" class="why" data-testid="setup-sketch">
                {{ t('home.create.setup.sketch') }}
              </p>
              <p v-else-if="q.why" class="why">{{ q.why }}</p>
              <p
                v-else-if="qi === 0 && inStep === 0 && current?.description"
                class="why"
                data-testid="setup-step-line"
              >
                {{ current.description }}
              </p>

              <!-- Whose words a text holds, said where there are words to tell apart. -->
              <p v-if="shiro && q.type === 'text'" class="legend" data-testid="setup-legend">
                <span class="writer">{{ t('home.create.setup.yourWords') }}</span>
                <span class="shiro">{{ t('home.create.setup.shirosWords') }}</span>
              </p>

              <div
                v-if="q.type === 'text' && shiro"
                class="marked-field"
                :class="{ asking: asking === q.id }"
                :data-comment-at="commentAt(q)"
                :data-testid="`setup-${q.id}`"
              >
                <MarkedText
                  :model-value="answers[q.id] ?? q.default"
                  :material="material ?? ''"
                  :label="q.question"
                  :rows="3"
                  :readonly="asking === q.id"
                  :placeholder="placeholderOf(q)"
                  :prompt="promptOf(q)"
                  @update:model-value="set(q, $event)"
                />
              </div>

              <SetupField
                v-else-if="q.type === 'name' || q.type === 'text' || q.type === 'line'"
                :id="`setup-q-${q.id}`"
                :model-value="answers[q.id] ?? (shiro ? q.default : '')"
                :placeholder="placeholderOf(q)"
                :prompt="promptOf(q)"
                :name="q.type === 'name'"
                :multiline="q.type === 'text'"
                :suggest="shiro"
                :readonly="asking === q.id"
                :testid="`setup-${q.id}`"
                :data-comment-at="commentAt(q)"
                @update:model-value="set(q, $event)"
              />

              <SetupTropes
                v-else-if="q.type === 'tropes'"
                v-model:answers="answers"
                :q="q as TemplateQuestion"
              />

              <SetupMany
                v-else-if="q.type === 'many'"
                :model-value="answers[q.id] ?? q.default"
                :q="q"
                :labelledby="`setup-q-${q.id}-label`"
                :testid="`setup-${q.id}`"
                @update:model-value="set(q, $event)"
              />

              <div v-else-if="q.type === 'number' && q.id === chaptersFor" class="paired">
                <SetupNumber
                  :id="`setup-q-${q.id}`"
                  :model-value="answers[q.id] ?? q.default"
                  :q="q"
                  :testid="`setup-${q.id}`"
                  @update:model-value="set(q, $event)"
                />
                <!-- How many chapters: guessed from the length until set, then the length's words
                     are shared over them. -->
                <span class="in">{{ t('start.book.in') }}</span>
                <SetupNumber
                  :id="`setup-q-${chaptersQ.id}`"
                  :model-value="answers.chapters || (chaptersGuess ? String(chaptersGuess) : '')"
                  :q="chaptersQ"
                  :hint="hints?.chapters"
                  :testid="`setup-${chaptersQ.id}`"
                  @update:model-value="set(chaptersQ, $event)"
                />
              </div>
              <SetupNumber
                v-else-if="q.type === 'number'"
                :id="`setup-q-${q.id}`"
                :model-value="answers[q.id] ?? q.default"
                :q="q"
                :hint="hints?.[q.id]"
                :testid="`setup-${q.id}`"
                @update:model-value="set(q, $event)"
              />

              <SetupList
                v-else-if="q.type === 'list'"
                :model-value="answers[q.id] ?? q.default"
                :aside="asides[q.id] ?? []"
                :extras="extras[q.id] ?? []"
                :q="q"
                :language="language"
                :shiro="shiro"
                :busy="asking === q.id ? (askingPart ?? 'all') : null"
                :busy-text="asking === q.id ? askingRow : null"
                :class="{ asking: asking === q.id && (askingPart ?? 'all') === 'all' }"
                :labelledby="`setup-q-${q.id}-label`"
                :testid="`setup-${q.id}`"
                :data-comment-at="commentAt(q)"
                @update:aside="asides = { ...asides, [q.id]: $event }"
                @update:extras="extras = { ...extras, [q.id]: $event }"
                @update:model-value="set(q, $event)"
              />

              <SetupPeople
                v-else-if="q.type === 'people'"
                :model-value="answers[q.id] ?? q.default"
                :q="q"
                :labelledby="`setup-q-${q.id}-label`"
                :testid="`setup-${q.id}`"
                @update:model-value="set(q, $event)"
              />

              <!-- How it reads (With AI): the styles as cards with the book's first lines. -->
              <SetupStyles
                v-else-if="q.into === 'style'"
                :q="q"
                :picked="picked(q) || q.default"
                :own="answers[`${q.id}-own`] ?? ''"
                :labelledby="`setup-q-${q.id}-label`"
                :testid="`setup-${q.id}`"
                :busy="asking === q.id"
                @pick="pickShown(q, $event)"
                @own="answers = { ...answers, [q.id]: 'describe', [`${q.id}-own`]: $event }"
                @others="emit('styles')"
              />
              <!-- The cover (With AI): the host's own cards, the art with the type over it. -->
              <slot
                v-else-if="q.into === 'cover'"
                name="cover"
                :q="q"
                :picked="picked(q) || q.default"
                :pick="(id: string) => pickShown(q, id)"
              />
              <SetupChoices
                v-else
                :q="q"
                :picked="picked(q)"
                :labelledby="`setup-q-${q.id}-label`"
                :testid="`setup-${q.id}`"
                rows
                :pictured="alone"
                @pick="pick(q, $event)"
              />
              <!-- Suggest a change, in the chat (2026-12-03): only under an answer Shiro
                   gave. A question only the writer can answer has nothing to redo. -->
              <SetupTell
                v-if="
                  shiro &&
                  (q.type === 'text' || q.type === 'line' || q.type === 'list') &&
                  (!!q.default.trim() || asking === q.id)
                "
                :testid="`setup-tell-${q.id}`"
                :busy="asking === q.id"
                @go="emit('change', q)"
              />
            </div>
          </template>

          <!-- The step's craft tip, on its first screen: one quiet line. -->
          <p
            v-if="current?.tip && inStep === 0 && screen?.kind !== 'look'"
            class="tip"
            data-testid="setup-tip"
          >
            {{ current.tip }}
          </p>
        </div>
      </div>

      <!-- Where the writer is: a segment a step, filling as its questions go by. A segment names
           its step and takes the writer there. -->
      <nav class="segments" :aria-label="t('home.create.setup.steps')">
        <ol>
          <li v-for="(s, i) in steps" :key="s.id">
            <button
              type="button"
              class="segment"
              :class="{ done: stepDone(s.id) }"
              :style="{ '--fill': fill(s.id, i) }"
              :title="s.title"
              :aria-label="stepDone(s.id) ? `${s.title}, ${t('home.create.setup.done')}` : s.title"
              :aria-current="s.id === screen?.step ? 'step' : undefined"
              :data-testid="`setup-step-${s.id}`"
              @click="goStep(s.id)"
            >
              <span class="bar" aria-hidden="true"><i /></span>
            </button>
          </li>
        </ol>
      </nav>
    </section>
  </div>
</template>

<style scoped>
/* The book's page on the left, one thing to answer on the right, the way along under it. */
.setup {
  display: grid;
  grid-template-columns: minmax(300px, 340px) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: var(--space-7, 48px);
  width: min(980px, 100%);
  flex: 1;
  min-height: 0;
  align-items: stretch;
  text-align: left;
}
@media (max-width: 999px) {
  .setup {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
  }
  .book-page {
    display: none;
  }
}

/* Alone (With AI): the question in the middle of the sheet, nothing beside it; the page comes back
   on the last look, every answer on it. */
.setup.centred {
  margin-inline: auto;
  padding-inline: var(--space-6);
}
.setup.centred:not(.looking) {
  grid-template-columns: minmax(0, 1fr);
}
.setup.centred.looking .book-page {
  margin-top: var(--space-6);
}
.setup.centred:not(.looking) .book-page {
  display: none;
}
.setup.centred:not(.looking) .screen,
.setup.centred:not(.looking) .segments ol {
  margin-inline: auto;
}
.setup.centred:not(.looking) .screen {
  width: min(640px, 100%);
}
.setup.centred:not(.looking) :is(.crumb, .ask, .why, .tip) {
  text-align: center;
  margin-inline: auto;
}
.setup.centred:not(.looking) .crumb {
  margin-bottom: 0;
}
.setup.centred:not(.looking) .why {
  margin-top: 0;
  margin-bottom: var(--space-3);
}

/* The last look: the page holds every answer; beside it, what making the book makes of them. */
.setup.looking .segments {
  visibility: hidden;
}
.makes {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-4);
  padding: var(--space-5);
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
}
.makes ul {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.makes li {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  font: var(--type-ui-body);
  color: var(--ink);
}
.makes li.later {
  color: var(--ink-faint);
  padding-top: var(--space-3);
  border-top: 1px solid var(--line);
}
.makes-icon {
  flex: none;
  margin-top: 2px;
  color: var(--ink-faint);
}

/* The back cover (With AI's last look, pick 6C): the question's words above, centred; under them the
   book's back, the same paper jacket as the cover in the rail with its crease on the other side,
   the logline as its blurb, the answers in serif, and what making the book puts inside. The cover
   in the rail stays where it is. */
.setup.back {
  container-type: inline-size;
  padding-bottom: var(--space-5);
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  gap: var(--space-4);
  position: relative;
}
.setup.back .panel {
  order: -1;
}
/* Over the centred page's own top margin: the jacket starts under the words and stays above the
   foot, scrolling inside when it holds more. */
.setup.centred.back .book-page {
  margin: 0;
}
.setup.back .stage {
  justify-content: flex-start;
  overflow: visible;
  padding-bottom: 0;
}
.setup.back .segments {
  display: none;
}
.setup.back :is(.crumb, .ask, .why) {
  text-align: center;
  margin-inline: auto;
}
.setup.back .book-page {
  position: relative;
  justify-self: center;
  width: min(960px, 100%);
  min-height: 0;
  max-height: 100%;
  overflow-y: auto;
  /* Two halves (2026-12-04): the blurb and the answers on the left, a hairline, and what
     goes inside the book on the right, so the jacket fits above the foot. */
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  grid-auto-rows: min-content;
  align-content: start;
  column-gap: var(--space-6);
  row-gap: var(--space-4);
  padding: var(--space-6) var(--space-7, 48px) var(--space-6) var(--space-6);
  border-radius: 6px 2px 2px 6px;
  background: color-mix(in srgb, var(--sheet) 95%, var(--label-ochre) 5%);
  box-shadow:
    0 1px 1px rgb(0 0 0 / 0.14),
    0 14px 26px -14px rgb(0 0 0 / 0.42);
}
/* The crease by the spine, on the right of a back cover. */
.setup.back .book-page::after {
  content: '';
  position: absolute;
  inset: 0 0 0 auto;
  width: 8px;
  background: linear-gradient(
    270deg,
    rgb(0 0 0 / 0.16),
    rgb(255 255 255 / 0.12) 70%,
    rgb(0 0 0 / 0.06)
  );
  pointer-events: none;
}
.blurb {
  margin: 0 calc(var(--space-2) * -1);
  padding: 2px var(--space-2);
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 22px;
  line-height: 1.3;
  color: var(--ink);
  text-align: left;
  text-wrap: pretty;
  cursor: pointer;
}
.blurb:hover {
  background: var(--hover);
}
.blurb-field {
  font-family: var(--font-serif);
  font-size: 18px;
}
.setup.back .page-row {
  grid-template-columns: 132px minmax(0, 1fr);
}
.setup.back .page-row dt {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.setup.back .page-row dd > .page-line:first-child {
  font-family: var(--font-serif);
  font-size: 17px;
  line-height: 1.35;
}
.contents {
  display: contents;
}
.back-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}
.inside {
  padding-left: var(--space-6);
  border-left: 1px solid color-mix(in srgb, var(--ink) 12%, transparent);
}
@container (max-width: 640px) {
  .setup.back .book-page {
    grid-template-columns: minmax(0, 1fr);
  }
  .inside {
    padding: var(--space-3) 0 0;
    border-left: 0;
    border-top: 1px solid color-mix(in srgb, var(--ink) 12%, transparent);
  }
}
.inside .page-title {
  margin-bottom: var(--space-2);
}
.inside ul {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.inside li {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  font: var(--type-ui-meta);
  color: var(--ink);
}
.inside li.later {
  margin-top: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid color-mix(in srgb, var(--ink) 12%, transparent);
  color: var(--ink-faint);
}
/* Arriving (7A): the ensō draws once on the empty jacket, then the words settle on it. */
.look-enso {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 56px;
  height: 56px;
  margin: -28px 0 0 -28px;
  fill: none;
  stroke: var(--ai);
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-dasharray: 80;
  stroke-dashoffset: 80;
  opacity: 0;
  pointer-events: none;
  animation:
    enso-draw 0.7s var(--ease-out, ease-out) forwards,
    enso-go 0.3s ease 0.75s forwards;
}
@keyframes enso-draw {
  from {
    opacity: 1;
  }
  to {
    opacity: 1;
    stroke-dashoffset: 0;
  }
}
@keyframes enso-go {
  from {
    opacity: 1;
    stroke-dashoffset: 0;
  }
  to {
    opacity: 0;
    stroke-dashoffset: 0;
  }
}
.setup.back.arriving .book-page > :not(.look-enso) {
  animation: settle 0.45s var(--ease-out, ease-out) 0.8s both;
}
@keyframes settle {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
}
/* Make the outline (8A): the back cover lifts away as the outline comes. */
.setup.back.leaving .book-page {
  transition:
    transform 0.36s var(--ease-in, ease-in),
    opacity 0.36s ease;
  transform: translateY(-14px) scale(0.97);
  opacity: 0;
}
.setup.back.leaving .panel {
  transition: opacity 0.3s ease;
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .look-enso {
    display: none;
  }
  .setup.back.arriving .book-page > :not(.look-enso) {
    animation: none;
  }
  .setup.back.leaving :is(.book-page, .panel) {
    transition: none;
  }
}

/* Bled: the page is the sheet's cover, from its left edge to the foot, in the book's colour, its
   kicker and title on it (the template's sentence step, .slab); the question has the rest. */
.setup.bleed {
  width: 100%;
  grid-template-columns: minmax(340px, 38%) minmax(0, 1fr);
  gap: 0;
}
.setup.bleed .book-page {
  align-self: stretch;
  max-height: none;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  gap: var(--space-5);
  padding: var(--space-6) var(--space-6) var(--space-6) calc(var(--space-6) + 8px);
  border-radius: 0;
  background: color-mix(in srgb, var(--tone) 22%, var(--sheet));
  box-shadow: inset 8px 0 0 color-mix(in srgb, var(--tone) 55%, var(--sheet));
}
.setup.bleed.plain .book-page {
  background: var(--sheet-sunken);
  box-shadow: inset 8px 0 0 var(--line-strong);
}
.page-head {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin-bottom: var(--space-4);
}
.setup.bleed .page-title {
  margin-bottom: 0;
}
.setup.bleed .panel {
  padding: 0 var(--space-6);
}
.setup.bleed .screen {
  width: min(640px, 100%);
  margin-inline: auto;
}
.setup.bleed .segments {
  width: min(640px, 100%);
  margin-inline: auto;
}
@media (max-width: 999px) {
  .setup.bleed {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }
  .setup.bleed .book-page {
    display: flex;
    padding-block: var(--space-5) var(--space-4);
  }
  .setup.bleed .book-page > :not(.page-head) {
    display: none;
  }
  .setup.bleed .page-head {
    margin: 0;
  }
}
/* An answer changed where it is: its field, or its choices as a row of pills. */
.page-edit {
  margin: 2px 0;
}
.page-field {
  width: 100%;
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--ink);
  border-radius: var(--radius-sm);
  background: var(--sheet);
  font: var(--type-synopsis);
  color: var(--ink);
  resize: vertical;
}
.page-field:focus {
  outline: none;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--focus) 32%, transparent);
}
.page-choices {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.page-choice {
  padding: 3px var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: var(--sheet);
  font: var(--type-ui-meta);
  color: var(--ink);
  cursor: pointer;
}
.page-choice[aria-checked='true'] {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--sheet);
}
.setup.looking .page-row.now dt {
  color: var(--ink-muted);
}

/* The page: the cover's inside, as on the book's sentence and its last look. */
.book-page {
  align-self: start;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-5);
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
  max-height: 100%;
  overflow: auto;
}
.page-title {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-label);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
/* The template sheet's Inside list: a label, then the answers, the first a value, the rest its
   hints; a hairline between steps. */
.page-rows {
  margin: 0;
  display: flex;
  flex-direction: column;
}
.page-row {
  display: grid;
  grid-template-columns: 108px minmax(0, 1fr);
  gap: var(--space-3);
  padding: var(--space-3) 0;
  border-top: 1px solid color-mix(in srgb, var(--ink) 12%, transparent);
}
.page-row dt {
  font: var(--type-ui-body-strong);
  color: var(--ink-muted);
}
.page-row.now dt {
  color: var(--ink);
}
.page-row dd {
  margin: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.page-line {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 0 calc(var(--space-2) * -1);
  padding: 1px var(--space-2);
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-align: left;
  cursor: pointer;
}
/* After the first, an answer is a hint under it: smaller, on one line. */
.page-row dd > .page-line ~ .page-line {
  -webkit-line-clamp: 1;
  font: var(--type-ui-meta);
}
.page-line.own {
  color: var(--ink);
}
.page-row dd > .page-line ~ .page-line.own {
  color: var(--ink-muted);
}
.page-line:hover {
  background: var(--hover);
}
.page-line.here {
  box-shadow: inset 2px 0 0 var(--ink);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}
.page-line.own:not(.here) {
  animation: page-in 0.32s var(--ease-out, ease-out);
}
@keyframes page-in {
  from {
    opacity: 0;
    transform: translateY(2px);
  }
}
.page-line.empty {
  font-style: italic;
  color: var(--ink-faint);
}
.page-gap {
  display: block;
  height: 6px;
  width: 60%;
  margin: 7px 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ink) 8%, transparent);
}
.page-note {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}

/* The question: big, its why line under it, the answers in one column. */
.panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.stage {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  /* Held in the middle of the column; a tall screen starts at its top and scrolls. */
  justify-content: safe center;
  padding-block: var(--space-5);
  /* Room for the fields' focus rings. */
  padding-inline: 4px;
  margin-inline: -4px;
}
.screen {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: min(600px, 100%);
}
.crumb {
  /* Close to the question it leads into. */
  margin: 0 0 calc(var(--space-2) * -1);
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.ask {
  margin: 0;
  font: var(--type-book-title);
  color: var(--ink);
  text-wrap: balance;
  outline: none;
}
.ask label {
  cursor: text;
}
.why {
  margin: calc(var(--space-2) * -1) 0 var(--space-1);
  max-width: 62ch;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.q {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.q-label {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
/* The tip: an editor's word under the answers. */
.tip {
  margin: var(--space-2) 0 0;
  max-width: 62ch;
  font: var(--type-synopsis);
  font-style: italic;
  color: var(--ink-muted);
}
/* The line that refines a pick comes in under it. */
.q.follows {
  animation: follows 0.22s ease-out;
}
@keyframes follows {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}
.legend {
  display: flex;
  gap: var(--space-3);
  margin: 0;
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.legend .writer {
  border-radius: 3px;
  padding: 0 2px;
  background: color-mix(in srgb, var(--ai) 14%, transparent);
}
.legend .shiro {
  text-decoration: underline dotted color-mix(in srgb, var(--ai) 70%, transparent);
  text-decoration-thickness: 1.5px;
  text-underline-offset: 4px;
}
/* The length and its chapters on one line: "80,000 words in 27 chapters". */
.paired {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
}
.paired .in {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* Shiro's text answer: the writer's words shaded and Shiro's dotted, in a field's frame. */
.marked-field {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--lift);
}
.marked-field:hover {
  border-color: var(--field-edge-hover);
}
.marked-field:focus-within {
  border-color: var(--ink);
}
.asking {
  animation: asking 1.2s ease-in-out infinite;
}
@keyframes asking {
  50% {
    opacity: 0.45;
  }
}
.length {
  align-self: flex-start;
}

/* The way along: the first run's hairline, in a segment a step. */
.segments {
  padding: var(--space-3) 0 var(--space-1);
}
.segments ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  gap: 6px;
  width: min(360px, 100%);
}
.segments li {
  flex: 1;
  min-width: 0;
}
.segment {
  display: block;
  width: 100%;
  padding: 8px 0;
  border: 0;
  background: none;
  cursor: pointer;
}
.bar {
  display: block;
  height: 2px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ink) 14%, transparent);
  overflow: hidden;
}
.segment:hover .bar {
  background: color-mix(in srgb, var(--ink) 28%, transparent);
}
.bar i {
  display: block;
  height: 100%;
  background: var(--ink);
  transform-origin: left;
  transform: scaleX(var(--fill));
  transition: transform var(--dur-slow, 0.3s) var(--ease, ease);
}
.segment:focus-visible {
  outline: 2px solid var(--focus, var(--ink));
  outline-offset: 2px;
  border-radius: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .q.follows,
  .page-line.own:not(.here),
  .asking {
    animation: none;
  }
  .bar i {
    transition: none;
  }
}
</style>
