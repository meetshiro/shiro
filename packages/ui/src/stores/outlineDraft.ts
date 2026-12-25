import {
  asLink,
  type BinderNode,
  bookNames,
  fieldMeta,
  fieldsOf,
  isChapterTitle,
  newId,
  plannedScene,
  saveFields,
  type SceneFieldDef,
  statusesFor,
  type Vault,
} from '@shiro/core'
import { isLoose, type OutlineField, type OutlineHost, type OutlineIdea } from '@shiro/ai'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { saysNumber } from '../composables/useBoard'
import { useSettingUpStore } from './settingUp'
import { useWorkspaceStore } from './workspace'

/**
 * With AI's outline as it waits, in the book's own folder: the chapters as the writer left them,
 * what their cards seed, and the request it was asked with (`OutlineRequest`).
 */
export const OUTLINE_DRAFT_FILE = '.shiro/outline-draft.json'

/**
 * What an outline was asked with, as far as a file keeps it (the reply's wording is the
 * interface's): asked again after the app was closed, it is the same request, not one made from
 * the title alone.
 */
export interface OutlineRequest {
  message: string
  title?: string
  stage?: string
  outline: { premise: string; options: unknown; title: string; seeds?: OutlineSeeds }
}

interface SavedOutline {
  chapters: DraftChapter[]
  fields: OutlineField[]
  seeds: OutlineSeeds
  from: string | null
  request?: OutlineRequest
  /** Every chapter was kept, the next step not yet saved: Keep is not asked a second time. */
  kept?: boolean
  /** The writer took every chapter out, to build it by hand: no new outline is asked by itself. */
  emptied?: boolean
  /**
   * No outline came: the writer stopped it (`shiro:stopped`), or why it failed. Read before the
   * sheet asks by itself, so the book opened again shows it with Try again, never asks and pays.
   */
  failed?: string
  /** Fewer chapters came than were asked: how many were, and why the rest did not come. */
  short?: OutlineShort
  /** A keep put the outline's first chapter in the new book's empty one: it is not blank again. */
  starter?: boolean
}

/** A long outline that came short: its chapters wait, and "Write the rest" asks from the next. */
export interface OutlineShort {
  /** The chapters the whole outline was asked for. */
  asked: number
  /** Why the rest did not come: `shiro:stopped`, or the error's words; none when it just ended. */
  why?: string
}

export interface DraftScene {
  key: string
  title: string
  synopsis: string
  /** The book structure's beat it carries, by name. */
  beat?: string
  /** The template's beat card it is, by id. */
  card?: string
  /** The section template it is built on, by id. */
  template?: string
  /** Its point of view character, by name: the turn it is in, or one of the book's cast. */
  pov?: string
  /** Its label, by name. */
  label?: string
  /** Who else is in it, by name. */
  cast?: string[]
  /** Where it happens. */
  place?: string
  /** The plotline it advances most, by name. */
  plotline?: string
  /** The book's properties Shiro gave it, by key. */
  props?: Record<string, number | string | boolean>
}

/**
 * What a scene built on a card or a section template starts with, besides its title and synopsis:
 * its front matter and its body (`cardScene`, a section template's own); their prompts become
 * the plan's tips as the scene is made.
 */
export interface SceneSeed {
  meta: Record<string, unknown>
  body: string
  /** What the Board says of it on a waiting card: the template's name. */
  label?: string
}

/** Seeds for the cards and templates an outline names, by id; given when it is shown. */
export interface OutlineSeeds {
  cards?: Record<string, SceneSeed>
  templates?: Record<string, SceneSeed>
}
/**
 * A chapter waiting. The first may have no title: then it is no chapter at all, its scenes go in
 * the book outside any chapter, as a short story's do (`isLoose`); a name makes it a chapter.
 */
export interface DraftChapter {
  key: string
  title: string
  /** The part it goes in, by name: one the book has, or a new one kept with it. */
  part?: string
  scenes: DraftScene[]
}

/** What a keep made and renamed in the book, so Undo can take it back. */
export interface KeepJournal {
  made: string[]
  renamed: {
    id: string
    title: string
    synopsis?: string
    ai_filled?: string[]
    /** Front matter a seed set, as it was before (undefined: it had none, and goes). */
    meta?: Record<string, unknown>
    /** The body as it was, when a seed wrote one. */
    body?: string
  }[]
  /** What moved into a new part (its id there), and where it was. */
  moved?: { id: string; parent: string; index: number }[]
  /**
   * What went to the trash (`Vault.trash`): a new book's empty first chapter, which an outline with
   * no chapters has no use for. Undo brings it back to `index` in `parent`.
   */
  trashed?: { trashed: string; path: string; parent: string; index: number }[]
}
export interface KeepResult {
  chapters: number
  /** The scenes written, in order, and the chapters they went into. */
  scenes: string[]
  folders: string[]
  /** Keeping one scene: the chapter's other scenes, before and after it. */
  before: DraftScene[]
  after: DraftScene[]
  /**
   * Where the scenes before a kept one wait (a suggested scene's `after`): its chapter, at its top;
   * for scenes outside chapters, the scene before it, or the folder it is first in.
   */
  start?: string
  /**
   * Another book was opened while this one's outline was being kept: the keep stopped after the
   * chapter it was writing, and what was left of the outline waits in its own book's file.
   */
  left?: boolean
}

/**
 * A new book's empty first chapter, which keeping an outline fills with its first chapter; none
 * once a keep has filled it (`taken`): a first chapter kept with an untitled-synopsis scene still
 * looks blank, and keeping again renamed it away.
 */
function blankFirst(v: Vault, taken = false) {
  if (taken) return undefined
  const all = v.scenes()
  const blank = all.filter((s) => isBlank(v, s))
  return blank.length === 1 && all.length === 1 ? v.chapterOf(blank[0]!.id) : undefined
}
/**
 * A scene nothing was put in: no words, and no synopsis. A chapter of one scene just kept from an
 * outline has no words either, and the chapters kept after it took its place.
 */
const isBlank = (v: Vault, s: { id: string; words: number }) =>
  !s.words && !String(v.node(s.id)?.meta.synopsis ?? '').trim()

/**
 * What a new book holds before anything is written: its one empty scene, in its empty first
 * chapter (that chapter then) or outside chapters. An outline with no chapters takes its place.
 */
function blankStart(v: Vault, taken = false) {
  const all = v.scenes()
  if (taken || all.length !== 1 || !isBlank(v, all[0]!)) return undefined
  return blankFirst(v) ?? all[0]
}

/**
 * The outline Shiro proposes on the Board (docs/board, "Outline"): chapters and scenes shown as
 * dashed columns after the book's own, from the chat's outline tool, a start card or the "next
 * chapter" nudge. Nothing is written until the writer keeps a chapter or all of them; the chat
 * that proposed it changes it by sending it again. It lasts until it is kept, discarded or the
 * project closes.
 */
export const useOutlineDraftStore = defineStore('outlineDraft', () => {
  const workspace = useWorkspaceStore()
  const chapters = shallowRef<DraftChapter[]>([])
  /** The conversation that proposed it, where the writer goes on talking about it. */
  const from = ref<string | null>(null)
  /** What its cards and section templates write into a kept scene. */
  const seeds = shallowRef<OutlineSeeds>({})
  /**
   * Properties Shiro proposes for the book (at most two ratings), shown on the cards. They go in
   * with the outline when it is kept; the writer asks Shiro to drop one (`drop_rating`).
   */
  const fields = shallowRef<OutlineField[]>([])
  const keeping = ref(false)
  /** How far a keep is: scenes written of those it writes; null when none runs. */
  const keepProgress = ref<{ done: number; total: number } | null>(null)
  /**
   * Raised by every change to the outline (its chapters or Shiro's ratings), whoever makes it: a
   * change Shiro built on an older outline is refused, and a comment's Undo is offered only while
   * the outline is as that change left it.
   */
  const revision = ref(0)
  watch([chapters, fields], () => revision.value++, { flush: 'sync' })

  const scenes = computed(() => chapters.value.reduce((n, c) => n + c.scenes.length, 0))

  /**
   * The number each waiting chapter will have in the book, by key, as the book numbers its own
   * (`Vault.chapterNumbers`): on from the book's chapters, or from 1 in each part when the book
   * numbers by part. A new book's empty first chapter, which the first one takes, does not count.
   */
  const numbers = computed(() => {
    void workspace.version
    const out = new Map<string, number>()
    const v = workspace.vault
    if (!v) return out
    const first = blankFirst(v, starter.value)
    const had = [...v.chapterNumbers()].filter(([c]) => c !== first)
    // No chapter, no number.
    const numbered = chapters.value.filter((c) => !isLoose(c))
    if (v.project.chapterNumbers !== 'part') {
      let n = had.reduce((m, [, x]) => Math.max(m, x), 0)
      for (const c of numbered) out.set(c.key, ++n)
      return out
    }
    const parts = v.outline().parts
    const named = (name: string) =>
      parts.find((p) => p.node.title.trim().toLowerCase() === name.trim().toLowerCase())?.node
    /** The book's chapters in this part, or outside parts. */
    const count = (part?: { id: string }) =>
      had.filter(([c]) => {
        const p = parts.find((x) => x.chapters.includes(c))
        return part ? p?.node.id === part.id : !p
      }).length
    const inParts = chapters.value.some((c) => c.part)
    const last = v.manuscript.children.at(-1)
    const at = new Map<string, number>()
    for (const c of numbered) {
      // Where keep puts it: its part, else the book's last part (the next chapter), else outside.
      const part = c.part ? named(c.part) : !inParts && last && v.isPart(last) ? last : undefined
      const key = c.part ? `part:${c.part.trim().toLowerCase()}` : (part?.id ?? '')
      const n = (at.get(key) ?? (c.part && !part ? 0 : count(part))) + 1
      at.set(key, n)
      out.set(c.key, n)
    }
    return out
  })

  // ---------------------------------------------------------------- kept in the book

  /**
   * With AI's outline is kept in the book's folder while its stage lasts (docs/start-with-ai, "The
   * outline"): shaped for twenty minutes, it was gone with the app's window, and what was asked
   * again knew the title alone. The Board's own outlines stay in memory, as they were.
   */
  const request = shallowRef<OutlineRequest | null>(null)
  /** Every chapter went into the book and the stage has not moved on yet. */
  const allKept = ref(false)
  /** The book's file is being read: nothing is asked again meanwhile. */
  const loading = ref(false)
  /**
   * The writer removed the last chapter (With AI's sheet): the editor stays, with + Chapter and
   * Ask Shiro again, and no new outline is asked by itself, as it is for one that never came.
   * Kept in the file, so a reload tells the two apart. Any chapter back ends it.
   */
  const emptied = ref(false)
  /** No outline came, and why: kept in the file (`SavedOutline.failed`). */
  const failed = ref<string | null>(null)
  /** The outline came short of the chapters asked (`SavedOutline.short`). */
  const short = shallowRef<OutlineShort | null>(null)
  /** The new book's empty first chapter took the outline's first: never taken again. */
  const starter = ref(false)
  watch(
    chapters,
    (c) => {
      // An outline is here: nothing failed, and it is not the writer's empty one.
      if (c.length) {
        emptied.value = false
        failed.value = null
      }
    },
    { flush: 'sync' },
  )
  /**
   * The writer's last removal of a chapter or a card on With AI's sheet, for its one step of Undo:
   * the outline as it was, and the revision it left, so Undo is offered only until the next change.
   */
  const removed = shallowRef<{
    title: string
    chapter: string
    scene?: string
    index: number
    before: DraftChapter[]
    from: string | null
    after: number
  } | null>(null)
  const lastRemoved = computed(() =>
    removed.value && removed.value.after === revision.value ? removed.value : null,
  )
  /** Changes made by reading the file or leaving a book are not the writer's: not saved. */
  let silent = false
  let saving: ReturnType<typeof setTimeout> | null = null
  /** What the pending save writes, and where: the book it was made in. */
  let pending: { fs: Vault['fs']; data: SavedOutline } | null = null
  const persisted = () => useSettingUpStore().outlining

  function snapshot(): SavedOutline {
    return {
      chapters: chapters.value,
      fields: fields.value,
      seeds: seeds.value,
      from: from.value,
      ...(request.value ? { request: request.value } : {}),
      ...(allKept.value ? { kept: true } : {}),
      ...(emptied.value ? { emptied: true } : {}),
      ...(failed.value ? { failed: failed.value } : {}),
      ...(short.value ? { short: short.value } : {}),
      ...(starter.value ? { starter: true } : {}),
    }
  }
  async function write(fs: Vault['fs'], data: SavedOutline) {
    if (!(await fs.exists('.shiro'))) await fs.mkdir('.shiro')
    await fs.write(OUTLINE_DRAFT_FILE, `${JSON.stringify(data, null, 2)}\n`)
  }
  /** Writes what waits now, without the wait: after each chapter kept, and before a stage moves. */
  async function saveNow(force = false) {
    if (saving) clearTimeout(saving)
    saving = null
    pending = null
    const fs = workspace.vault?.fs
    if (!fs || (!force && !persisted())) return
    await write(fs, snapshot()).catch(() => {})
  }
  function changed() {
    if (silent) return
    const fs = workspace.vault?.fs
    if (!fs || !persisted()) return
    pending = { fs, data: snapshot() }
    if (saving) clearTimeout(saving)
    saving = setTimeout(() => {
      const p = pending
      saving = null
      pending = null
      if (p) void write(p.fs, p.data).catch(() => {})
    }, 300)
  }
  // As each change is made (the refs are replaced whole), so one made on leaving is told apart.
  watch(
    [chapters, fields, seeds, from, request, allKept, emptied, failed, short, starter],
    changed,
    {
      flush: 'sync',
    },
  )
  /** The pending save, written now: the page is hiding, and the timer may never fire. */
  function flush() {
    const p = pending
    if (saving) clearTimeout(saving)
    saving = null
    pending = null
    if (p) void write(p.fs, p.data).catch(() => {})
  }
  if (typeof window !== 'undefined') window.addEventListener('pagehide', flush)

  /** The request the outline is asked with, kept for asking it again. */
  async function keepRequest(r: OutlineRequest) {
    silent = true
    request.value = r
    silent = false
    // Before the stage is the outline's: the book is being made, and this is what it asks next.
    await saveNow(true)
  }
  /** Reads what waited in this book, when its outline stage is on and nothing waits in memory. */
  async function load() {
    const fs = workspace.vault?.fs
    if (!fs || !persisted()) return
    loading.value = true
    try {
      const raw = (await fs.exists(OUTLINE_DRAFT_FILE)) ? await fs.read(OUTLINE_DRAFT_FILE) : ''
      if (!raw || workspace.vault?.fs !== fs) return
      const d = JSON.parse(raw) as Partial<SavedOutline>
      silent = true
      if (d.request && !request.value) request.value = d.request
      if (!chapters.value.length) {
        allKept.value = !!d.kept
        starter.value = !!d.starter
        if (Array.isArray(d.chapters) && d.chapters.length) {
          chapters.value = d.chapters
          fields.value = Array.isArray(d.fields) ? d.fields : []
          seeds.value = d.seeds ?? d.request?.outline.seeds ?? {}
          from.value = d.from ?? null
          short.value = d.short?.asked ? d.short : null
        } else {
          emptied.value = !!d.emptied
          failed.value = typeof d.failed === 'string' ? d.failed : null
        }
      }
    } catch {
      // A file that cannot be read: the outline is asked again.
    } finally {
      silent = false
      if (workspace.vault?.fs === fs) loading.value = false
    }
  }
  /**
   * What an outline call left for a book closed meanwhile (the call is cancelled when another book
   * opens): its chapters, or that it was stopped, written into that book's own file, unless an
   * outline already waits there. Opened again, the book shows them, and asks nothing by itself.
   */
  async function keepIn(
    fs: Vault['fs'],
    left: { outline?: OutlineIdea; from?: string | null; failed?: string; short?: OutlineShort },
  ) {
    let d: Partial<SavedOutline> = {}
    try {
      const raw = (await fs.exists(OUTLINE_DRAFT_FILE)) ? await fs.read(OUTLINE_DRAFT_FILE) : ''
      d = raw ? (JSON.parse(raw) as Partial<SavedOutline>) : {}
    } catch {
      // A file that cannot be read: written new.
    }
    if (d.chapters?.length || d.kept) return
    const o = left.outline?.chapters.length ? left.outline : null
    const was = { ...d }
    delete was.emptied
    delete was.failed
    delete was.short
    await write(fs, {
      chapters: [],
      fields: [],
      seeds: {},
      from: null,
      ...was,
      ...(o
        ? { chapters: withKeys(o), fields: o.fields ?? [], from: left.from ?? null }
        : {
            ...(d.emptied ? { emptied: true } : {}),
            ...(left.failed ? { failed: left.failed } : {}),
          }),
      ...(o && left.short ? { short: left.short } : {}),
    }).catch(() => {})
  }
  /** The stage is over, or the writer left it: nothing waits in the book's folder any more. */
  async function forget(fs = workspace.vault?.fs) {
    if (saving) clearTimeout(saving)
    saving = null
    pending = null
    if (fs && (await fs.exists(OUTLINE_DRAFT_FILE).catch(() => false)))
      await fs.remove(OUTLINE_DRAFT_FILE).catch(() => {})
  }

  /** What belongs to the outline stage of one book, set back when the book or the stage goes. */
  function reset() {
    request.value = null
    allKept.value = false
    emptied.value = false
    failed.value = null
    short.value = null
    starter.value = false
  }
  watch(
    () => workspace.currentId,
    () => {
      // What was still to save goes to the book it was made in, never to the one now open.
      flush()
      silent = true
      clear()
      reset()
      silent = false
      loading.value = false
      void load()
    },
    { immediate: true },
  )
  // The outline stage ends (kept, or the setting up left): its file goes. It starts (the book just
  // made, or opened on it): what waited is read.
  watch(
    () => [workspace.vault?.fs, useSettingUpStore().outlining] as const,
    ([fs, on], [was, wasOn]) => {
      if (!fs || fs !== was) return
      if (wasOn && !on) {
        silent = true
        reset()
        silent = false
        void forget(fs)
      } else if (on && !wasOn) void load()
    },
  )

  /**
   * A waiting chapter's head as the book will have it: its name, and the book's name for its number
   * ("Chapter 3", "Essay 3") unless the name already says it; `number` is null then too. One named
   * as Shiro names chapters is its number's name, wherever it moves.
   */
  function headOf(c: DraftChapter): { title: string; label: string; number: number | null } {
    const v = workspace.vault
    const n = numbers.value.get(c.key)
    if (!v || !n) return { title: c.title, label: '', number: null }
    const auto = v.chapterTitle(n)
    if (isChapterTitle(v.project.language, c.title.trim(), bookNames(v.project, v.series).ownWord))
      return { title: auto, label: '', number: null }
    return saysNumber(c.title, auto)
      ? { title: c.title, label: '', number: null }
      : { title: c.title, label: auto, number: n }
  }

  /**
   * Keys for an outline's chapters and scenes. An outline sent again in place of one waiting (`was`)
   * keeps each chapter's and scene's key by its title first, then by its place: what points at
   * one (With AI's comments) follows it when chapters before it go or move, and stays on it when
   * it is renamed in place.
   */
  const withKeys = (o: OutlineIdea, was: DraftChapter[] = []): DraftChapter[] => {
    const name = (t: string) => t.trim().toLowerCase()
    const taken = new Set<string>()
    // Chapters: by title, then the one at the same place.
    const chapterOf: (DraftChapter | undefined)[] = o.chapters.map((c) => {
      const hit = name(c.title)
        ? was.find((w) => !taken.has(w.key) && name(w.title) === name(c.title))
        : undefined
      if (hit) taken.add(hit.key)
      return hit
    })
    o.chapters.forEach((_, ci) => {
      const at = was[ci]
      if (!chapterOf[ci] && at && !taken.has(at.key)) {
        taken.add(at.key)
        chapterOf[ci] = at
      }
    })
    // Scenes: by title anywhere (its own chapter first), then the one at its place there.
    const all = was.flatMap((w) => w.scenes.map((s) => ({ s, w })))
    const keys = o.chapters.map((c, ci) =>
      c.scenes.map((s) => {
        if (!name(s.title)) return undefined
        const same = all.filter((x) => !taken.has(x.s.key) && name(x.s.title) === name(s.title))
        const hit = same.find((x) => x.w === chapterOf[ci]) ?? same[0]
        if (hit) taken.add(hit.s.key)
        return hit?.s.key
      }),
    )
    return o.chapters.map((c, ci) => ({
      key: chapterOf[ci]?.key ?? newId(),
      title: c.title,
      ...(c.part ? { part: c.part } : {}),
      scenes: c.scenes.map((s, si) => {
        let key = keys[ci]![si]
        const at = chapterOf[ci]?.scenes[si]
        if (!key && at && !taken.has(at.key)) {
          taken.add(at.key)
          key = at.key
        }
        return { ...s, key: key ?? newId() }
      }),
    }))
  }

  /**
   * Shows this outline in place of the one waiting. `with` gives what its cards and section
   * templates write into a kept scene; an outline sent again keeps the seeds it had.
   */
  function show(o: OutlineIdea, conversation?: string | null, with_?: OutlineSeeds) {
    chapters.value = withKeys(o, chapters.value)
    fields.value = o.fields ?? []
    if (conversation !== undefined) from.value = conversation
    if (with_) seeds.value = with_
  }
  /** Adds chapters after the ones waiting: the next chapter, asked for from the Board. */
  function append(o: OutlineIdea) {
    chapters.value = [...chapters.value, ...withKeys(o)]
  }
  /** The outline waiting, as the chat reads it back; null when there is none. */
  function current(): OutlineIdea | null {
    if (!chapters.value.length) return null
    return {
      chapters: chapters.value.map((c) => ({
        title: c.title,
        ...(c.part ? { part: c.part } : {}),
        scenes: c.scenes.map(({ key: _k, ...s }) => s),
      })),
      ...(fields.value.length ? { fields: fields.value } : {}),
    }
  }
  /**
   * What the chat's outline tools show and read, for the conversation `conversation`, made for one
   * turn: it knows whether the outline moved on since the turn was given it.
   */
  function host(conversation: string): OutlineHost {
    let had = revision.value
    return {
      current,
      show: (o) => {
        // A change on the outline as the turn had it leaves the turn up to date; one made on an
        // outline that moved meanwhile (a small change, by title) does not.
        const fresh = had === revision.value
        show(o, conversation)
        if (fresh) had = revision.value
      },
      moved: () => had !== revision.value,
      seen: () => {
        had = revision.value
      },
    }
  }

  function dismiss(key: string) {
    chapters.value = chapters.value.filter((c) => c.key !== key)
    if (!chapters.value.length) from.value = null
  }
  function clear() {
    chapters.value = []
    from.value = null
    seeds.value = {}
    fields.value = []
    removed.value = null
  }

  /** A property Shiro proposes, as the book will have it: a rating shown on cards. */
  const asDef = (f: OutlineField): SceneFieldDef => ({
    key: f.key,
    name: f.name,
    type: f.type,
    ...(f.options ? { options: f.options } : {}),
    ...(f.help ? { help: f.help } : {}),
    card: true,
  })
  /** The properties Shiro proposes, as the book's, for the waiting cards and the keep. */
  const proposed = computed(() => fields.value.map(asDef))
  /** Keeps Shiro's properties: the book (`v`, the open one) has them from now on. */
  async function keepFields(v = workspace.vault) {
    const taking = fields.value
    if (!v || !taking.length) return
    const had = fieldsOf(v)
    const fresh = taking.filter((f) => !had.some((x) => x.key === f.key)).map(asDef)
    if (fresh.length) await saveFields(v, [...had, ...fresh])
    if (workspace.vault === v) fields.value = fields.value.filter((f) => !taking.includes(f))
    workspace.touch()
  }
  /**
   * Writes the chapters (all of them, or the one `key` names) into the book, each scene's
   * synopsis marked as Shiro's. A new book's empty first chapter and scene take the first ones,
   * so the outline does not land after an empty "Chapter 1". With `only`, just that scene of the
   * one chapter is written: the chapter is made around it, and its other scenes are returned
   * (before and after it) for the Board to keep waiting inside the chapter, now real.
   * `journal` gathers what was made, renamed and moved, for Undo.
   *
   * A chapter with a part goes in it: the book's part of that name, or a new one at the end of
   * the book. One without goes at the end of the book, in its last part when the book ends on one
   * and the outline waiting has no parts (the next chapter, asked for from the Board).
   */
  async function keep(
    key?: string,
    journal: KeepJournal = { made: [], renamed: [] },
    only?: string,
  ): Promise<KeepResult> {
    const none: KeepResult = { chapters: 0, scenes: [], folders: [], before: [], after: [] }
    const v = workspace.vault
    if (!v || keeping.value) return none
    const taking = (key ? chapters.value.filter((c) => c.key === key) : chapters.value).map(
      // A scene the writer added and left without a title or a synopsis is not kept.
      (c) => ({ ...c, scenes: c.scenes.filter((s) => s.title.trim() || s.synopsis.trim()) }),
    )
    if (!taking.length) return none
    keeping.value = true
    const out: KeepResult = { ...none, chapters: taking.length }
    // The keep belongs to the book it was pressed in (SH2): it writes through that book's vault
    // alone, and reads what it needs of the outline now. Another book opened meanwhile (the store
    // then holds that one's outline), the chapter being written is finished, nothing more is, and
    // what is left waits in this book's own file.
    const book = workspace.currentId
    const here = () => workspace.currentId === book && workspace.vault === v
    const file = snapshot()
    const saved = persisted()
    let remaining = chapters.value
    const nums = numbers.value
    const shaped = { seeds: seeds.value, defs: proposed.value }
    keepProgress.value = {
      done: 0,
      total: only ? 1 : taking.reduce((n, c) => n + c.scenes.length, 0),
    }
    try {
      const all = v.scenes()
      const blank = all.filter((s) => isBlank(v, s))
      const first = blankFirst(v, starter.value)
      // Shiro's properties still proposed go in with the outline: its scenes have their values.
      if (fields.value.length) {
        await keepFields(v)
        file.fields = []
      }
      // Chapters named as Shiro names them ("Chapter 3") take their number's name and follow it.
      const lang = v.project.language
      const own = bookNames(v.project, v.series).ownWord
      const autoName = (c: DraftChapter) => {
        const n = nums.get(c.key)
        return n && isChapterTitle(lang, c.title.trim(), own) ? v.chapterTitle(n) : null
      }
      const list: DraftChapter[] = taking.map((c) => {
        if (!only) return c
        const i = c.scenes.findIndex((s) => s.key === only)
        out.before = c.scenes.slice(0, Math.max(i, 0))
        out.after = c.scenes.slice(i + 1)
        return { ...c, scenes: c.scenes.filter((s) => s.key === only) }
      })
      const inParts = chapters.value.some((c) => c.part)
      /**
       * A chapter is in the book: it leaves the outline at once. A write that failed at chapter 7
       * of 20 left six in the book and all twenty waiting, and a second press added all twenty
       * after them. The file is written once, when the keep ends (`finally`). The outline counts as
       * kept only when something went in the book: an emptied "No chapter" column alone is not.
       */
      const done = (c: DraftChapter) => {
        if (only) return
        remaining = remaining.filter((x) => x.key !== c.key)
        if (!here()) return
        chapters.value = chapters.value.filter((x) => x.key !== c.key)
        if (!chapters.value.length && persisted() && (out.scenes.length || out.folders.length))
          allKept.value = true
      }
      /**
       * The parts as the sheet shows them, in its order: a run of chapters of one part's name is
       * that part (the book's of that name, or a new one, the first time); the same name again
       * after another part is a new part there, never the first one's, which would take its
       * chapters back before the part between.
       */
      const named = new Set<string>()
      let run: { name: string; node: BinderNode } | null = null
      const partFor = async (name: string, at?: number) => {
        const t = name.trim().toLowerCase()
        if (run?.name === t) return run.node
        const had = named.has(t)
          ? undefined
          : v.manuscript.children.find((c) => v.isPart(c) && c.title.trim().toLowerCase() === t)
        let node = had
        if (!node) {
          node = await v.createFolder(v.manuscript.id, name.trim(), at, { part: true })
          journal.made.push(node.id)
        }
        named.add(t)
        run = { name: t, node }
        return node
      }
      const parentFor = async (c: DraftChapter) => {
        if (c.part) return partFor(c.part)
        const last = v.manuscript.children.at(-1)
        return !inParts && last && v.isPart(last) ? last : v.manuscript
      }
      // A "No chapter" column the writer emptied of its scenes is nothing to keep, not a chapter
      // named Untitled: it leaves the outline, and the first chapter after it is the first.
      if (!only && isLoose(list[0]) && !list[0]!.scenes.length) {
        out.chapters--
        done(list.shift()!)
      }
      // No chapter at all (a short story's outline): its scenes go in the book outside any
      // chapter, after what it has, as the Board shows them; a new book's empty start makes way.
      if (isLoose(list[0]) && list[0]!.scenes.length) {
        const c = list.shift()!
        const start = blankStart(v)
        if (start) {
          const parent = v.parentOf(start.id)!
          const index = parent.children.indexOf(start)
          const path = start.path
          const trashed = await v.trash(start.id)
          ;(journal.trashed ??= []).push({ trashed, path, parent: parent.id, index })
        }
        const parent = await parentFor(c)
        for (const x of c.scenes) out.scenes.push(await addScene(parent.id, x, journal, v, shaped))
        const made = parent.children.findIndex((n) => n.id === out.scenes[0])
        const prev = parent.children[made - 1]
        // A chapter before it would take them at its own top: after the kept scene instead.
        out.start = !prev ? parent.id : prev.kind === 'scene' ? prev.id : out.scenes[0]
        done(c)
      } else if (first && list[0] && !isLoose(list[0])) {
        // A first chapter left with no scene takes the empty chapter too, its empty scene kept
        // for the writer to begin in: never a blank "Chapter 1" before it, every number one off.
        const c = list.shift()!
        const [s, ...rest] = c.scenes
        const scene = blank[0]!
        const meta = v.node(scene.id)?.meta ?? {}
        const was = { chapter: first.title, scene: scene.title }
        // Taken from here on, even with nothing in it that shows: never renamed away again.
        if (here()) starter.value = true
        file.starter = true
        // One named as Shiro names them leaves the empty chapter's own name ("Chapter 1").
        if (!autoName(c)) await v.rename(first.id, c.title)
        const seed = s ? seedOf(s, v, shaped) : { meta: {}, body: '' }
        if (s) {
          await v.rename(scene.id, s.title)
          if (seed.body.trim()) await v.saveScene(scene.id, seed.body)
          if (s.synopsis || Object.keys(seed.meta).length)
            await v.updateMeta(scene.id, {
              ...seed.meta,
              ...(s.synopsis ? { synopsis: s.synopsis, ai_filled: ['synopsis'] } : {}),
            })
        }
        // A new book in parts: its first part goes first, with the empty chapter in it.
        const parent = v.parentOf(first.id)
        if (c.part && parent === v.manuscript) {
          const index = parent.children.indexOf(first)
          const part = await partFor(c.part, 0)
          await v.move(first.id, part.id, 0)
          ;(journal.moved ??= []).push({ id: first.id, parent: parent.id, index })
        }
        // By their ids now: a chapter's id is its path, which the rename and the move change.
        journal.renamed.push(
          { id: first.id, title: was.chapter },
          {
            id: scene.id,
            title: was.scene,
            synopsis: typeof meta.synopsis === 'string' ? meta.synopsis : '',
            ai_filled: Array.isArray(meta.ai_filled) ? (meta.ai_filled as string[]) : [],
            // What the seed added, taken off again on Undo; the scene was empty before.
            meta: Object.fromEntries(Object.keys(seed.meta).map((k) => [k, meta[k]])),
            ...(seed.body.trim() ? { body: '' } : {}),
          },
        )
        out.folders.push(first.id)
        if (s) out.scenes.push(scene.id)
        if (s && keepProgress.value) keepProgress.value.done++
        for (const x of rest) out.scenes.push(await addScene(first.id, x, journal, v, shaped))
        done(c)
      }
      for (const c of list) {
        // Another book open: this one's chapters wait in its file, none half written.
        if (!here()) {
          out.left = true
          break
        }
        const parent = await parentFor(c)
        const auto = autoName(c)
        const folder = auto
          ? await v.createFolder(parent.id, auto, undefined, { auto: true })
          : await v.createFolder(parent.id, c.title)
        journal.made.push(folder.id)
        out.folders.push(folder.id)
        for (const x of c.scenes)
          out.scenes.push(await addScene(folder.id, x, undefined, v, shaped))
        done(c)
      }
      if (!here()) {
        out.left = true
        return out
      }
      workspace.touch()
      const kept = new Set(taking.map((c) => c.key))
      chapters.value = chapters.value.filter((c) => !kept.has(c.key))
      if (!chapters.value.length) from.value = null
      return out
    } finally {
      keeping.value = false
      keepProgress.value = null
      // What was written before a failure shows in the book's own views, and leaves the file.
      workspace.touch()
      if (!only && here()) await saveNow()
      else if (!only && saved)
        // Another book is open: what is left of this one's outline goes to its own file, never
        // into the store, which holds the other book's now.
        await write(v.fs, {
          ...file,
          chapters: remaining,
          ...(!remaining.length && (out.scenes.length || out.folders.length) ? { kept: true } : {}),
        }).catch(() => {})
    }
  }
  /**
   * What a scene's card and section template write into it, with what Shiro gave it (label, point
   * of view, cast, place, plotline, the book's properties) and the book's first status: a kept
   * scene is planned, not written (docs/start-with-ai, "The outline").
   */
  function seedOf(
    s: Omit<DraftScene, 'key' | 'title' | 'synopsis'>,
    v = workspace.vault,
    shaped = { seeds: seeds.value, defs: proposed.value },
  ): SceneSeed {
    const card = s.card ? shaped.seeds.cards?.[s.card] : undefined
    const tpl = s.template ? shaped.seeds.templates?.[s.template] : undefined
    const status = v ? statusesFor(v.project)[0] : undefined
    const defs = v && s.props ? [...fieldsOf(v), ...shaped.defs] : []
    const props = Object.fromEntries(
      defs.flatMap((f) => {
        const x = s.props?.[f.key]
        const m = x === undefined ? undefined : fieldMeta(f, x)
        return m === undefined ? [] : [[f.key, m]]
      }),
    )
    const own = { ...tpl?.meta, ...card?.meta }
    // Their prompts are the plan's tips, never text (docs/templates, “The scene's plan”).
    return plannedScene([card?.body, tpl?.body].filter((x) => x?.trim()).join(''), {
      ...(status ? { status } : {}),
      ...(s.label ? { label: s.label } : {}),
      ...(s.place ? { location: asLink(s.place) } : {}),
      // A card's lane is its plotline; Shiro's where the card has none.
      ...(s.plotline ? { plotlines: [s.plotline] } : {}),
      ...props,
      ...own,
      ...(s.cast?.length ? { cast: s.cast.map(asLink) } : {}),
      ...(s.beat ? { structure_beat: s.beat } : {}),
      // The turn Shiro gave it; a card's own point of view (in its seed) when it has none.
      ...(s.pov ? { pov: s.pov } : {}),
    })
  }
  /** A section template's name, as the outline was shown with it. */
  const labelOf = (template: string) => seeds.value.templates?.[template]?.label
  /** A scene kept, its synopsis written with it in one write. */
  async function addScene(
    parent: string,
    s: DraftScene,
    journal: KeepJournal | undefined,
    v: Vault,
    shaped: { seeds: OutlineSeeds; defs: SceneFieldDef[] },
  ): Promise<string> {
    const seed = seedOf(s, v, shaped)
    const made = await v.createScene(parent, s.title, undefined, seed.body, {
      ...seed.meta,
      ...(s.synopsis ? { synopsis: s.synopsis, ai_filled: ['synopsis'] } : {}),
    })
    journal?.made.push(made.id)
    if (keepProgress.value) keepProgress.value.done++
    return made.id
  }
  /** Drops one scene from a chapter waiting; a chapter left with none goes too. */
  function dismissScene(chapter: string, scene: string) {
    chapters.value = chapters.value
      .map((c) =>
        c.key === chapter ? { ...c, scenes: c.scenes.filter((s) => s.key !== scene) } : c,
      )
      .filter((c) => c.scenes.length)
    if (!chapters.value.length) from.value = null
  }
  // The writer's own changes, on With AI's outline (OutlineDraftEditor): the draft is theirs to
  // shape before it is kept, and the chat reads it back as it now stands.
  /** The chapter in this part, or in none. */
  const inPart = (c: DraftChapter, part?: string): DraftChapter => {
    const out = { ...c }
    if (part) out.part = part
    else delete out.part
    return out
  }
  const patchChapter = (key: string, f: (c: DraftChapter) => DraftChapter) =>
    (chapters.value = chapters.value.map((c) => (c.key === key ? f(c) : c)))
  // A name or a synopsis left as it was is no change: it would take away the Undo of Shiro's
  // change and of a removal, which last only while the outline is as they left it.
  function renameChapter(key: string, title: string) {
    if (chapters.value.find((c) => c.key === key)?.title === title) return
    patchChapter(key, (c) => ({ ...c, title }))
  }
  /** Names a part again: every chapter in it takes the new name. */
  function renamePart(from: string, to: string) {
    const name = to.trim()
    if (name === from) return
    chapters.value = chapters.value.map((c) => {
      if (c.part !== from) return c
      return inPart(c, name)
    })
  }
  function editScene(chapter: string, scene: string, patch: Partial<Omit<DraftScene, 'key'>>) {
    const s = chapters.value.find((c) => c.key === chapter)?.scenes.find((x) => x.key === scene)
    const keys = Object.keys(patch) as (keyof typeof patch)[]
    if (s && keys.every((k) => s[k] === patch[k])) return
    patchChapter(chapter, (c) => ({
      ...c,
      scenes: c.scenes.map((s) => (s.key === scene ? { ...s, ...patch } : s)),
    }))
  }
  /** Takes a scene out; its chapter stays, even empty, for the writer to fill or remove. */
  function removeScene(chapter: string, scene: string) {
    patchChapter(chapter, (c) => ({ ...c, scenes: c.scenes.filter((s) => s.key !== scene) }))
  }
  /** A new scene in a chapter, at `index` (the end by default). Its key. */
  function newScene(chapter: string, title = '', index?: number): string {
    const key = newId()
    patchChapter(chapter, (c) => {
      const scenes = [...c.scenes]
      scenes.splice(index ?? scenes.length, 0, { key, title, synopsis: '' })
      return { ...c, scenes }
    })
    return key
  }
  /** A new chapter at `index` (the end by default), in `part` when given. Its key. */
  function addChapter(title: string, index?: number, part?: string): string {
    const key = newId()
    const list = [...chapters.value]
    list.splice(index ?? list.length, 0, { key, title, ...(part ? { part } : {}), scenes: [] })
    chapters.value = list
    return key
  }
  /**
   * Moves a scene to `index` in chapter `to` (index counted without the scene itself). Dropped
   * where it was, nothing changes: the outline is not counted as changed.
   */
  function moveScene(scene: string, to: string, index: number) {
    const from = chapters.value.find((c) => c.scenes.some((s) => s.key === scene))
    const s = from?.scenes.find((x) => x.key === scene)
    if (!from || !s || !chapters.value.some((c) => c.key === to)) return
    if (from.key === to) {
      const was = from.scenes.indexOf(s)
      if (Math.max(0, Math.min(index, from.scenes.length - 1)) === was) return
    }
    chapters.value = chapters.value.map((c) => {
      let scenes = c.key === from.key ? c.scenes.filter((x) => x.key !== scene) : c.scenes
      if (c.key === to) {
        scenes = [...scenes]
        scenes.splice(Math.max(0, Math.min(index, scenes.length)), 0, s)
      }
      return scenes === c.scenes ? c : { ...c, scenes }
    })
  }
  /**
   * Moves a chapter to `index` (counted without it). In a book in parts it joins the part of the
   * chapter `near` names, the one it was dropped on, either side of the place (itself: it keeps
   * its own), so a chapter can open a later part; without `near`, the part of the chapter it now
   * follows (the next one's, at the start). Dropped where it was, nothing changes.
   */
  function moveChapter(key: string, index: number, near?: string) {
    const c = chapters.value.find((x) => x.key === key)
    // Scenes outside chapters come before the chapters, as in the book: they stay first.
    if (!c || isLoose(c)) return
    const list = chapters.value.filter((x) => x.key !== key)
    const at = Math.max(isLoose(list[0]) ? 1 : 0, Math.min(index, list.length))
    let moved = c
    if (list.some((x) => x.part)) {
      const by =
        near === key || (!near && chapters.value.indexOf(c) === at)
          ? c
          : list.find((x) => x.key === near)
      moved = inPart(c, (by ?? list[at - 1] ?? list[at])?.part)
    }
    if (chapters.value.indexOf(c) === at && moved.part === c.part) return
    list.splice(at, 0, moved)
    chapters.value = list
  }
  /**
   * Alt + Left or Right on a chapter, by the same rule as a drop: one place along, or, at the edge
   * of its part, into the part beside it without moving, as a drop on that side of the edge.
   */
  function stepChapter(key: string, by: -1 | 1) {
    const i = chapters.value.findIndex((x) => x.key === key)
    const c = chapters.value[i]
    const next = chapters.value[i + by]
    if (!c || !next || isLoose(c) || isLoose(next)) return
    const inParts = chapters.value.some((x) => x.part)
    if (inParts && next.part !== c.part) moveChapter(key, i, next.key)
    else moveChapter(key, i + by, next.key)
  }

  /** Removes a chapter, or one of its cards (`scene`), with a step of Undo. */
  function remove(chapter: string, scene?: string) {
    const ci = chapters.value.findIndex((c) => c.key === chapter)
    const c = chapters.value[ci]
    const si = scene ? (c?.scenes.findIndex((s) => s.key === scene) ?? -1) : ci
    if (!c || si < 0) return
    const before = chapters.value
    const was = from.value
    if (scene) removeScene(chapter, scene)
    else {
      dismiss(chapter)
      if (!chapters.value.length) emptied.value = true
    }
    removed.value = {
      title: scene ? c.scenes[si]!.title : c.title,
      chapter,
      ...(scene ? { scene } : {}),
      index: si,
      before,
      from: was,
      after: revision.value,
    }
  }
  /** Puts back what the last removal took, while nothing has changed since. */
  function undoRemove() {
    const r = lastRemoved.value
    if (!r) return
    removed.value = null
    chapters.value = r.before
    from.value = r.from
  }

  /**
   * Puts back what was waiting before a keep or a change of Shiro's, for Undo: with `ratings`, the
   * ratings Shiro proposed then too.
   */
  function restore(back: DraftChapter[], conversation: string | null, ratings?: OutlineField[]) {
    chapters.value = back
    if (ratings) fields.value = ratings
    from.value = conversation
  }

  return {
    chapters,
    from,
    keeping,
    keepProgress,
    revision,
    scenes,
    fields,
    seeds,
    proposed,
    numbers,
    headOf,
    show,
    append,
    current,
    host,
    dismiss,
    dismissScene,
    renameChapter,
    renamePart,
    editScene,
    removeScene,
    newScene,
    addChapter,
    moveScene,
    moveChapter,
    stepChapter,
    remove,
    undoRemove,
    removed: lastRemoved,
    emptied,
    failed,
    short,
    starter,
    keepIn,
    clear,
    keep,
    restore,
    request,
    keepRequest,
    kept: allKept,
    loading,
    saveNow,
    seedOf,
    labelOf,
  }
})
