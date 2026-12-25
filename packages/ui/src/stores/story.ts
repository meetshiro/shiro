import { langOf } from '@shiro/core'
import {
  addStep,
  BUILTIN_CHECKS,
  BUILTIN_FACT_TYPES,
  buildStoryData,
  checkArea,
  checksOf,
  contextOf,
  isExempt,
  knownAtStart,
  lookups,
  sceneInfo,
  statementProposals,
  markKinds as allMarkKinds,
  parseMarkKinds,
  emptyFindings,
  factTypeOf,
  factTypes,
  fieldsOf,
  LEDGER_SCHEMA,
  needsSchema,
  readDeclarations,
  readFindings,
  readTravel,
  runChecks,
  type MapBoard,
  type TravelSpeeds,
  vaultReadings,
  writeFindings,
  type CheckDef,
  type CheckPrefs,
  type Declarations,
  type Fact,
  type FactStep,
  type FactType,
  type Finding,
  type FindingsFile,
  type MarkKind,
  type Reading,
  type StoryData,
  type StoryEntry,
  type Vault,
  readRelationVocab,
  saveRelationLabel,
  type RelationLabel,
  type RelationVocab,
} from '@shiro/core'
import { checkWorldRules, reviewChapter, settingsOf, type ModelHandle } from '@shiro/ai'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useAiWorkStore } from './aiWork'
import { useActionsStore } from './actions'
import { useShiroStore } from './shiro'
import { usePluginStoryStore } from './pluginStory'
import { useWorkspaceStore } from './workspace'

/**
 * Story data in the app (docs/analysis 6, 7, 13): the fact types the project and its series
 * declare, every book's scenes and readings for queries, checks and views, and the findings file
 * with what the writer dismissed and each check's switch and severity. Rule checks need no model,
 * so their findings are worked out again whenever the story changes.
 */
export const useStoryStore = defineStore('story', () => {
  const workspace = useWorkspaceStore()
  /** What plugins bring (docs/analysis 20), read lazily: that store reads this one. */
  const fromPlugins = () => usePluginStoryStore()

  const declared = shallowRef<Declarations>({ types: [], checks: [] })
  async function loadDeclarations() {
    const v = workspace.vault
    if (!v) return void (declared.value = { types: [], checks: [] })
    const own = await readDeclarations(v.fs).catch(() => ({ types: [], checks: [] }))
    const groups = await Promise.all(
      workspace.groups.map((g) => readDeclarations(g.fs).catch(() => ({ types: [], checks: [] }))),
    )
    const all = [own, ...groups] as Declarations[]
    declared.value = { types: all.flatMap((d) => d.types), checks: all.flatMap((d) => d.checks) }
  }

  /** Fact types: Shiro's own, then the World's declarations; two of one id clash (7.1). */
  const typeList = computed(() =>
    factTypes([...declared.value.types, ...fromPlugins().declarations.types]),
  )
  const types = computed<FactType[]>(() => [...typeList.value.types])
  const clashes = computed(() => typeList.value.clashes)

  /** Each book's live readings, read again when the ledger changes. */
  const ledgers = shallowRef<Map<Vault, Map<string, Reading[]>>>(new Map())
  const ledgerVersion = ref(0)
  async function loadReadings() {
    const out = new Map<Vault, Map<string, Reading[]>>()
    for (const v of workspace.storyVaults())
      out.set(v, await vaultReadings(v).catch(() => new Map<string, Reading[]>()))
    ledgers.value = out
    ledgerVersion.value++
  }

  const findingsFile = ref<FindingsFile>(emptyFindings())
  async function loadFindings() {
    const v = workspace.vault
    if (!v) return void (findingsFile.value = emptyFindings())
    const r = await readFindings(v.fs).catch(() => ({ file: emptyFindings(), moved: false }))
    findingsFile.value = r.file
    // continuity.json is read once into findings.json, its dismissals kept by id (13.1).
    if (r.moved) await writeFindings(v.fs, r.file).catch(() => {})
  }
  async function saveFindings(next: FindingsFile) {
    findingsFile.value = next
    const v = workspace.vault
    if (v) await writeFindings(v.fs, next)
  }

  let unbus: (() => void) | null = null
  watch(
    () => workspace.vault,
    (v) => {
      unbus?.()
      unbus = null
      void loadDeclarations()
      void loadFindings()
      void loadReadings()
      if (!v) return
      unbus = v.changes.on((c) => {
        if (c.files.some((f) => f.startsWith('.shiro/ledger'))) void loadReadings()
        if (c.files.some((f) => f.startsWith('.shiro/actions'))) void loadDeclarations()
        if (c.files.some((f) => f === '.shiro/findings.json' || f === '.shiro/continuity.json'))
          void loadFindings()
      })
    },
    { immediate: true },
  )
  watch(
    () => [workspace.groups, workspace.seriesVaults],
    () => {
      void loadDeclarations()
      void loadReadings()
    },
  )

  /** The World's relation vocabulary (17.1), read again whenever the World changes. */
  const ownVocab = shallowRef<RelationVocab>({ v: 1, labels: [] })
  watch(
    () => [workspace.world, workspace.worldVersion] as const,
    async ([w]) => {
      ownVocab.value = w ? await readRelationVocab(w) : { v: 1, labels: [] }
    },
    { immediate: true },
  )
  /** The World's labels, then plugins' for labels the World does not type (20.1). */
  const relationVocab = computed<RelationVocab>(() => {
    const own = ownVocab.value.labels
    const known = new Set(own.map((l) => l.label.toLowerCase()))
    const extra = fromPlugins().relationLabels.filter((l) => !known.has(l.label.toLowerCase()))
    return { v: 1, labels: [...own, ...extra] }
  })
  /** Gives a label its type and inverse in the World's vocabulary, asked once per new label. */
  async function saveLabel(l: RelationLabel) {
    const w = workspace.world
    if (!w) return
    ownVocab.value = await saveRelationLabel(w, l)
    workspace.touchWorld()
  }

  const entries = computed<StoryEntry[]>(() => {
    void workspace.worldVersion
    return (workspace.world?.list() ?? []).map((e) => ({
      id: e.id,
      name: e.name,
      kind: e.kind,
      aliases: e.aliases,
      data: e.data,
    }))
  })

  /** Mark kinds (14.1): Shiro's, then the series' and the project's own, from `marks`. */
  const markKinds = computed<MarkKind[]>(() => {
    void workspace.version
    const v = workspace.vault
    const project = (v?.project as { marks?: unknown } | undefined)?.marks
    return allMarkKinds(
      fromPlugins().marks,
      parseMarkKinds(v?.series?.marks),
      parseMarkKinds(project),
    )
  })

  /** The World's media boards that are maps (docs/analysis 19), for travel and Journeys. */
  const maps = computed<MapBoard[]>(() => {
    void workspace.worldVersion
    return (workspace.world?.boards ?? [])
      .filter((b) => b.map)
      .map((b) => ({ id: b.id, name: b.name, map: b.map ?? null }))
  })
  /** Travel speeds (19.2): the project's `travel`, else the series'. */
  const travel = computed<TravelSpeeds>(() => {
    void workspace.version
    const v = workspace.vault
    const own = readTravel(v?.project.travel)
    return Object.keys(own).length ? own : readTravel(v?.series?.travel)
  })

  /** The story as queries, checks and views read it: every book of the series on this device. */
  const data = computed<StoryData | null>(() => {
    void workspace.version
    void workspace.textChange
    void ledgerVersion.value
    const v = workspace.vault
    if (!v) return null
    const index = workspace.storyIndexNow()
    return buildStoryData({
      books: workspace.storyVaults().map((vault) => ({
        vault,
        readings: ledgers.value.get(vault),
      })),
      entries: entries.value,
      types: types.value,
      fieldKeys: fieldsOf(v).map((f) => f.key),
      marks: markKinds.value,
      calendar: workspace.calendar,
      relations: relationVocab.value,
      maps: maps.value,
      travel: travel.value,
      ...(index.chronology ? { chronology: index.chronology } : {}),
      ...(index.release ? { release: index.release } : {}),
    })
  })

  /** Every check: Shiro's, then the project's and the series' (13.2, 13.3). */
  const declaredChecks = computed(() =>
    data.value
      ? checksOf(
          {
            types: [],
            checks: [...declared.value.checks, ...fromPlugins().declarations.checks],
          },
          data.value,
        )
      : { checks: [], problems: [] },
  )
  const checks = computed<CheckDef[]>(() => [
    ...BUILTIN_CHECKS,
    ...declaredChecks.value.checks,
    ...fromPlugins().scriptChecks,
  ])

  const lang = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() =>
    langOf(workspace.vault?.project.language),
  )

  /** What every rule check finds now, and the last results of AI checks. */
  const findings = computed<Finding[]>(() => {
    const d = data.value
    if (!d) return []
    const book = workspace.vault?.project.id
    const rules = runChecks(d, checks.value, {
      lang: lang.value,
      prefs: findingsFile.value.checks,
      ...(book ? { book } : {}),
    })
    // An AI check's findings are kept off a marked passage or a framed scene as rule ones are (14).
    const ai = Object.values(findingsFile.value.results)
      .flatMap((r) => r.findings)
      .filter((f) => !isExempt(d, f.passages, checkArea({ id: f.check }), f.check))
    // Plugins' script checks run in their workers; their last findings join these (20.2).
    const scripts = fromPlugins().findings
    const seen = new Set<string>()
    return [...rules, ...ai, ...scripts].filter((f) => !seen.has(f.id) && !!seen.add(f.id))
  })

  const isDismissed = (id: string) => id in findingsFile.value.dismissed

  async function dismiss(id: string, by?: string) {
    const f = findingsFile.value
    await saveFindings({
      ...f,
      dismissed: {
        ...f.dismissed,
        [id]: { ...(by ? { by } : {}), when: new Date().toISOString() },
      },
    })
  }
  async function restore(id: string) {
    const f = findingsFile.value
    const dismissed = { ...f.dismissed }
    delete dismissed[id]
    await saveFindings({ ...f, dismissed })
  }
  async function setCheck(id: string, prefs: CheckPrefs) {
    const f = findingsFile.value
    const next = { ...(f.checks[id] ?? {}), ...prefs }
    await saveFindings({ ...f, checks: { ...f.checks, [id]: next } })
  }
  /** The findings an AI check found, kept until it runs again. */
  async function setResults(check: string, list: Finding[]) {
    const f = findingsFile.value
    await saveFindings({
      ...f,
      results: { ...f.results, [check]: { when: new Date().toISOString(), findings: list } },
    })
  }

  // ---------------------------------------------------------------- facts the writer keeps or records

  /** The book a scene is in, of those on this device. */
  const vaultOf = (scene: string) => workspace.storyVaults().find((v) => !!v.node(scene)) ?? null

  /** An entry reference as front matter holds it: `[[Name]]`, not `entry:<id>`. */
  function frontMatterValue(v: unknown): unknown {
    if (typeof v === 'string' && v.startsWith('entry:')) {
      const e = workspace.world?.get(v.slice(6))
      return e ? `[[${e.name}]]` : v
    }
    return Array.isArray(v) ? v.map(frontMatterValue) : v
  }

  /**
   * Writes a step into an entry's front matter (7.2): from a scene on, with the quote as its
   * source. The project's schema goes up the first time a field becomes a list of steps.
   */
  async function writeStep(entryId: string, key: string, step: FactStep) {
    const w = workspace.world
    const e = w?.get(entryId)
    const v = workspace.vault
    if (!w || !e || !v) return false
    const type = factTypeOf(types.value, key, e.kind)
    const next = addStep(
      e.data[key],
      { ...step, value: frontMatterValue(step.value) },
      { index: workspace.storyIndexNow() },
      type,
    )
    if (needsSchema(next)) await v.raiseSchema(LEDGER_SCHEMA)
    await w.update(entryId, { [key]: next })
    workspace.touchWorld()
    return true
  }

  /**
   * Keep (5.4): a fact with `keep: entry` goes into the entry's front matter as a step and leaves a
   * stub in the ledger; with `keep: scene` it stays in the ledger, kept.
   */
  async function keepFact(f: Fact) {
    if (!f.reading || !f.scene) return false
    const book = vaultOf(f.scene)
    if (!book) return false
    const e = workspace.world?.get(f.subject)
    const type = factTypeOf(types.value, f.type, e?.kind)
    if (type.keep === 'entry' && e) {
      const ok = await writeStep(e.id, f.type, {
        value: f.value,
        from: f.scene,
        ...(f.quote ? { source: f.quote } : {}),
      })
      if (!ok) return false
      await book.readings.keep(f.scene, [f.reading], { stub: true })
    } else await book.readings.keep(f.scene, [f.reading])
    await loadReadings()
    return true
  }
  async function rejectFact(f: Fact) {
    if (!f.reading || !f.scene) return false
    const book = vaultOf(f.scene)
    if (!book) return false
    await book.readings.reject(f.scene, [f.reading])
    await loadReadings()
    return true
  }

  /**
   * Record a fact (7.4): from a passage in Write. With `keep: entry` it is a step with the quote as
   * its source; with `keep: scene`, a kept reading by the writer.
   */
  async function recordFact(input: {
    entry: string
    key: string
    value: unknown
    scene: string
    quote?: string
    writer?: string
  }) {
    const e = workspace.world?.get(input.entry)
    if (!e) return false
    const type = factTypeOf(types.value, input.key, e.kind)
    if (type.keep === 'entry')
      return writeStep(e.id, input.key, {
        value: input.value,
        from: input.scene,
        ...(input.quote ? { source: input.quote } : {}),
      })
    const book = vaultOf(input.scene)
    if (!book) return false
    await book.readings.add(input.scene, [
      {
        by: `writer:${input.writer ?? 'me'}`,
        subject: `entry:${e.id}`,
        key: input.key,
        value: input.value,
        ...(input.quote ? { quote: input.quote } : {}),
        state: 'kept',
        when: new Date().toISOString(),
      } as Omit<Reading, 'id'>,
    ])
    await loadReadings()
    return true
  }

  // ---------------------------------------------------------------- Knowledge's review (8.3)

  const REVIEW = 'knowledge-review'
  /** The open book's chapters, each with its scenes, in reading order. */
  function chaptersOf(v: Vault) {
    // Every chapter (Vault.outline), those in parts too, with the scenes of its sub-folders.
    const out: { id: string; scenes: string[] }[] = []
    for (const c of v.outline().chapters) {
      const scenes = v.scenes(c).map((s) => s.id)
      if (scenes.length) out.push({ id: c.id, scenes })
    }
    return out
  }

  /**
   * Reads chapters with Knowledge's review: each with what its characters know at its start, kept
   * and found, in story order. Its findings replace that chapter's last ones; statements found in
   * two scenes are proposed as secrets. Nothing it finds is read by an analyzer.
   */
  /** A check over the book ran: counted for You › Progress, with what it raised. */
  function checked(m: ModelHandle, found: number) {
    const work = useAiWorkStore()
    work.did(m.id, 'checked')
    work.did(m.id, 'flagged', found)
  }

  async function reviewKnowledge(m: ModelHandle, chapters?: string[]) {
    const v = workspace.vault
    const b = useShiroStore().book()
    const d = data.value
    const r = useActionsStore().resolved.get(REVIEW)
    if (!v || !b || !d || !r) return { ok: false, found: 0 }
    const all = chaptersOf(v).filter((c) => !chapters || chapters.includes(c.id))
    const l = lookups(d)
    const found: Finding[] = []
    const read = new Set<string>()
    let ok = true
    for (const c of all) {
      const who = new Set<string>()
      for (const s of c.scenes) {
        const n = v.node(s)
        if (!n) continue
        const info = sceneInfo(n)
        for (const x of [info.pov, ...info.cast]) {
          const e = x ? l.byName(x) : null
          if (e) who.add(e.id)
        }
      }
      if (!who.size) continue
      const known = knownAtStart(d, c.scenes[0]!, [...who], lang.value)
      try {
        const res = await reviewChapter(
          m,
          b,
          c.id,
          {
            action: r.action,
            settings: settingsOf(r.action, undefined),
          },
          known,
        )
        found.push(...res.findings)
        for (const s of c.scenes) read.add(s)
      } catch {
        ok = false
      }
    }
    const before = findingsFile.value.results[REVIEW]?.findings ?? []
    const kept = before.filter(
      (f) => f.severity !== 'note' && !f.passages.some((p) => read.has(p.scene)),
    )
    const proposals = statementProposals(d, lang.value)
    await setResults(REVIEW, [...kept, ...found, ...proposals])
    if (ok) checked(m, found.length)
    return { ok, found: found.length }
  }

  // ---------------------------------------------------------------- World rules (13.6)

  const RULES = 'world-rules'
  /** Checks the book against each rule switched on; each rule's findings replace its last ones. */
  async function checkRules(m: ModelHandle) {
    const b = useShiroStore().book()
    const r = useActionsStore().resolved.get(RULES)
    if (!b || !r) return { ok: false, found: 0 }
    const before = findingsFile.value.results[RULES]?.findings ?? []
    const res = await checkWorldRules(
      m,
      b,
      { action: r.action, settings: settingsOf(r.action, undefined) },
      before,
    )
    await setResults(RULES, res.findings)
    if (res.ok) checked(m, res.findings.length)
    return { ok: res.ok, found: res.findings.length }
  }
  /** A rule switched off takes its findings with it. */
  async function forgetRule(entry: string) {
    const before = findingsFile.value.results[RULES]?.findings
    if (!before?.some((f) => f.subjects?.includes(entry))) return
    await setResults(
      RULES,
      before.filter((f) => !f.subjects?.includes(entry)),
    )
  }

  // ---------------------------------------------------------------- marks (14.1)

  /** Mark as…: a kept reading by the writer, anchored by its quote and context. */
  async function addMark(input: { scene: string; kind: string; quote: string; writer?: string }) {
    const book = vaultOf(input.scene)
    const quote = input.quote.trim()
    if (!book || !quote) return false
    const text = book.bodyOf(input.scene)
    await book.readings.add(input.scene, [
      {
        by: `writer:${input.writer ?? 'me'}`,
        subject: 'passage',
        key: input.kind,
        quote,
        context: contextOf(text, quote),
        state: 'kept',
        when: new Date().toISOString(),
      } as Omit<Reading, 'id'>,
    ])
    await loadReadings()
    return true
  }
  /** Takes a mark off: the writer's own goes; one Shiro proposed is rejected, so it stays gone. */
  async function removeMark(scene: string, id: string, by: string) {
    const book = vaultOf(scene)
    if (!book) return false
    if (by.startsWith('writer:')) await book.readings.remove(scene, [id])
    else await book.readings.reject(scene, [id])
    await loadReadings()
    return true
  }

  return {
    types,
    markKinds,
    relationVocab,
    maps,
    travel,
    saveLabel,
    reviewKnowledge,
    checkRules,
    forgetRule,
    chaptersOf,
    addMark,
    removeMark,
    writeStep,
    keepFact,
    rejectFact,
    recordFact,
    clashes,
    builtinTypes: BUILTIN_FACT_TYPES,
    data,
    checks,
    checkProblems: computed(() => declaredChecks.value.problems),
    findingsFile,
    findings,
    isDismissed,
    dismiss,
    restore,
    setCheck,
    setResults,
    lang,
    reload: () => Promise.all([loadDeclarations(), loadFindings(), loadReadings()]),
  }
})
