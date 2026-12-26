import {
  briefScene,
  castVoices,
  chapterScenes,
  characterVoiceSkill,
  checkContinuity,
  draftContext,
  draftSystem,
  draftVoices,
  emptyLedger,
  estimateDraft,
  firstWords,
  forgetScene,
  applyAll,
  insertOp,
  LEDGER_FILE,
  ledgerBudget,
  loadProposal,
  newChangeSet,
  notedFrom,
  noteScene,
  PLAN_TRIES,
  outline,
  paragraphs,
  payoffNotes,
  payoffsIn,
  planPayoffs,
  priceOf,
  profileOf,
  proposeOps,
  readLedger,
  SHARED_LEDGER_FILE,
  tasteRules,
  VOICE_WORDS,
  voicesFor,
  voicesToDraft,
  withDrafts,
  withTasteRules,
  writersVoice,
  steerRules,
  type Book,
  type DraftCheck,
  type ModelHandle,
  type ModelRef,
  type Op,
  type StoryLedger,
} from '@shiro/ai'
import {
  countWords,
  draftAims,
  hiddenFromShiro,
  openTips,
  sceneInfo,
  settingUpOf,
  statusesFor,
  stripPrompts,
  templateFrame,
  layUnder,
  type FrameHeading,
  unwritten,
  langOf as languageOf,
  type Comment,
  type Language,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useBackend } from '../backend/types'
import { useActionsStore } from './actions'
import { useAgentsStore } from './agents'
import { useAiStore } from './ai'
import { useCommentsStore } from './comments'
import { inOrder, stepFailed, useSceneJob, type StepResult } from './sceneJob'
import { useSkillsStore } from './skills'
import { useStructuresStore } from './structures'
import { useShiroStore } from './shiro'
import { useWorkspaceStore } from './workspace'

/**
 * What a draft is told about the empty headings it writes under (`templateFrame`). Each beat is a
 * call of its own that hears this: so it says to begin a part with its heading only as the passage
 * gets there, and never twice (`layUnder` keeps them once all the same).
 */
const UNDER_HEADINGS: Record<Language, (headings: string[]) => string> = {
  en: (h) =>
    `The scene is laid out under these headings, in this order: ${h.map((x) => `“${x}”`).join(', ')}. When the passage moves on to the next part, begin it with that heading on a line of its own (## Heading), written exactly as here. Never repeat a heading the text so far already has, and add no other headings.`,
  fr: (h) =>
    `La scène est découpée sous ces titres, dans cet ordre\u00a0: ${h.map((x) => `«\u00a0${x}\u00a0»`).join(', ')}. Quand le passage arrive à la partie suivante, commencez-la par son titre sur une ligne à part (## Titre), écrit exactement comme ici. Ne répétez jamais un titre que le texte a déjà, et n’ajoutez aucun autre titre.`,
  de: (h) =>
    `Die Szene ist unter diesen Überschriften angelegt, in dieser Reihenfolge: ${h.map((x) => `„${x}“`).join(', ')}. Wenn der Text zum nächsten Teil übergeht, beginne ihn mit seiner Überschrift in einer eigenen Zeile (## Überschrift), genau so geschrieben wie hier. Wiederhole nie eine Überschrift, die der Text schon hat, und füge keine weiteren hinzu.`,
  es: (h) =>
    `La escena está dividida bajo estos títulos, en este orden: ${h.map((x) => `«${x}»`).join(', ')}. Cuando el pasaje llegue a la parte siguiente, empiézala con su título en una línea propia (## Título), escrito exactamente como aquí. No repitas nunca un título que el texto ya tenga ni añadas otros.`,
  hi: (h) =>
    `दृश्य इन शीर्षकों के नीचे, इसी क्रम में बँटा है: ${h.map((x) => `“${x}”`).join(', ')}। जब अंश अगले हिस्से पर पहुँचे, तो उसे उसके शीर्षक से शुरू करें, जो अपनी अलग पंक्ति में हो (## शीर्षक) और ठीक वैसे ही लिखा हो जैसे यहाँ है। जो शीर्षक पाठ में पहले से है, उसे कभी न दोहराएँ, और कोई दूसरा शीर्षक न जोड़ें।`,
  ja: (h) =>
    `このシーンは、次の見出しでこの順に区切られています：${h.map((x) => `「${x}」`).join('、')}。本文が次の部分に進んだら、その見出しを独立した行に（## 見出し）、ここに書かれているとおりに置いてから始めてください。すでに本文にある見出しは繰り返さず、ほかの見出しも加えないでください。`,
}
export const underHeadings = (headings: string[], lang: string) =>
  UNDER_HEADINGS[languageOf(lang)](headings)

/**
 * A draft put in its scene, as Shiro's own words: in a scene of a template's headings and prompts
 * alone (which hold none of the writer's words) it takes their place, laid under the same headings
 * (`layUnder`), whatever the model made of them; else it goes after what the scene holds. `open`:
 * the draft stopped part way (a pause) and goes on later, so the headings still to come are not
 * added yet.
 */
export function draftOp(
  node: { id: string; title: string },
  body: string,
  text: string,
  o: { open?: boolean } = {},
): Op {
  const frame = templateFrame(body)
  return frame
    ? {
        kind: 'text',
        scene: node.id,
        title: node.title,
        old: body.trim(),
        new: layUnder(frame, text, { open: !!o.open }).trim(),
        origin: 'generated',
      }
    : insertOp(node, body, body.length, `${body.trim() ? '\n\n' : ''}${text}`)
}

/** A scene being drafted, as the first draft step shows it. */
export interface LiveDraft {
  scene: string
  /**
   * Reading the scenes before, planning the book's setups and voices, its brief, its words, the
   * notes on it, its chapter's check, the comments held for the chapter's end.
   */
  phase: 'reading' | 'planning' | 'brief' | 'writing' | 'checking' | 'chapter' | 'comments'
  /** Shiro's brief for the scene, once written: where it starts, its turn, its last image. */
  brief: string[]
  /** The beat being written, by its place among the scene's beats; -1 before the first. */
  beat: number
  /** The words so far, as the model sends them. */
  text: string
}

/** Drafts wait here, per scene, until the writer accepts them in the editor. */
export const DRAFTS_DIR = '.shiro/drafts'
/** At most this many scenes in one run. */
/** Scenes ticked when the list opens; the writer can tick more (AI spec section 3.4). */
export const MAX_SCENES = 5

export interface Draft {
  scene: string
  text: string
  model: string
  at: string
  /**
   * With AI's first draft wrote it into its scene as it came (docs/start-with-ai, "The first
   * draft"): the record stays for the engine (checks, the taste check, the writer's voice), the
   * scene's own text is what it reads, and no ghost text shows.
   */
  inBook?: boolean
  /**
   * The draft stopped in the middle of this scene (a pause, credits run out): the beats before
   * this one are in the book, and the scene goes on from it when the draft does.
   */
  nextBeat?: number
  /**
   * The whole draft's one entry in History, which every scene of it joins (`landInBook`): kept
   * with each scene, so a draft that goes on after the app restarted joins it too.
   */
  run?: { id: string; title: string }
  /**
   * The template's headings the scene was drafted under (`templateFrame`): once part of it is in
   * the book the scene no longer reads as a template, and a draft that goes on, or is written
   * again, still writes under them.
   */
  frame?: FrameHeading[]
}

/** How one scene is drafted: where its words go, and what the run it belongs to does on a stop. */
interface DraftHow {
  /** Written into its scene as it comes (With AI's first draft), not kept as ghost text. */
  inBook?: boolean
  /** This scene's own direction, instead of the run's (Write again with a fix). */
  guide?: string
  /** Shiro Cloud stopped it: what runs once the writer has taken the way on. */
  again?: () => void
  /** Stops the run this scene belongs to where it is, to go on later. */
  hold?: () => void
}

/**
 * Next scenes (AI spec section 3.4): drafts the next empty scenes of the outline from their
 * synopsis and beats, one after another, in the background. Drafts are never inserted: each one
 * waits as ghost text the next time its scene opens.
 */
export const useNextScenesStore = defineStore('nextScenes', () => {
  const workspace = useWorkspaceStore()
  const cloud = useBackend().cloud ?? null
  /**
   * A cloud project someone else is in too, where drafts become proposals for the team. Alone in
   * it, as in every book on the web and the phone, drafts wait as ghost text like a local book's.
   * The members list is read once a minute at most; when it cannot be read, the book counts as
   * the writer's own.
   */
  let members: { id: string; at: number; many: boolean } | null = null
  async function shared(): Promise<boolean> {
    const id = workspace.currentId
    if (!id || !cloud?.isCloud(id)) return false
    if (members?.id === id && Date.now() - members.at < 60_000) return members.many
    const many = await cloud.api
      .members(id)
      .then((r) => r.members.length > 1)
      .catch(() => false)
    members = { id, at: Date.now(), many }
    return many
  }

  const drafts = shallowRef<Record<string, Draft>>({})
  /**
   * The words of each scene proposed to the team, while the proposal waits (a shared book): they
   * count toward the book's length and stand as the scene before, as a draft waiting does
   * (docs/start-with-ai, "Length in words"). Counted as nothing, the scenes after shared the whole
   * target again and the draft ran a third over it. Read from the proposals when the book opens.
   */
  let proposedTexts: Record<string, string> = {}
  /**
   * What the run asked of each scene it drafted whole, and what came: how its model's length runs.
   * Kept while the book is open, through pauses and the taste check.
   */
  const ran = new Map<string, { asked: number; wrote: number }>()
  /** The whole draft's one entry in History: each scene joins it as it lands. */
  let entry: { id: string; title: string } | null = null
  /** The story ledger the first draft engine keeps (draft/engine.ts in @shiro/ai). */
  const ledger = shallowRef<StoryLedger>(emptyLedger())
  async function load() {
    const fs = workspace.vault?.fs
    drafts.value = {}
    proposedTexts = {}
    ran.clear()
    const fresh = emptyLedger()
    ledger.value = fresh
    entry = null
    if (!fs) return
    const out: Record<string, Draft> = {}
    // No drafts kept yet does not mean no ledger: in a shared book drafts are proposals, and the
    // ledger was never read there.
    for (const e of (await fs.exists(DRAFTS_DIR)) ? await fs.list(DRAFTS_DIR) : []) {
      if (e.kind !== 'file' || !e.name.endsWith('.json')) continue
      try {
        const d = JSON.parse(await fs.read(`${DRAFTS_DIR}/${e.name}`)) as Draft
        if (d.scene && d.text) out[d.scene] = d
      } catch {
        // A broken draft is skipped.
      }
    }
    drafts.value = out
    // The whole draft's entry in History, from the scenes it wrote: the draft that goes on joins it.
    entry = Object.values(out).find((d) => d.inBook && d.run)?.run ?? null
    // Kept with the writer's own files now; a book from before still has it where it was shared.
    const at = (await fs.exists(LEDGER_FILE))
      ? LEDGER_FILE
      : (await fs.exists(SHARED_LEDGER_FILE))
        ? SHARED_LEDGER_FILE
        : null
    const read = readLedger(at ? await fs.read(at).catch(() => null) : null)
    // Changed while the file was read: what was kept since is the newer.
    if (ledger.value === fresh && workspace.vault?.fs === fs) ledger.value = read
    await settleProposed()
    // The app closed in the middle of the draft (at the taste check, a pause, a stop): the run was
    // in memory only. It waits paused again on what is left, so the stop's card and Resume show
    // where it stopped; the unwritten scenes showed as empty pages, with only Write the rest.
    const v = workspace.vault
    const s = v ? settingUpOf(v.project) : null
    if (s?.by === 'ai' && s.step === 'draft' && !book.job.value) book.hold(toWrite())
  }
  watch(
    () => workspace.vault,
    () => void load(),
    { immediate: true },
  )
  async function saveDraft(d: Draft) {
    const fs = workspace.vault?.fs
    if (!fs) return
    if (!(await fs.exists(DRAFTS_DIR))) await fs.mkdir(DRAFTS_DIR)
    await fs.write(`${DRAFTS_DIR}/${d.scene}.json`, `${JSON.stringify(d, null, 2)}\n`)
    drafts.value = { ...drafts.value, [d.scene]: d }
  }
  /** Keeps the ledger: Shiro's working file, its notes after each scene. */
  async function saveLedger(l: StoryLedger) {
    ledger.value = l
    const fs = workspace.vault?.fs
    if (!fs) return
    // One write after another: two saves close together never land on disk in the wrong order.
    const write = writing.then(async () => {
      if (!(await fs.exists(PRIVATE_DIR))) await fs.mkdir(PRIVATE_DIR)
      await fs.write(LEDGER_FILE, `${JSON.stringify(l, null, 2)}\n`)
    })
    writing = write.catch(() => {})
    await write
  }
  let writing: Promise<void> = Promise.resolve()
  const PRIVATE_DIR = LEDGER_FILE.slice(0, LEDGER_FILE.lastIndexOf('/'))
  /**
   * The ledger as it stands now, changed by `f`, and kept. A call that took a while gives what it
   * found as `f`, applied when it comes back: what was kept meanwhile (a comment held, a check
   * found, another note) stays. Saving the copy the call started from wiped it.
   */
  const updateLedger = (f: (l: StoryLedger) => StoryLedger) => saveLedger(f(ledger.value))
  /**
   * The scenes whose draft went to the team as a proposal, once the team has settled it: taken,
   * the scene holds it and its note stays; turned down or withdrawn, the scene is empty again, its
   * note goes, as what never happened, and it can be drafted again. True when any was settled.
   */
  async function settleProposed(): Promise<boolean> {
    const was = ledger.value.proposed
    if (!was) return false
    const b = useShiroStore().book()
    if (!b) return false
    const v = b.vault
    const gone: string[] = []
    const texts: Record<string, string> = {}
    for (const [scene, id] of Object.entries(was)) {
      const p = await loadProposal(b, id).catch(() => null)
      const op =
        p?.change.state === 'proposed'
          ? p.change.ops.find(
              (op, i) => 'scene' in op && op.scene === scene && p.change.opState[i] === 'waiting',
            )
          : undefined
      if (!op) gone.push(scene)
      else texts[scene] = op.kind === 'text' ? op.new : op.kind === 'insert' ? op.text.trim() : ''
    }
    if (workspace.vault !== v) return false
    // The words kept when it was proposed stand, as the note read them; else the proposal's own.
    for (const k of Object.keys(texts)) texts[k] = proposedTexts[k] ?? texts[k]!
    proposedTexts = texts
    if (!gone.length) return false
    await updateLedger((l) => {
      const proposed = { ...l.proposed }
      let out = l
      for (const scene of gone) {
        delete proposed[scene]
        if (!v.node(scene) || unwritten(v.bodyOf(scene))) out = forgetScene(out, scene)
      }
      const { proposed: _p, ...rest } = out
      void _p
      return Object.keys(proposed).length ? { ...rest, proposed } : rest
    })
    return true
  }
  /**
   * The writer took Shiro's draft of a scene into the book: the scene moves on from the book's
   * first status (To do) to its second (First draft), as the work does (docs/start-with-ai, "The
   * first draft"). A status the writer set further on stays.
   */
  async function markDrafted(scene: string) {
    const v = workspace.vault
    const n = v?.node(scene)
    if (!v || !n) return
    const [first, second] = statusesFor(v.project)
    const now = typeof n.meta.status === 'string' ? n.meta.status : ''
    if (!second || (now && now !== first)) return
    await v.updateMeta(scene, { status: second })
    workspace.touch()
  }
  /**
   * The writer accepted or dismissed a draft. `dropped`: its text went with it, so the ledger
   * forgets what it noted from it (what happened, the people it moved, its facts and threads), or
   * every later scene was written to agree with a scene that no longer exists.
   */
  async function clearDraft(scene: string, o: { dropped?: boolean } = {}) {
    const fs = workspace.vault?.fs
    const next = { ...drafts.value }
    delete next[scene]
    drafts.value = next
    if (fs && (await fs.exists(`${DRAFTS_DIR}/${scene}.json`)))
      await fs.remove(`${DRAFTS_DIR}/${scene}.json`)
    // What a check found in the draft goes with it.
    const forget = !!o.dropped && !!ledger.value.scenes[scene]
    if (ledger.value.checks?.[scene] || forget) {
      const checks = { ...ledger.value.checks }
      delete checks[scene]
      await saveLedger({ ...(forget ? forgetScene(ledger.value, scene) : ledger.value), checks })
    }
  }

  /**
   * With AI's first draft goes into the book at once (2026-12-03): no Keep scene by
   * scene. Every draft waiting in a scene the writer has not written in becomes one change of
   * Shiro's: one entry in History (`title`) that takes it all back, each scene snapshotted first,
   * its words in the AI use report and Shiro's in the day's tally, as any change of Shiro's. A
   * scene the writer wrote in since keeps its draft as ghost text, to keep or drop in Write.
   * The scenes it went into, in book order.
   */
  async function keepAll(title: string): Promise<string[]> {
    const v = workspace.vault
    const b = useShiroStore().book()
    if (!v || !b) return []
    // A draft already written into its scene is not put back: an empty scene there is one the
    // writer emptied since.
    const waiting = v.scenes().filter((n) => {
      const d = drafts.value[n.id]
      return !!d?.text.trim() && !d.inBook && unwritten(v.bodyOf(n.id))
    })
    if (!waiting.length) return []
    const cs = newChangeSet(title, drafts.value[waiting[0]!.id]!.model)
    const [first, second] = statusesFor(v.project)
    for (const n of waiting) {
      cs.ops.push(draftOp(n, v.bodyOf(n.id), drafts.value[n.id]!.text))
      cs.opState.push('waiting')
      // The scene moves on from To do to First draft, in the same change, as markDrafted does.
      const now = typeof n.meta.status === 'string' ? n.meta.status : ''
      if (second && (!now || now === first)) {
        cs.ops.push({
          kind: 'meta',
          scene: n.id,
          title: n.title,
          before: { status: now || null },
          after: { status: second },
        })
        cs.opState.push('waiting')
      }
    }
    await applyAll(b, cs)
    const kept = waiting
      .filter((n) =>
        cs.ops.some(
          (op, i) =>
            op.kind !== 'meta' && 'scene' in op && op.scene === n.id && cs.opState[i] === 'applied',
        ),
      )
      .map((n) => n.id)
    for (const id of kept) await clearDraft(id)
    workspace.touch()
    return kept
  }

  // ---------------------------------------------------------------- choosing

  /**
   * The list the Write bar shows: scenes after this one, empty, with a synopsis or beats; from the
   * book's first scene with `from` null (docs/start-with-ai, "Draft").
   */
  const choosing = ref<{
    from: string | null
    guide: string
    model: ModelRef | null
    scenes: { id: string; title: string; chapter: string; ticked: boolean }[]
  } | null>(null)

  function candidates(from: string | null) {
    const v = workspace.vault
    if (!v) return []
    const rows = outline({ vault: v, world: null, book: null, cast: [] })
    const i = from === null ? -1 : rows.findIndex((r) => r.id === from)
    return rows.slice(i + 1).filter((r) => {
      // Shiro never drafts a scene the writer hid from it, nor one locked against changes.
      if (r.hidden || useShiroStore().isLocked(r.id)) return false
      const n = v.node(r.id)
      const beats = n?.meta.beats
      // Its plan: an aim, beats or tips still open (docs/templates, “The scene's plan”).
      const hasPlan =
        !!r.synopsis?.trim() ||
        (Array.isArray(beats) ? beats.length > 0 : !!String(beats ?? '').trim()) ||
        (!!n && openTips(n.meta).length > 0)
      // A template's prompts and empty headings are not text: a scene holding only them is still
      // to write, and its draft writes under those headings.
      // Nor one whose draft waits as a proposal for the team (a shared book).
      return (
        unwritten(v.bodyOf(r.id)) &&
        hasPlan &&
        !drafts.value[r.id] &&
        !ledger.value.proposed?.[r.id]
      )
    })
  }

  function choose(from: string | null, opts: { guide: string; model: ModelRef | null }) {
    // A proposal the team settled since frees its scene: the list is made again once it is known.
    if (ledger.value.proposed)
      void settleProposed().then((settled) => {
        if (settled && choosing.value?.from === from) choose(from, opts)
      })
    const list = candidates(from)
    choosing.value = {
      from,
      ...opts,
      scenes: list.map((r, i) => ({
        id: r.id,
        title: r.title,
        chapter: r.chapter,
        ticked: i < MAX_SCENES,
      })),
    }
  }

  // ---------------------------------------------------------------- running

  let opts: { guide: string; model: ModelRef | null } = { guide: '', model: null }

  /**
   * The scene being drafted, as it happens (docs/start-with-ai, "The first draft"): Shiro reading
   * the story so far, then its brief for the scene, then the words as the model sends them, beat
   * by beat, then its notes and the chapter check. Null between scenes.
   */
  const live = shallowRef<LiveDraft | null>(null)
  const setLive = (id: string, patch: Partial<LiveDraft>) => {
    alive()
    if (live.value?.scene === id) live.value = { ...live.value, ...patch }
    showWaiting()
  }
  /**
   * Shiro's caret under a scene's title, before its first words: what Shiro does meanwhile (the
   * scene before noted, the book's plan, the chapter's check, the brief) and the brief's lines once
   * written, said there (docs/start-with-ai, "The first draft"). The page stood still, saying
   * nothing, for as long as these took.
   */
  function showWaiting() {
    const shiro = useShiroStore()
    const w = shiro.writing
    const l = live.value
    if (!w || w.text || !w.quiet || w.kind !== 'insert') return
    const own = l?.scene === w.scene
    const brief = own ? l.brief : []
    const phase = l?.phase
    const doing = brief.length
      ? null
      : phase === 'reading' || phase === 'checking'
        ? 'reading'
        : phase === 'planning' || phase === 'brief' || phase === 'chapter' || phase === 'comments'
          ? phase
          : null
    const was = w.waiting
    if (was?.doing === doing && was.brief.join('\n') === brief.join('\n')) return
    shiro.setLive({ ...w, waiting: { doing, brief } })
  }

  /**
   * A scene's work heard nothing for this long (no word, no beat, no step of the engine): the
   * model or the way to it stalled. It is stopped and asked once more, then the draft stops and
   * says so, rather than leaving the writer before a page that never fills (2026-12-04).
   */
  const STALL_MS = 150_000
  /**
   * Scenes whose Write call waits for a beat's first word on a model on this computer: reading the
   * run's largest prompt there can take longer than `STALL_MS` without a graphics card, and the
   * scene was taken for stalled. They get the engine calls' limit meanwhile.
   */
  const reading = new Set<string>()
  /** Tells each scene's watch that work moves; empty between scenes. */
  const pulses = new Set<() => void>()
  const alive = () => pulses.forEach((p) => p())
  /**
   * The engine's own calls (the notes, the plan, the voices, the brief, the chapter check, the
   * comments' rules and answers) stream nothing the watch hears: each tells it when it starts and
   * when it is back, and while one is out a slow model gets this long instead.
   */
  const CALL_STALL_MS = 600_000
  let calling = 0
  async function engineCall<T>(call: () => Promise<T>): Promise<T> {
    calling++
    alive()
    try {
      return await call()
    } finally {
      calling--
      alive()
    }
  }
  /** How long a scene's work may be silent before it counts as stalled. */
  const stallLimit = (id: string) => (calling || reading.has(id) ? CALL_STALL_MS : STALL_MS)
  /** The draft stopped because the model stopped answering. */
  const stalled = ref(false)

  /** Drafts' texts by scene, for the engine's reads. */
  const draftTexts = () => {
    const v = workspace.vault
    return Object.fromEntries(
      Object.entries(drafts.value).map(([k, d]) => [
        k,
        d.inBook && v?.node(k) ? stripPrompts(v.bodyOf(k)) : d.text,
      ]),
    )
  }

  /** What the scenes hold for the engine to read: drafts, and the words proposed to the team. */
  const waitingTexts = () => ({ ...proposedTexts, ...draftTexts() })

  /** Scenes before `id` the ledger catches up on at most, nearest first: older ones keep their plan. */
  const CATCH_UP = 6

  /**
   * The first draft engine around one scene (docs/start-with-ai, "The first draft"): the ledger
   * catches up on written scenes before it, then a brief for it. Null when no model takes the
   * notes: the scene is then drafted as before, from its plan and the scene before.
   */
  /**
   * The aims the draft writes to (docs/start-with-ai, "Length in words"): the Board's plan brought
   * to the book's target (`draftAims`), what the scenes drafted so far came to made up by `todo`,
   * the scenes still to write. Every scene in `todo` gives the plan alone. `paced`: the asks of the
   * run going on, scaled by how its model's length runs (`pace`); the estimate shows the plan's.
   */
  function aimsFor(todo: Iterable<string>, paced = false): Record<string, number> {
    const v = workspace.vault
    if (!v) return {}
    const t = v.project.goals?.target
    return draftAims(
      typeof t === 'number' && t > 0 ? t : null,
      aimedScenes(),
      todo,
      paced ? pace() : 1,
    )
  }
  /** Every scene of the book as `draftAims` weighs it: its words, its plan, its own target. */
  function aimedScenes() {
    const v = workspace.vault
    if (!v) return []
    const plan = useStructuresStore().progress?.aims ?? {}
    return v.scenes().map((s) => {
      // A template's headings and prompts are no words of the book's; a draft waiting is, and so
      // is one proposed to the team.
      const inBook = unwritten(v.bodyOf(s.id)) ? 0 : s.words
      const d = drafts.value[s.id]
      const p = proposedTexts[s.id]
      const own = sceneInfo(s).target
      return {
        id: s.id,
        words: Math.max(
          inBook,
          d && !d.inBook ? countWords(d.text) : 0,
          p !== undefined ? countWords(p) : 0,
        ),
        aim: plan[s.id] ?? null,
        own: own && own > 0 ? own : null,
      }
    })
  }
  /** What the run asked over what it got: over 1 for a model that writes short. */
  function pace(): number {
    let asked = 0
    let wrote = 0
    for (const r of ran.values()) {
      asked += r.asked
      wrote += r.wrote
    }
    return asked && wrote ? asked / wrote : 1
  }

  /**
   * How long a scene's chapter runs: the aims of its scenes still to write (`aims`), and the words
   * the others hold. Given the plan while each scene was asked for its caught-up aim, the chapter
   * said "this scene is its share of that, no more" to a scene asked for more.
   */
  function chapterAim(b: Book, id: string, aims: Record<string, number>): number | undefined {
    const v = b.vault
    const ch = v.chapterOf(id)?.id
    if (!ch) return undefined
    const held = Object.fromEntries(aimedScenes().map((s) => [s.id, s.words]))
    const sum = v
      .scenes()
      .filter((s) => v.chapterOf(s.id)?.id === ch)
      .reduce((w, s) => w + (aims[s.id] ?? held[s.id] ?? 0), 0)
    return sum || undefined
  }

  /** The model the scenes are written on: the run's, else the Write action's scene model. */
  function writeRef(): ModelRef | null {
    const actions = useActionsStore()
    const write = actions.find('continue')
    return opts.model ?? (write ? actions.modelRef(write, 'scene') : null)
  }
  /**
   * The context window the ledger is cut to: the notes model's, or the draft's when smaller. With
   * AI passes no model of its own, and the Write action's was never looked at: a ledger sized to a
   * 200k notes model went whole to a small one.
   */
  const draftWindow = (m: ModelHandle) => {
    const w = writeRef()
    return Math.min(m.profile.context, w ? profileOf(w.provider, w.modelId).context : Infinity)
  }

  /**
   * The notes model failed this many times one after another in this run: past `NOTES_TRIES`,
   * Shiro stops asking it until the run starts or goes on again, and the scenes are drafted from
   * the ledger as it stands. A weak model or a bad key cost some sixteen calls a scene, for nothing.
   */
  let notesFailed = 0
  const NOTES_TRIES = 3
  /** Why Shiro stopped taking its notes in this run, said once on the sheet; null while it takes them. */
  const notesOff = ref<string | null>(null)
  function notesAgain() {
    notesFailed = 0
    notesOff.value = null
  }
  /**
   * One call of the notes model, counted: an answer that does not come (`ok` false, or an error)
   * is one more failure in a row, one that comes clears them. A stop is no failure. Calls asked
   * together share `together`, and count as one failure however many of them fail: one rate limit
   * or timeout across the plan, the voices and the brief turned the notes off for the whole run.
   */
  async function asked<T>(
    call: () => Promise<T | null>,
    signal: AbortSignal,
    ok: (r: T) => boolean = () => true,
    together?: { failed: boolean },
  ): Promise<T | null> {
    let why = ''
    const r = await engineCall(call).catch((e: unknown) => {
      why = (e as Error)?.message || ''
      return null
    })
    if (signal.aborted) return r
    if (r && ok(r)) notesFailed = 0
    else if (together?.failed) return r
    else {
      if (together) together.failed = true
      if (++notesFailed >= NOTES_TRIES && !notesOff.value) notesOff.value = why || 'empty'
    }
    return r
  }

  async function prepare(
    b: Book,
    id: string,
    signal: AbortSignal,
    /** How long the scene's chapter runs, as the scene's own aim was worked out. */
    chapterWords: number | undefined,
  ): Promise<{
    system: ReturnType<typeof draftSystem>
    context: string
    beats: Record<number, string>
  } | null> {
    const m = await useAiStore().handle('draft-notes')
    if (!m || signal.aborted) return null
    const v = b.vault
    // The writer's own text sets the voice; without any, the first draft written does.
    if (!ledger.value.voice) {
      const voice = writersVoice(b, new Set(Object.keys(drafts.value)))
      if (voice) await updateLedger((l) => (l.voice ? l : { ...l, voice }))
    }
    const l = ledger.value
    const scenes = v.scenes()
    const at = scenes.findIndex((s) => s.id === id)
    const skipped = new Set(l.skipped ?? [])
    // A scene noted from other words than it holds now (the writer changed it since) is read
    // again, as a late read: its note was stale, and every scene after agreed with what it no
    // longer says.
    const unread = scenes
      .slice(0, Math.max(0, at))
      .filter((s) => !skipped.has(s.id) && !hiddenFromShiro(s))
      .map((s) => {
        const body = v.bodyOf(s.id)
        return {
          id: s.id,
          text:
            (unwritten(body) ? '' : stripPrompts(body).trim()) || drafts.value[s.id]?.text || '',
        }
      })
      .filter((s) => s.text.trim() && !notedFrom(l, s.id, s.text))
    // The nearest ones are read, in order; the older ones are left for good. They were read six
    // at a time with every scene drafted after, backwards through the manuscript.
    const missing = unread.slice(-CATCH_UP)
    const older = unread.slice(0, -CATCH_UP).map((s) => s.id)
    if (older.length)
      await updateLedger((x) => ({ ...x, skipped: [...new Set([...(x.skipped ?? []), ...older])] }))
    for (const s of missing) {
      if (signal.aborted) return null
      if (notesOff.value) break
      alive()
      const r = await asked(() => noteScene(m, b, ledger.value, s.id, s.text, signal), signal)
      // Kept as each comes: a pause in the middle of the catch-up loses none of the notes paid for.
      if (r) await updateLedger(r.apply)
    }
    if (signal.aborted) return null
    // Once a book: the setups and payoffs plan, each end tied to a beat, and each main character's
    // way of talking, as a POV voice skill the writer can change. A call that failed (too few
    // credits, the network) is asked again with the next scenes, a few times: it was kept as an
    // empty plan, and the whole book was drafted with no setups and no payoffs. The plan, the
    // voices and the brief read none of each other's answers, so they are asked together, and each
    // is kept as it comes, whatever happens to the others.
    const now = ledger.value
    const off = !!notesOff.value
    const together = { failed: false }
    const plan =
      !off && !now.payoffs && (now.tried?.payoffs ?? 0) < PLAN_TRIES
        ? asked(() => planPayoffs(m, b, now, signal), signal, undefined, together).then((p) =>
            p
              ? updateLedger((x) => (x.payoffs ? x : { ...x, payoffs: p.payoffs }))
              : signal.aborted
                ? undefined
                : updateLedger((x) => ({
                    ...x,
                    tried: { ...x.tried, payoffs: (x.tried?.payoffs ?? 0) + 1 },
                  })),
          )
        : null
    const names =
      !off && !now.cast && (now.tried?.cast ?? 0) < PLAN_TRIES
        ? voicesToDraft(
            runSkills(),
            b,
            v.scenes().map((s) => s.id),
          )
        : null
    // No one to give a voice to asks nothing, and is no answer of the model's.
    const voices = names
      ? (names.length
          ? asked(() => draftVoices(m, b, names, signal), signal, undefined, together)
          : draftVoices(m, b, names, signal)
        ).then(async (r) => {
          if (r) {
            const skills = useSkillsStore()
            for (const x of r.voices)
              await skills
                .save(characterVoiceSkill(x.name, x.talks, x.lines, langOf()), 'project')
                .catch(() => {})
            await updateLedger((x) => ({ ...x, cast: names }))
          } else if (!signal.aborted)
            await updateLedger((x) => ({
              ...x,
              tried: { ...x.tried, cast: (x.tried?.cast ?? 0) + 1 },
            }))
        })
      : null
    const texts = waitingTexts()
    // What the caret says while the scene waits for its words: the book's plan while it is out,
    // then the brief.
    let briefed = false
    setLive(id, { phase: plan || voices ? 'planning' : 'brief' })
    if (plan || voices)
      void Promise.all([plan, voices])
        .then(() => {
          if (!briefed && !signal.aborted && live.value?.scene === id)
            setLive(id, { phase: 'brief' })
        })
        .catch(() => {})
    alive()
    const [brief] = await Promise.all([
      off
        ? null
        : asked(
            () => briefScene(m, b, now, id, texts, signal),
            signal,
            (x) => !!x.parts,
            together,
          ),
      plan,
      voices,
    ])
    briefed = true
    if (signal.aborted) return null
    // What the writer sees of it while the scene waits for its words: where it starts, what it
    // turns on, the image it ends on, in the model's own words.
    const said = brief?.parts
      ? [brief.parts.going_in, brief.parts.turn, brief.parts.last_image].filter((x) => x.trim())
      : []
    if (said.length) setLive(id, { phase: 'brief', brief: said })
    // The ledger as the calls left it: the plan and what the catch-up read.
    const kept = ledger.value
    const due = payoffNotes(b, kept, id)
    return {
      // The ledger cut to the smaller room of the two models that read it: the notes' and the draft's.
      system: draftSystem(b, kept, { budget: ledgerBudget(draftWindow(m)), scene: id }),
      context: [
        draftContext(b, kept, id, {
          brief: brief?.brief ?? '',
          drafts: texts,
          chapterWords,
        }),
        due.text,
        castVoices(runSkills(), b, id),
      ]
        .filter(Boolean)
        .join('\n\n'),
      beats: due.beats,
    }
  }

  /**
   * The skills a drafting run reads: the project's, the writer's voices from their library, and
   * the library's styles the book names as how it sounds.
   */
  const runSkills = () => useSkillsStore().forBook
  const langOf = () =>
    (workspace.vault?.project.language as 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' | undefined) ??
    'en'

  /** After a scene is drafted: the ledger notes what changed, and the first draft sets the voice. */
  async function noteDraft(b: Book, id: string, text: string, signal: AbortSignal) {
    // The notes model failed too often in this run: the draft goes on without its notes.
    if (notesOff.value) return
    const m = await useAiStore().handle('draft-notes')
    if (!m || signal.aborted) return
    const r = await asked(() => noteScene(m, b, ledger.value, id, text, signal), signal)
    // Paid for and come back just as a pause came: kept, so Resume does not ask it again.
    if (!r) return
    await updateLedger((cur) => {
      const n = r.apply(cur)
      const voice = n.voice || firstWords(text, VOICE_WORDS)
      // A setup the draft did not plant, a payoff it did not pay: on its card, with Write again.
      const missed: DraftCheck[] = payoffsIn(n, id).flatMap((p) =>
        p.setup.scene === id && p.planted === false
          ? [{ id: `plant-${p.id}`, message: p.what, quote: '' }]
          : p.payoff.scene === id && p.paid === false
            ? [{ id: `pay-${p.id}`, message: p.pays, quote: '' }]
            : [],
      )
      const checks = { ...(n.checks ?? {}) }
      const kept = (checks[id] ?? []).filter((c) => !isPlan(c))
      if (kept.length || missed.length) checks[id] = [...kept, ...missed]
      else delete checks[id]
      return { ...n, voice, checks }
    })
  }
  /** A check from the setups and payoffs plan, not from the chapter check. */
  const isPlan = (c: DraftCheck) => /^(plant|pay)-/.test(c.id)

  /**
   * Drafts one scene from its synopsis and beats, with the story so far (the first draft engine):
   * a brief before it, the scene before read at length, the next one in view, and the ledger
   * noting what changed after it.
   */
  async function draftOne(
    id: string,
    signal: AbortSignal,
    how: DraftHow = {},
  ): Promise<StepResult> {
    const actions = useActionsStore()
    const write = actions.find('continue')
    const v = workspace.vault
    const b = useShiroStore().book()
    if (!write || !v || !b) return false
    // Drafted already, the job paused for the taste check right after it.
    if (skipOnce.delete(id)) return true
    // In the book and noted, the job paused right after: Resume has nothing to write again.
    if (how.inBook && !fixing.value.includes(id) && settled.has(id) && wholeInBook(id)) return true
    // At its turn, the scene as the book has it now: deleted, or written in by the writer since the
    // run began (during a pause), it is left as it is. Shiro's version went after theirs.
    if (!v.node(id)) return true
    const had = drafts.value[id]
    if (
      !fixing.value.includes(id) &&
      !had?.inBook &&
      (!unwritten(v.bodyOf(id)) || (!how.inBook && had))
    )
      return true
    stalled.value = false
    // Asked twice at most: a stall gets one more try before the draft stops.
    for (let attempt = 0; attempt < 2; attempt++) {
      // What a stopped call of this scene had written whole lands before the scene goes on from
      // it; a call that never comes back is not waited for long.
      const was = stopping.get(id)
      if (was) await Promise.race([was, untilAborted(signal), delay(5000)])
      if (signal.aborted) return false
      // One scene shows as it is drafted: a scene written again beside the draft leaves it be.
      if (!live.value || live.value.scene === id)
        live.value = { scene: id, phase: 'reading', brief: [], beat: -1, text: '' }
      const ac = new AbortController()
      const stop = () => ac.abort()
      signal.addEventListener('abort', stop, { once: true })
      let quiet = false
      let timer: ReturnType<typeof setTimeout> | undefined
      // Its own watch: two scenes written at once (the draft, and one written again) each keep theirs.
      const beat = () => {
        clearTimeout(timer)
        timer = setTimeout(() => {
          quiet = true
          ac.abort()
        }, stallLimit(id))
      }
      pulses.add(beat)
      beat()
      landed.delete(id)
      const work = draftScene(id, b, v, write, ac.signal, how)
      try {
        // A call that does not hear its signal still lets the scene go when it is stopped.
        const ok = await Promise.race([work, untilAborted(ac.signal)])
        if (ok || !quiet || signal.aborted) return ok
        // Stalled after its words landed (its notes, the chapter check): the scene is written.
        if (landed.has(id)) return true
      } finally {
        if (ac.signal.aborted && partOn.has(id)) {
          const kept = work.then(
            () => {},
            () => {},
          )
          stopping.set(id, kept)
          void kept.then(() => stopping.get(id) === kept && stopping.delete(id))
        }
        clearTimeout(timer)
        pulses.delete(beat)
        signal.removeEventListener('abort', stop)
        if (live.value?.scene === id) live.value = null
        // The words on their way in the book's page go with the scene: landed, or stopped.
        if (how.inBook && useShiroStore().writing?.scene === id) useShiroStore().setLive(null)
      }
    }
    stalled.value = true
    return false
  }
  const delay = (ms: number) => new Promise<void>((res) => setTimeout(res, ms))
  /** A scene's call that was stopped, until it has landed what it had written whole. */
  const stopping = new Map<string, Promise<void>>()
  /** Scenes whose call going on has passages written whole, not landed yet. */
  const partOn = new Set<string>()
  /** Scenes whose draft is in the book, in the run going on. */
  const landed = new Set<string>()
  /** Scenes in the book whose notes and checks ran to their end, in the run going on. */
  const settled = new Set<string>()
  /** A scene's draft is in the book to its last beat, and the scene still holds text. */
  const wholeInBook = (id: string) => {
    const d = drafts.value[id]
    const v = workspace.vault
    return !!d?.inBook && d.nextBeat === undefined && !!v?.node(id) && !unwritten(v.bodyOf(id))
  }
  /** False once the signal is aborted: what a stopped scene's work comes to. */
  const untilAborted = (signal: AbortSignal) =>
    new Promise<false>((res) => {
      if (signal.aborted) res(false)
      else signal.addEventListener('abort', () => res(false), { once: true })
    })

  /**
   * Pause was pressed while a passage was on its way (`pauseBook`): the passage is written to its
   * end, what is written lands, and the draft stops there. Before, Pause dropped the scene in
   * flight, its words left the page, and Resume wrote it again from its first word, paid twice.
   */
  const pausing = ref(false)
  /**
   * Scenes whose words are arriving and can stop at the end of a passage and go on from there. By
   * scene: a scene written again beside the draft cleared the one flag they shared, and turned the
   * writer's Pause into a hard stop.
   */
  const canWait = new Set<string>()
  /** The whole draft waits for Shiro Cloud's credits: stopped as a pause is, and said so. */
  const short = ref(false)
  /** The scene whose first words are awaited: Shiro's caret stands under its title meanwhile. */
  let ahead: string | null = null

  async function draftScene(
    id: string,
    b: Book,
    v: NonNullable<typeof workspace.vault>,
    write: NonNullable<ReturnType<ReturnType<typeof useActionsStore>['find']>>,
    signal: AbortSignal,
    how: DraftHow,
  ): Promise<StepResult> {
    const actions = useActionsStore()
    const shiro = useShiroStore()
    const inBook = !!how.inBook
    /** Stopped, or the writer opened another book: nothing more is written from here. */
    const over = () => signal.aborted || workspace.vault !== v
    const again = fixing.value.includes(id)
    // Its words are in the book already and a pause came while Shiro noted it: only the notes and
    // the checks are left. Written again, it replaced the text, the writer's changes during the
    // pause included.
    if (inBook && !again && wholeInBook(id))
      return afterScene(b, id, stripPrompts(v.bodyOf(id)).trim(), signal, inBook, true)
    // Proposed to the team already in this run, and a pause or a stall came while Shiro noted it:
    // only the notes are left. It was drafted and proposed a second time, and the first proposal
    // stayed with the team.
    if (!again && ledger.value.proposed?.[id]) {
      const offered = proposedTexts[id]
      return offered ? afterScene(b, id, offered, signal, inBook, true) : true
    }
    // Written in Write as it comes (pick 2A), unless the book is shared: then a proposal, as before.
    const into = inBook && !(await shared())
    const before = v.bodyOf(id)
    const had = drafts.value[id]
    // Stopped in the middle (a pause, credits run out): it goes on from the first beat not written.
    const from =
      into && !again && had?.inBook && had.nextBeat !== undefined && !unwritten(before)
        ? had.nextBeat
        : undefined
    // A scene drafted into the book before (Write again with a fix): its draft is replaced whole.
    const redo = into && !!had?.inBook && !unwritten(before) && from === undefined
    if (over()) return false
    // Shiro's caret stands where the words will come, through the reading and the brief.
    if (into && !redo) {
      shiro.setLive(liveInBook(id, before, '', false))
      showWaiting()
    }
    // Its share of the target (its own, or its share of its act, made up to the book's length),
    // with what the scenes drafted before it came to over or under theirs, scaled by how the
    // model's length runs. Gone on after a stop, it is still to write: its own words so far are
    // not counted. Written again with a fix, it keeps its length: the words it holds now, else its
    // plan. Given the whole book's shortfall or surplus, it came back up to half again as long.
    const held = again
      ? countWords(had?.inBook ? stripPrompts(before) : (had?.text ?? proposedTexts[id] ?? ''))
      : 0
    const aims = inBook
      ? aimsFor(again ? v.scenes().map((s) => s.id) : [...toWrite(), id], !again)
      : useStructuresStore().progress?.aims
    const aim = held || aims?.[id]
    const engine = await prepare(
      b,
      id,
      signal,
      chapterAim(b, id, inBook ? (aims ?? {}) : aimsFor(v.scenes().map((s) => s.id))),
    ).catch(() => null)
    if (over()) return false
    // The draft just written for the scene before stands in for its text.
    const scenes = v.scenes()
    const at = scenes.findIndex((s) => s.id === id)
    const prev = at > 0 ? scenes[at - 1]!.id : null
    // A scene before that the writer hid from Shiro gives nothing, and its prompts are not text.
    const previous =
      prev && !hiddenFromShiro(v.node(prev))
        ? (drafts.value[prev]?.text ??
          (unwritten(v.bodyOf(prev)) ? (proposedTexts[prev] ?? '') : stripPrompts(v.bodyOf(prev))))
        : ''
    // The empty headings a template left: the draft writes under them, in their order. Gone on
    // after a pause, or written again, the scene holds words: the headings are the draft's own.
    const frame =
      templateFrame(v.bodyOf(id)) ?? (redo || from !== undefined ? had?.frame : undefined) ?? null
    const guide = [
      how.guide ?? opts.guide,
      frame
        ? underHeadings(
            frame.map((h) => h.text),
            langOf(),
          )
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')
    // What this scene holds of its own draft so far, when it goes on after a stop.
    const sofar = from === undefined ? '' : stripPrompts(before).trim()
    /**
     * The words as the scene will hold them: under a template's headings, each written as the
     * template does, once (`layUnder`). The same on the page as it streams (`open`) and as it lands.
     */
    const lay = (t: string, open: boolean) =>
      frame ? layUnder(frame, t, { after: sofar, open }) : t
    partOn.delete(id)
    /** The passages written whole so far in this call, and the first beat not written. */
    let whole = { text: '', next: from ?? 0 }
    let latest = ''
    /** The call was stopped at the end of a passage, for the pause. */
    let cut = false
    /** Why the call came back without words, as the action said it. */
    let why = ''
    const own = new AbortController()
    const off = () => own.abort()
    signal.addEventListener('abort', off, { once: true })
    // On this computer, each beat's first word waits as long as an engine call may.
    const local = writeRef()?.route === 'local'
    if (local) {
      reading.add(id)
      alive()
    }
    const r = await actions
      .run(write, {
        place: {
          scene: id,
          before: sofar,
          after: '',
          // With the engine, the scene before comes at length in its context instead.
          previous: engine ? '' : paragraphs(previous).slice(-3).join('\n\n'),
        },
        guide,
        length: 'scene',
        // The scene's aim (its target, or its share of its act): each beat gets its share of it.
        ...(aim ? { words: aim } : {}),
        ...(engine ? { draft: engine } : {}),
        ...(from !== undefined ? { fromBeat: from } : {}),
        variants: 1,
        model: opts.model,
        // Stopped by Shiro Cloud, the draft waits as a whole and goes on as one (below).
        ...(how.again ? { again: how.again } : {}),
        onText: (_, text) => {
          // A word that comes after the stop is not shown: it stayed behind as an edit of its own.
          if (own.signal.aborted) return
          reading.delete(id)
          latest = text
          if (into && !redo) canWait.add(id)
          const shown = lay(text, true)
          setLive(id, { phase: 'writing', text: shown })
          if (into) shiro.setLive(liveInBook(id, before, shown, redo))
        },
        onBeat: (beat) => {
          if (own.signal.aborted) return
          // The passages before this one are whole, as they will land.
          whole = { text: latest, next: beat }
          if (whole.text.trim()) partOn.add(id)
          if (pausing.value && into && !redo && whole.text.trim()) {
            cut = true
            own.abort()
            return
          }
          if (local) reading.add(id)
          setLive(id, { beat })
        },
        signal: own.signal,
        onError: (m) => (why = m),
      })
      .finally(() => {
        canWait.delete(id)
        reading.delete(id)
        signal.removeEventListener('abort', off)
      })
    if (workspace.vault !== v) return false
    // Stopped part way with passages written whole (Pause now, a stall): they land, and the scene
    // goes on from the next beat. Every passage of the scene went, and was paid for again. Not
    // once the setting up ended, its run dropped.
    if (signal.aborted) {
      const node = v.node(id)
      if (node && into && !redo && whole.text.trim() && book.job.value)
        await keepPart(b, node, lay(whole.text, true), whole.next, had?.model ?? '', sofar, frame)
      return false
    }
    // Shiro Cloud said no: the Write call left the way on with the credit card.
    const noCredits = !r && !cut && !!how.again && useAiStore().waiting?.resume === how.again
    const done = r && r.kind === 'write' && r.variants[0]?.trim() ? r : null
    const full = !!done
    // Stopped in the middle with passages written whole (a pause, credits, an error, a beat the
    // model refused): they land, and the scene goes on from the next beat later.
    const part = !full && into && !redo && !!whole.text.trim()
    if (!full && !part) {
      if (noCredits) wait(how)
      // Stopped for a pause, or waiting on credits: the job knows. Else what came back decides:
      // a cause every scene meets stops the draft, one of this scene's own (refused, too long, an
      // empty answer) is noted and the draft goes on with the next.
      return noCredits || cut ? false : stepFailed(why || 'empty')
    }
    // Stopped part way, the headings still to come are not added: the scene goes on under them.
    const text = lay(done ? done.variants[0]! : whole.text, !done)
    const model = done?.model ?? had?.model ?? ''
    // In a shared project a draft is a proposal the team reviews (AI spec section 3.6); alone,
    // it waits as ghost text for the writer.
    const node = v.node(id)
    if (node && into) {
      // Shown to its last word before it lands, then one entry of History for the whole draft.
      alive()
      await Promise.race([shiro.playLive(liveInBook(id, before, text, redo)), untilAborted(signal)])
      if (over()) return false
      if (!(await landInBook(b, node, text, model, redo, !done))) return { failed: 'notApplied' }
      landed.add(id)
      settled.delete(id)
      await saveDraft({
        scene: id,
        text: sofar ? `${sofar}\n\n${text}` : text,
        model,
        at: new Date().toISOString(),
        inBook: true,
        ...(part ? { nextBeat: whole.next } : {}),
        ...(entry ? { run: entry } : {}),
        ...(frame ? { frame } : {}),
      })
      if (part || pausing.value) {
        // The pause the writer asked for, or the credits: the notes are taken when it goes on.
        shiro.setLive(null)
        if (noCredits) wait(how)
        // Cut by an error: noted as the scene's, or the draft's, as any failure.
        else if (part && !cut) return stepFailed(why || 'empty')
        else how.hold?.()
        return false
      }
      // The caret goes on to the next scene at once, and the page with it: its reading and its
      // brief take a while, and the page stood still on the scene just written, then jumped.
      const ch = chapterOf(b, id)
      const j = book.job.value
      const next =
        j?.state === 'running' && j.scenes.includes(id) && !(ch.last && !ledger.value.taste)
          ? j.scenes.slice(j.scenes.indexOf(id) + 1).find((x) => v.node(x) && !wholeInBook(x))
          : undefined
      ahead = next ?? null
      shiro.setLive(next ? liveInBook(next, v.bodyOf(next), '', false) : null)
      showWaiting()
    } else if (!full) return false
    else if (node && (await shared())) {
      const proposal = await proposeOps(
        b,
        'Shiro',
        [draftOp(node, v.bodyOf(id), text)],
        `Shiro: ${node.title}`,
      )
      // Kept with the writer's own files: the scene is still empty, and was offered and drafted
      // again with every run, a proposal each time.
      proposedTexts = { ...proposedTexts, [id]: text }
      await updateLedger((l) => ({ ...l, proposed: { ...l.proposed, [id]: proposal } }))
      void useAgentsStore().refresh()
    } else
      await saveDraft({
        scene: id,
        text,
        model,
        at: new Date().toISOString(),
        ...(frame ? { frame } : {}),
      })
    // How the model's length runs: what it wrote of a whole scene against what the run asked.
    if (inBook && !again && aim && done)
      ran.set(id, { asked: aim, wrote: countWords(sofar ? `${sofar}\n\n${text}` : text) })
    if (!engine) return true
    // Gone on after a stop, the scene is noted whole: a note of its last passages alone read as
    // one of other words, and was asked again.
    return afterScene(b, id, sofar ? `${sofar}\n\n${text}` : text, signal, inBook, false)
  }

  /**
   * The passages of a scene written whole when its call was stopped, into the book, with the beat
   * to go on from: as a pause lands them, without the play to the last word (they were shown).
   */
  async function keepPart(
    b: Book,
    node: { id: string; title: string; meta: Record<string, unknown> },
    text: string,
    nextBeat: number,
    model: string,
    sofar: string,
    frame: FrameHeading[] | null,
  ) {
    if (!(await landInBook(b, node, text, model, false, true))) return
    await saveDraft({
      scene: node.id,
      text: sofar ? `${sofar}\n\n${text}` : text,
      model,
      at: new Date().toISOString(),
      inBook: true,
      nextBeat,
      ...(entry ? { run: entry } : {}),
      ...(frame ? { frame } : {}),
    })
  }

  /** The whole job waits for credits: paused, and it goes on by itself once there are some. */
  function wait(how: DraftHow) {
    if (how.inBook) short.value = true
    how.hold?.()
  }

  /**
   * After a scene's words: Shiro's notes on it for the ledger, its chapter's check once the chapter
   * is whole, the comments held for the chapter's end, and the taste check after the first chapter.
   * `resumed`: a pause cut this short the first time, and what was done then is not done again.
   */
  async function afterScene(
    b: Book,
    id: string,
    text: string,
    signal: AbortSignal,
    inBook: boolean,
    resumed: boolean,
  ): Promise<boolean> {
    setLive(id, { phase: 'checking', text })
    // Noted already from these very words before the pause: not asked again.
    if (!resumed || !notedFrom(ledger.value, id, text)) await noteDraft(b, id, text, signal)
    // A chapter drafted to its end is checked as a whole. What the check finds only fills cards,
    // so it runs beside the next chapter; it is waited for before the taste check, which reads
    // the chapter with its cards, and before the run ends.
    const ch = chapterOf(b, id)
    const run = [book.job.value, job.value].find(
      (x) => x?.state === 'running' && x.scenes.includes(id),
    )
    const more = !!run && run.scenes.indexOf(id) < run.scenes.length - 1
    const tasteNext = run === book.job.value && !ledger.value.taste
    if (ch.last && more && !tasteNext && !fixing.value.includes(id))
      checkBehind(useShiroStore().book() ?? b, ch.ids)
    else if (ch.last || fixing.value.includes(id)) {
      alive()
      setLive(id, { phase: 'chapter' })
      await checkChapter(useShiroStore().book() ?? b, ch.ids, signal)
    }
    // The comments the writer made while the chapter was written (pick 4B): Shiro takes them up
    // now, before the next chapter starts from the text as they leave it.
    if (ch.last && inBook && ledger.value.held?.length) {
      setLive(id, { phase: 'comments' })
      await takeUpComments(signal)
    }
    if (signal.aborted) return false
    if (inBook) settled.add(id)
    // The chapter is whole: background reading reads it now.
    if (ch.last && inBook) {
      chapterRead = ch.ids
      readingDue.value++
    }
    // The first chapter the whole draft writes: it waits for the writer's taste check.
    const j = book.job.value
    if (ch.last && !ledger.value.taste && j?.state === 'running' && j.scenes.includes(id)) {
      const rest = j.scenes.slice(j.scenes.indexOf(id) + 1).filter((x) => !drafts.value[x])
      if (rest.length) {
        await saveLedger({ ...ledger.value, taste: 'asked' })
        skipOnce.add(id)
        book.pause()
      }
    }
    return true
  }
  /** A scene the job counts as done when it goes on: drafted before it paused. */
  const skipOnce = new Set<string>()
  /**
   * A scene's chapter, and whether the scene is the last of it: the last the run going on has to
   * write there, when it runs in one. The chapter's own last scene may be written already, hidden
   * or without a plan, and the run never reached it: no chapter check, the held comments and the
   * taste check put off to a later chapter.
   */
  function chapterOf(b: Book, id: string): { ids: string[]; last: boolean } {
    const ch = chapterScenes(b, id)
    const j = [book.job.value, job.value].find(
      (x) => x?.state === 'running' && x.scenes.includes(id),
    )
    if (!j) return ch
    const after = j.scenes.slice(j.scenes.indexOf(id) + 1)
    return { ids: ch.ids, last: !after.some((x) => ch.ids.includes(x)) }
  }

  /**
   * The chapter check: continuity over the chapter's drafts, against the book and the World. What
   * it finds waits on each scene's card, with Write again to fix it.
   */
  async function checkChapter(b: Book, ids: string[], signal: AbortSignal) {
    const m = await useAiStore().handle('continuity')
    if (!m || signal.aborted) return
    const texts = draftTexts()
    const focus = ids.filter(
      (x) => texts[x]?.trim() && (drafts.value[x]?.inBook || unwritten(b.vault.bodyOf(x))),
    )
    if (!focus.length) return
    const found = await engineCall(() =>
      checkContinuity(m, withDrafts(b, texts), signal, focus),
    ).catch(() => null)
    if (!found || signal.aborted) return
    // Folded into the ledger as it stands now: the scenes noted while the check ran stay.
    const checks = { ...(ledger.value.checks ?? {}) }
    for (const x of focus) {
      const kept = (checks[x] ?? []).filter(isPlan)
      if (kept.length) checks[x] = kept
      else delete checks[x]
    }
    for (const f of found) {
      const p = f.passages.find((x) => focus.includes(x.scene))
      if (!p?.quote) continue
      const message = f.kind === 'text' ? f.message : `${'who' in f ? `${f.who}: ` : ''}${p.quote}`
      ;(checks[p.scene] ??= []).push({ id: f.id, message, quote: p.quote })
    }
    await saveLedger({ ...ledger.value, checks })
  }

  /**
   * Chapter checks running beside the next chapter, by the chapter's scenes: each with its own
   * stop. Pause stops them, and the run asks again, when it goes on, those a pause stopped.
   */
  const behind = new Map<
    string,
    { b: Book; ids: string[]; ac: AbortController; run: Promise<void> }
  >()
  function checkBehind(b: Book, ids: string[]) {
    const key = ids.join(' ')
    behind.get(key)?.ac.abort()
    const ac = new AbortController()
    const run = checkChapter(b, ids, ac.signal)
      .catch(() => {})
      .then(() => {
        // Done, or failed on its own: only one a pause stopped is asked again.
        if (!ac.signal.aborted && behind.get(key)?.ac === ac) behind.delete(key)
      })
    behind.set(key, { b, ids, ac, run })
  }
  /** The checks a pause stopped, asked again: the run goes on. */
  function checkAgainBehind() {
    for (const c of [...behind.values()]) if (c.ac.signal.aborted) checkBehind(c.b, c.ids)
  }
  /** Pause stops the checks running beside the draft; Stop, or another book, forgets them. */
  function stopBehind(forget: boolean) {
    behind.forEach((c) => c.ac.abort())
    if (forget) behind.clear()
  }
  /**
   * A run's step: checks a pause stopped are asked again first, and after the run's last scene
   * the run ends only once the checks beside it are in.
   */
  async function step(
    j: { value: { scenes: string[] } | null },
    id: string,
    signal: AbortSignal,
    how: DraftHow,
  ): Promise<StepResult> {
    // A pause pending when the scene before ended without words (it failed on its own): it takes
    // effect here, before this scene's reading, brief and first passage are written and paid for.
    if (how.inBook && pausing.value && how.hold) {
      how.hold()
      return false
    }
    checkAgainBehind()
    const r = await draftOne(id, signal, how)
    const all = j.value?.scenes ?? []
    if (all.indexOf(id) === all.length - 1 && behind.size)
      await Promise.race([
        Promise.all([...behind.values()].map((c) => c.run)),
        untilAborted(signal),
      ])
    return r
  }

  /** Scenes being written again to fix what a check found. */
  const fixing = ref<string[]>([])
  /**
   * Write again with a check fixed: the scene is drafted anew with what the check said as its
   * direction, then its chapter is checked again.
   */
  async function fix(id: string, check: DraftCheck | string) {
    if (fixing.value.includes(id)) return
    fixing.value = [...fixing.value, id]
    const { [id]: _was, ...rest } = fixFailed.value
    void _was
    fixFailed.value = rest
    const c = typeof check === 'string' ? { id: '', message: check, quote: '' } : check
    const guide = c.id.startsWith('plant-')
      ? `Plant this, lightly but on the page, keeping everything else: ${c.message}`
      : c.id.startsWith('pay-')
        ? `Pay this off clearly, on the page, keeping everything else: ${c.message}`
        : `Fix this, keeping everything else: ${c.message}`
    // Its own direction and its own stop: two scenes written again at once no longer swap theirs
    // (the run's guide was replaced while each ran), and another book opened ends them.
    const ac = new AbortController()
    fixes.add(ac)
    const fs = workspace.vault?.fs
    try {
      // The ledger forgets the old draft of this scene before the new one is written: its facts
      // too, or the fact the check found wrong stayed beside the fix as one never to contradict.
      await saveLedger(forgetScene(ledger.value, id))
      if (ac.signal.aborted || workspace.vault?.fs !== fs) return
      const r = await draftOne(id, ac.signal, {
        inBook: !!drafts.value[id]?.inBook,
        guide,
        again: () => void fix(id, check),
      })
      // Failed: said on its finding. It only gave the button back, with no word. A credit stop
      // says itself, and runs it again once there are credits.
      if (r !== true && !ac.signal.aborted && workspace.vault?.fs === fs && !useAiStore().waiting)
        fixFailed.value = {
          ...fixFailed.value,
          [id]: typeof r === 'object' ? ('failed' in r ? r.failed : r.stop) : 'failed',
        }
    } finally {
      fixes.delete(ac)
      fixing.value = fixing.value.filter((x) => x !== id)
    }
  }
  /** Why writing a scene again failed, by scene, until it is asked again. */
  const fixFailed = ref<Record<string, string>>({})
  /** Scenes written again now, each with its stop. */
  const fixes = new Set<AbortController>()

  // ---------------------------------------------------------------- the taste check

  /** The writer's taste check is being turned into rules. */
  const tasting = ref(false)
  /**
   * The taste check after the first chapter (docs/start-with-ai, "The first draft"): what the
   * writer said becomes rules in the book's voice skill, the one place the book's voice lives, so
   * every later scene (and every later action) reads them. Then the draft goes on.
   */
  async function tasteDone(notes: string, title: string): Promise<string[]> {
    const v = workspace.vault
    if (tasting.value || !v) return []
    tasting.value = true
    // The answer belongs to the book it was given in: another book opened while the model turns it
    // into rules cancels the call, and nothing of it is written there. It wrote the rules into the
    // other book's voice, marked its taste check done and drafted it.
    const ac = new AbortController()
    taste = ac
    const gone = () => ac.signal.aborted || workspace.vault !== v
    // The rules it made, for Shiro's answer under the writer's comment.
    let rules: string[] = []
    try {
      const b = useShiroStore().book()
      if (notes.trim() && b) {
        const m = await useAiStore()
          .handle('draft-notes')
          .catch(() => null)
        if (gone()) return []
        // A page of what was drafted, for the rules to point at.
        const sample = b.vault
          .scenes()
          .map((s) => (drafts.value[s.id] ? (draftTexts()[s.id] ?? '') : ''))
          .filter(Boolean)
          .slice(0, 3)
          .join('\n\n')
        const r = await tasteRules(m, b, notes, sample, ac.signal).catch((e: unknown) => {
          if (gone()) return null
          throw e
        })
        if (!r || gone()) return []
        rules = r.rules
        if (rules.length) {
          const base = voicesFor(runSkills(), null, b.world)[0] ?? null
          await useSkillsStore().save(
            withTasteRules(base, rules, { lang: langOf(), title }),
            'project',
          )
          if (gone()) return []
        }
      }
      await saveLedger({ ...ledger.value, taste: 'done' })
      // The comments made on the first chapter at the stop count with the answer (pick 6C): what
      // they ask of the rest becomes rules, and Shiro answers each before the draft goes on.
      if (ledger.value.held?.length) await takeUpComments(ac.signal)
      if (gone()) return []
      // No paused draft behind the question (it stopped, or failed): the answer starts it again on
      // what is left.
      if (book.job.value?.state === 'paused') book.resume()
      else if (book.job.value?.state !== 'running' && toWrite().length)
        void writeBook(entry?.title ?? '')
      return rules
    } finally {
      if (taste === ac) {
        taste = null
        tasting.value = false
      }
    }
  }
  /** The taste answer being turned into rules, with its stop: another book opened cancels it. */
  let taste: AbortController | null = null
  /**
   * What the writer says at the taste check, in its card (words, and the chips picked), kept here
   * so either way on sends it: the card's own button and the sheet's Continue writing. The foot's
   * button went on without them.
   */
  const tasteSaid = ref('')
  const tastePicked = ref<string[]>([])
  const tasteNote = computed(() =>
    [...tastePicked.value, tasteSaid.value.trim()].filter(Boolean).join('. '),
  )

  // ---------------------------------------------------------------- time and cost

  /**
   * What the whole draft will take, before it starts: its words, about how long, and about what
   * it costs on the models it will run on (credits on Shiro's, dollars on the writer's key,
   * nothing on this computer).
   */
  function estimate(ids: string[] = toWrite()) {
    const b = useShiroStore().book()
    if (!b || !ids.length) return null
    const e = estimateDraft(b, ids, aimsFor(ids))
    const actions = useActionsStore()
    const write = actions.find('continue')
    const refs = [
      { ref: write ? actions.modelRef(write, 'scene') : null, part: e.write },
      { ref: useAiStore().refFor('draft-notes'), part: e.notes },
      // The chapter checks run on their own model, and are priced on it.
      { ref: useAiStore().refFor('continuity'), part: e.check },
    ]
    let seconds = 0
    const cost = { credits: 0, usd: 0 }
    for (const { ref, part } of refs) {
      const local = !ref || ref.route === 'local'
      // Words come out at about this many tokens a second; each call waits a little first.
      seconds += part.usage.outputTokens / (local ? 15 : 60) + part.calls * 4
      if (!ref) continue
      const p = priceOf({ route: ref.route, id: ref.modelId } as ModelHandle)
      if (p.unit === 'credits') cost.credits += p.of(part.usage)
      else if (p.unit === 'usd') cost.usd += p.of(part.usage)
    }
    return {
      scenes: e.scenes,
      words: e.words,
      minutes: Math.max(1, Math.round(seconds / 60)),
      ...cost,
    }
  }

  // One scene after another: each reads the draft of the one before.
  // Stopped by Shiro Cloud, the run waits as a whole and goes on once the writer has taken the way
  // on: the Write call's own resume wrote one stray scene outside the run and dropped it.
  const {
    job,
    start: run,
    pause,
    resume,
    stop,
    close,
    reset,
    busyScenes,
  } = useSceneJob(
    (id, signal) => step(job, id, signal, { again: () => resume(), hold: () => pause() }),
    { order: (ids) => bookOrder(ids) },
  )

  /** Starts the job with the scenes ticked; the Write bar's guide and model go with it. */
  async function start(over?: { guide: string; model: ModelRef | null }) {
    const c = choosing.value
    if (!c) return
    if (over) Object.assign(c, over)
    const scenes = c.scenes.filter((s) => s.ticked).map((s) => s.id)
    choosing.value = null
    if (!scenes.length) return
    opts = { guide: c.guide, model: c.model }
    notesAgain()
    await run(scenes)
  }

  /**
   * With AI's first draft (docs/start-with-ai, "The first draft"): every scene with a plan and no
   * text or draft, from the book's first, one after another. Each draft waits as ghost text in its
   * scene, kept or dropped in Write, as Next scenes' do.
   */
  const book = useSceneJob(
    (id, signal) =>
      step(book.job, id, signal, {
        inBook: true,
        again: () => void resumeBook(),
        hold: () => book.pause(),
      }),
    // On Resume, what is left goes in the book's order: scenes moved during a pause too.
    { order: (ids) => bookOrder(ids) },
  )
  /** Scenes in the book's order as it stands. */
  const bookOrder = (ids: string[]) =>
    inOrder(ids, workspace.vault?.scenes().map((s) => s.id) ?? [])
  /**
   * The scenes the first draft would write: those with a plan and no text, and one it stopped in
   * the middle of, in the book's order.
   */
  const toWrite = () => {
    const v = workspace.vault
    const ids = new Set(candidates(null).map((r) => r.id))
    for (const d of Object.values(drafts.value))
      if (d.inBook && d.nextBeat !== undefined && v?.node(d.scene)) ids.add(d.scene)
    return v ? v.scenes().flatMap((x) => (ids.has(x.id) ? [x.id] : [])) : [...ids]
  }
  async function writeBook(title = '') {
    opts = { guide: '', model: null }
    notesAgain()
    await settleProposed()
    // Written on after a stop, a pause, the taste check or a restart: the same entry in History.
    entry ??= { id: newChangeSet(title, '').id, title }
    short.value = false
    settled.clear()
    await book.start(toWrite())
  }

  // ---------------------------------------------------------------- written into the book

  /** The words on their way, as Write shows them behind Shiro's caret (ShiroWrites). */
  function liveInBook(id: string, before: string, text: string, redo: boolean) {
    if (redo) return { scene: id, kind: 'replace' as const, old: before.trim(), text }
    // The page is Shiro's while it drafts: the words come as the manuscript's own paragraphs, under
    // what the scene holds, with no wash and no mark once they land (`quiet`). A template's
    // headings and prompts give way to them whole, as they do when the words land (`draftOp`).
    return {
      scene: id,
      kind: 'insert' as const,
      full: true,
      quiet: true,
      text,
      ...(templateFrame(before) ? { unwritten: true } : {}),
    }
  }
  /**
   * A scene's draft into its scene, as one change of Shiro's: with the scenes before it, one entry
   * in History that takes the whole draft back; the scene moves on from To do to First draft.
   */
  async function landInBook(
    b: Book,
    node: { id: string; title: string; meta: Record<string, unknown> },
    text: string,
    model: string,
    redo: boolean,
    /** Stopped part way: the scene goes on later under the headings still to come. */
    open = false,
  ): Promise<boolean> {
    const v = b.vault
    const body = v.bodyOf(node.id)
    const cs = newChangeSet(entry?.title || node.title, model)
    if (entry) cs.id = entry.id
    cs.ops.push(
      redo
        ? {
            kind: 'text',
            scene: node.id,
            title: node.title,
            old: body.trim(),
            new: text.trim(),
            origin: 'generated',
          }
        : draftOp(node, body, text, { open }),
    )
    cs.opState.push('waiting')
    const [first, second] = statusesFor(v.project)
    const now = typeof node.meta.status === 'string' ? node.meta.status : ''
    if (second && (!now || now === first)) {
      cs.ops.push({
        kind: 'meta',
        scene: node.id,
        title: node.title,
        before: { status: now || null },
        after: { status: second },
      })
      cs.opState.push('waiting')
    }
    // Joined by its key, whatever came between (a comment answered, a fix, the taste check, a
    // long pause, a restart): the whole draft stays one entry in History.
    const run = entry
    if (run)
      await v.history.batch(
        { key: run.id, lasting: true, what: 'shiro', label: run.title, source: 'shiro' },
        () => applyAll(b, cs),
      )
    else await applyAll(b, cs)
    workspace.touch()
    return cs.opState[0] === 'applied'
  }
  /**
   * Before the draft goes on after a pause (pick 7A): what the writer changed in a scene Shiro
   * drafted is read again, so the ledger and the scenes after follow it.
   */
  async function rereadEdits() {
    const v = workspace.vault
    if (!v) return
    const changed = Object.values(drafts.value).filter(
      (d) =>
        d.inBook && v.node(d.scene) && stripPrompts(v.bodyOf(d.scene)).trim() !== d.text.trim(),
    )
    if (!changed.length) return
    for (const d of changed) await saveDraft({ ...d, text: stripPrompts(v.bodyOf(d.scene)).trim() })
    // Forgotten in the ledger as it stands once the drafts are kept, not in a copy from before.
    await updateLedger((l) => changed.reduce((x, d) => forgetScene(x, d.scene), l))
  }
  // ---------------------------------------------------------------- comments while it writes

  /** Shiro is going through the comments held for a chapter's end. */
  const takingUp = ref(false)
  /**
   * A comment asks for Shiro while the whole draft is written (pick 4B): it waits for the end of
   * the chapter Shiro is on. The engine is then free, the chapter whole, and no fix lands under
   * the scene being written. True when the comment was held.
   */
  async function hold(comment: string): Promise<boolean> {
    // At the taste check too (pick 6C): a comment on the first chapter counts with the answer,
    // taken up as the writer goes on.
    const tasteStop = ledger.value.taste === 'asked' && !!book.job.value
    if ((book.job.value?.state !== 'running' && !tasteStop) || takingUp.value) return false
    const held = ledger.value.held ?? []
    if (!held.includes(comment)) await saveLedger({ ...ledger.value, held: [...held, comment] })
    return true
  }
  const isHeld = (comment: string) => !!ledger.value.held?.includes(comment)
  /** The rule a comment became for the rest of the book, if it did (pick 5A). */
  const noteOf = (comment: string) =>
    ledger.value.notes?.find((x) => x.comment === comment)?.rule ?? null
  /** The writer takes a comment's rule back: the scenes still to write no longer keep it. */
  async function dropNote(comment: string) {
    const notes = (ledger.value.notes ?? []).filter((x) => x.comment !== comment)
    await saveLedger({ ...ledger.value, notes })
  }
  /**
   * The held comments, at the chapter's end: those that ask something of the rest of the book
   * become rules the later scenes keep (one call for all), then Shiro answers each in its thread,
   * and what its answers changed is read again before the next chapter.
   */
  async function takeUpComments(signal?: AbortSignal) {
    const ids = ledger.value.held ?? []
    if (!ids.length || takingUp.value) return
    takingUp.value = true
    try {
      const store = useCommentsStore()
      const list = ids
        .map((x) => store.list.find((c) => c.id === x))
        .filter((c): c is Comment => !!c && !c.resolved)
      // What the writer said last in each thread: the comment, or their latest reply.
      const said = (c: Comment) =>
        [...(c.replies ?? [])].reverse().find((r) => !r.shiro)?.text ?? c.text
      const b = useShiroStore().book()
      const m = await useAiStore()
        .handle('draft-notes')
        .catch(() => null)
      if (b && list.length) {
        const r = await engineCall(() =>
          steerRules(
            m,
            b,
            list.map((c) => ({ id: c.id, quote: c.quote, text: said(c) })),
            signal,
          ),
        )
        if (r.notes.length) {
          const kept = (ledger.value.notes ?? []).filter(
            (x) => !r.notes.some((n) => n.comment === x.comment),
          )
          await saveLedger({ ...ledger.value, notes: [...kept, ...r.notes] })
        }
      }
      for (const c of list) {
        if (signal?.aborted) break
        await engineCall(() => useShiroStore().runThread(c, said(c)))
        await saveLedger({
          ...ledger.value,
          held: (ledger.value.held ?? []).filter((x) => x !== c.id),
        })
      }
      if (!signal?.aborted) {
        const left = (ledger.value.held ?? []).filter((x) => !ids.includes(x))
        await saveLedger({ ...ledger.value, held: left })
        await rereadEdits()
      }
    } finally {
      takingUp.value = false
    }
  }
  // The draft ended (or stopped) with comments still held: Shiro takes them up then.
  watch(
    () => book.job.value?.state,
    (s) => {
      if ((s === 'done' || s === 'failed' || s === 'stopped') && ledger.value.held?.length)
        void takeUpComments()
    },
  )

  /**
   * Pause with the writer's hands: Write takes typing until Resume. A passage on its way is written
   * to its end first, and what is written stays in the book; pressed again, or with no words on
   * their way, the draft stops at once.
   */
  function pauseBook() {
    const j = book.job.value
    if (j?.state === 'running' && j.current && canWait.has(j.current) && !pausing.value)
      pausing.value = true
    else book.pause()
  }
  async function resumeBook() {
    if (book.job.value?.state !== 'paused') return
    short.value = false
    // The writer may have changed the model or its key meanwhile: the notes are asked for again.
    notesAgain()
    await rereadEdits()
    book.resume()
  }
  // The credit stop cleared: the draft waiting for credits goes on, whichever request held the
  // way on by then. A Rewrite stopped for credits after it took the one slot, ran alone once paid
  // for, and the draft stayed "waiting for credits" for good.
  const aiStore = useAiStore()
  watch(
    () => aiStore.waiting,
    (w, was) => {
      if (!w && was && short.value && book.job.value?.state === 'paused') void resumeBook()
    },
  )
  // The draft stands still: no pause is on its way any more, and Shiro's caret leaves the scene it
  // waited in.
  // Pause stops the chapter checks running beside the draft, to be asked again when it goes on;
  // Stop forgets them.
  for (const j of [book.job, job])
    watch(
      () => j.value?.state,
      (s) => {
        if (s === 'paused' || s === 'stopped') stopBehind(s === 'stopped')
      },
    )
  watch(
    () => book.job.value?.state,
    (s) => {
      if (s === 'running') return
      pausing.value = false
      if (s !== 'paused') short.value = false
      const shiro = useShiroStore()
      if (ahead && shiro.writing?.scene === ahead && !shiro.writing.text) shiro.setLive(null)
      ahead = null
    },
  )
  /**
   * Background reading (the analysers) waits while the whole draft is written or paused: a scene
   * read as it landed was one more call in front of the next scene's, on a local model that
   * answers one at a time. It reads a chapter once Shiro has finished it, and the rest once the
   * draft ends (analysis.ts). `readingDue` counts those moments; `chapterRead` is the chapter.
   */
  const holdsReading = computed(() => {
    const s = book.job.value?.state
    return s === 'running' || s === 'paused'
  })
  const readingDue = ref(0)
  let chapterRead: string[] = []
  const chapterToRead = () => chapterRead
  /**
   * The setting up ends (Open it in Write, or the writer leaves it): the draft stops, and so does
   * what still runs for it. The chapter checks beside it and the scenes written again with a fix
   * were left out, and wrote the ledger, or replaced a scene over what the writer typed in Write.
   */
  function endBook() {
    book.reset()
    stopBehind(true)
    fixes.forEach((f) => f.abort())
  }
  /** The setting up ends: drafts already in their scenes leave nothing waiting behind them. */
  async function settleInBook() {
    for (const d of Object.values(drafts.value)) if (d.inBook) await clearDraft(d.scene)
    entry = null
  }
  // A scene the writer or the chat adds while the whole draft is written joins it, after the rest.
  watch(
    () => workspace.version,
    () => {
      const s = book.job.value?.state
      if (s === 'running' || s === 'paused') book.add(toWrite())
      void forgetEmptied()
    },
  )
  /**
   * Scenes Shiro drafted into the book that are empty again (History took the draft back, or the
   * writer cleared them): what the ledger noted from them goes, as for a draft the writer drops,
   * or every later scene was written to agree with words no longer in the book.
   */
  async function forgetEmptied() {
    const v = workspace.vault
    if (!v) return
    const shiro = useShiroStore()
    for (const d of Object.values(drafts.value)) {
      if (!d.inBook || !v.node(d.scene) || !unwritten(v.bodyOf(d.scene))) continue
      // Its words are on their way in, or landing now.
      if (live.value?.scene === d.scene || shiro.writing?.scene === d.scene) continue
      await clearDraft(d.scene, { dropped: true })
    }
  }

  watch(
    () => workspace.currentId,
    () => {
      reset()
      book.reset()
      choosing.value = null
      // A scene written again for a check goes with its book: its draft and its notes were kept
      // in whichever book was open when they came.
      fixes.forEach((f) => f.abort())
      fixFailed.value = {}
      // The taste answer too: the book it was given in asks again when it opens.
      taste?.abort()
      taste = null
      tasting.value = false
      tasteSaid.value = ''
      tastePicked.value = []
      stopBehind(true)
      notesAgain()
      settled.clear()
      landed.clear()
    },
  )

  return {
    drafts,
    live,
    stalled,
    ledger,
    fix,
    fixing,
    fixFailed,
    tasting,
    tasteDone,
    tasteSaid,
    tastePicked,
    tasteNote,
    estimate,
    holdsReading,
    readingDue,
    chapterToRead,
    clearDraft,
    markDrafted,
    keepAll,
    choosing,
    choose,
    start,
    job,
    pause,
    resume,
    stop,
    close,
    busyScenes,
    book,
    toWrite,
    writeBook,
    pauseBook,
    pausing,
    short,
    resumeBook,
    settleInBook,
    endBook,
    hold,
    isHeld,
    notesOff,
    noteOf,
    dropNote,
    takingUp,
  }
})
