import {
  declarationsOf,
  displayValue,
  entryIds,
  factsOf,
  findingId,
  isExempt,
  lookups,
  parseCalendar,
  readFieldDefs,
  parseFile,
  parseMarkKinds,
  parseView,
  readQuery,
  runQuery,
  sceneInfo,
  setCalendarEngine,
  type CheckDef,
  type Declarations,
  type Fact,
  type Finding,
  type MarkKind,
  type RelationLabel,
  type StoryData,
  type ViewDef,
} from '@shiro/core'
import {
  bringsStory,
  type CalendarEngineContribution,
  type PluginManifest,
  type StoryCheckContribution,
  type StoryCheckInput,
  type StoryFact,
  type StoryQueryResult,
  type StoryViewContribution,
} from '@shiro/sdk'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { usePluginsStore } from './plugins'
import { useStoryStore } from './story'
import { useWorkspaceStore } from './workspace'

/**
 * What plugins bring to story data (docs/analysis section 20): tracker and check files read like
 * the project's own, mark kinds and relation labels, view files and the views their scripts draw,
 * calendar entries to add to a World and the engines that read them, and the script checks and
 * templates whose findings join Shiro's in World › Checks.
 */
export const usePluginStoryStore = defineStore('pluginStory', () => {
  /** Read lazily too: the plugins store reads this one for its services. */
  const plugins = () => usePluginsStore()
  const workspace = useWorkspaceStore()
  /** Read lazily: the story store reads this one in turn. */
  const story = () => useStoryStore()

  const withStory = computed(() =>
    (plugins().active ?? []).filter((p) => bringsStory(p.manifest as PluginManifest)),
  )
  const declaredOf = <T extends { id: string }>(l?: (string | T)[]) =>
    (l ?? []).filter((x): x is T => typeof x !== 'string')
  const pathsOf = (l?: (string | object)[]) =>
    (l ?? []).filter((x): x is string => typeof x === 'string')

  /** Fact types and checks from plugins' tracker and check files, as the project's own read. */
  const declarations = computed<Declarations>(() => {
    const out: Declarations = { types: [], checks: [] }
    for (const p of withStory.value) {
      const c = p.manifest.contributes
      const files: Record<string, string> = {}
      for (const f of [...(c.trackers ?? []), ...pathsOf(c.storyChecks)])
        if (p.files[f] !== undefined) files[f] = p.files[f]!
      const d = declarationsOf(files)
      out.types.push(...d.types)
      // A check file's id is the plugin's own; a tracker's checks keep the tracker's id.
      out.checks.push(
        ...d.checks.map((x) => ({
          ...x,
          from: `${p.manifest.name} › ${x.from}`,
          prefix: x.prefix ?? p.manifest.id,
        })),
      )
    }
    return out
  })

  /** Tracker files, for World › Trackers. */
  const trackers = computed(() =>
    withStory.value.flatMap((p) =>
      (p.manifest.contributes.trackers ?? []).flatMap((f) => {
        const text = p.files[f]
        return text === undefined ? [] : [{ plugin: p.manifest, file: f, text }]
      }),
    ),
  )

  const marks = computed<MarkKind[]>(() =>
    parseMarkKinds(
      withStory.value.flatMap((p) =>
        (p.manifest.contributes.marks ?? []).map((m) => ({
          id: m.id,
          name: m.title,
          ...(m.titleFr ? { name_fr: m.titleFr } : {}),
          ...(m.color ? { color: m.color } : {}),
          ...(m.line ? { line: m.line } : {}),
          ...(m.exempts?.length ? { exempts: m.exempts } : {}),
        })),
      ),
    ),
  )

  const relationLabels = computed<RelationLabel[]>(() =>
    withStory.value.flatMap((p) =>
      (p.manifest.contributes.relations ?? []).map(
        (r) =>
          ({
            label: r.label,
            type: r.type,
            ...(r.inverse ? { inverse: r.inverse } : {}),
          }) as RelationLabel,
      ),
    ),
  )

  /** View files from plugins, and the views their scripts draw. */
  const viewFiles = computed<ViewDef[]>(() =>
    withStory.value.flatMap((p) =>
      pathsOf(p.manifest.contributes.views).flatMap((f) => {
        try {
          const v = parseView(JSON.parse(p.files[f] ?? ''), f)
          return v ? [v] : []
        } catch {
          return []
        }
      }),
    ),
  )
  const scriptViews = computed(() =>
    withStory.value.flatMap((p) =>
      declaredOf<StoryViewContribution>(p.manifest.contributes.views).map((v) => ({
        key: `plugin:${p.manifest.id}/${v.id}`,
        plugin: p.manifest,
        view: v,
      })),
    ),
  )

  /** Calendar entries plugins offer to add to the World, with the file's name as theirs. */
  const calendarFiles = computed(() =>
    withStory.value.flatMap((p) =>
      pathsOf(p.manifest.contributes.calendars).flatMap((f) => {
        const text = p.files[f]
        if (text === undefined) return []
        try {
          const { data, body } = parseFile(text)
          const name =
            (typeof data.name === 'string' && data.name) ||
            f
              .split('/')
              .pop()!
              .replace(/\.md$/, '')
              .replace(/^\w/, (x) => x.toUpperCase())
          return [{ plugin: p.manifest, file: f, name, data: { ...data, type: 'calendar' }, body }]
        } catch {
          return []
        }
      }),
    ),
  )
  /** Scene fields plugins offer to add to the project (20.1). */
  const fieldTypes = computed(() =>
    withStory.value.flatMap((p) =>
      readFieldDefs(p.manifest.contributes.fieldTypes).map((field) => ({
        plugin: p.manifest,
        field,
      })),
    ),
  )
  const engines = computed(() =>
    withStory.value.flatMap((p) =>
      declaredOf<CalendarEngineContribution>(p.manifest.contributes.calendars).map((e) => ({
        plugin: p.manifest,
        engine: e,
      })),
    ),
  )

  // ---------------------------------------------------------------- calendar engines

  /**
   * Each engine reads story times through a cache, so reading stays synchronous: a time it has
   * not answered yet is asked for, and the story is read again when the answers arrive.
   */
  const engineVersion = ref(0)
  const caches = new Map<
    string,
    {
      parsed: Map<string, { minutes: number; timed?: boolean } | null>
      formatted: Map<number, string | null>
      ask: { texts: Set<string>; minutes: Set<number> }
      timer: ReturnType<typeof setTimeout> | null
    }
  >()
  // Watches start once every store is set up: the story and plugins stores read this one.
  const afterSetup = (f: () => void) => void Promise.resolve().then(f)
  afterSetup(() =>
    watch(
      engines,
      (list, old) => {
        for (const o of old ?? [])
          if (!list.some((x) => x.engine.id === o.engine.id)) {
            setCalendarEngine(o.engine.id, null)
            caches.delete(o.engine.id)
          }
        for (const { plugin, engine } of list) {
          if (caches.has(engine.id)) continue
          const cache = {
            parsed: new Map<string, { minutes: number; timed?: boolean } | null>(),
            formatted: new Map<number, string | null>(),
            ask: { texts: new Set<string>(), minutes: new Set<number>() },
            timer: null as ReturnType<typeof setTimeout> | null,
          }
          caches.set(engine.id, cache)
          const flush = async () => {
            cache.timer = null
            const texts = [...cache.ask.texts]
            const minutes = [...cache.ask.minutes]
            cache.ask = { texts: new Set(), minutes: new Set() }
            const host = await plugins()
              .hostOf(plugin.id)
              .catch(() => null)
            if (!host) return
            try {
              if (texts.length) {
                const r = await host.calendarParse(engine.id, texts)
                texts.forEach((t, i) => cache.parsed.set(t, r[i] ?? null))
              }
              if (minutes.length) {
                const r = await host.calendarFormat(engine.id, minutes)
                minutes.forEach((m, i) => cache.formatted.set(m, r[i] ?? null))
              }
              engineVersion.value++
              workspace.touch()
            } catch {
              texts.forEach((t) => cache.parsed.set(t, null))
            }
          }
          const later = () => (cache.timer ??= setTimeout(() => void flush(), 30))
          setCalendarEngine(engine.id, {
            parse(text) {
              const t = text.trim()
              if (cache.parsed.has(t)) return cache.parsed.get(t) ?? null
              cache.ask.texts.add(t)
              later()
              return null
            },
            format(minutes) {
              if (cache.formatted.has(minutes)) return cache.formatted.get(minutes) ?? null
              cache.ask.minutes.add(minutes)
              later()
              return null
            },
          })
        }
      },
      { immediate: true },
    ),
  )

  // ---------------------------------------------------------------- script checks

  /** Script checks, with the switch and severity World › Checks gives every check. */
  const scriptChecks = computed<CheckDef[]>(() =>
    withStory.value.flatMap((p) =>
      declaredOf<StoryCheckContribution>(p.manifest.contributes.storyChecks)
        .filter((c) => !c.template)
        .map((c) => ({
          id: `${p.manifest.id}/${c.id}`,
          title: c.title,
          ...(c.titleFr ? { titleFr: c.titleFr } : {}),
          severity: c.severity ?? 'warning',
          from: p.manifest.name,
          script: { plugin: p.manifest.id, id: c.id },
        })),
    ),
  )
  /** Templates a writer fills in with New check's form, by `<plugin id>/<template id>`. */
  const templates = computed(() =>
    withStory.value.flatMap((p) =>
      declaredOf<StoryCheckContribution>(p.manifest.contributes.storyChecks)
        .filter((c) => c.template)
        .map((c) => ({ id: `${p.manifest.id}/${c.id}`, plugin: p.manifest, template: c })),
    ),
  )

  /** Story data as a plugin sees it: hidden scenes and entries left out. */
  function given(d: StoryData) {
    const l = lookups(d)
    const scenes = l.scenes.filter((s) => s.meta.ai !== 'never')
    const sceneIds = new Set(scenes.map((s) => s.id))
    const hiddenEntries = new Set(
      (workspace.world?.list() ?? []).filter((e) => e.include === 'never').map((e) => e.id),
    )
    const entries = d.entries.filter((e) => !hiddenEntries.has(e.id))
    const facts = factsOf(d).filter(
      (f) => !hiddenEntries.has(f.subject) && (!f.scene || sceneIds.has(f.scene)),
    )
    return { scenes, sceneIds, entries, facts, hiddenEntries }
  }
  const factOut = (f: Fact): StoryFact => ({
    subject: f.subject,
    type: f.type,
    value: f.value,
    ...(f.from ? { from: f.from } : {}),
    ...(f.until ? { until: f.until } : {}),
    ...(f.scene ? { scene: f.scene } : {}),
    ...(f.quote ? { quote: f.quote } : {}),
    ...(f.stance ? { stance: f.stance } : {}),
    state: f.state === 'found' ? 'found' : 'kept',
    ...(f.derived ? { derived: true } : {}),
  })
  function context(
    d: StoryData,
    params: Record<string, unknown>,
    lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
    changed: StoryCheckInput['changed'] = { scenes: [], entries: [] },
  ) {
    const g = given(d)
    const order = lookups(d).order('reading')
    const ctx: StoryCheckInput = {
      scenes: g.scenes.map((s) => {
        const t = sceneInfo({ meta: s.meta }).storyTime
        return {
          id: s.id,
          title: s.title,
          book: s.book,
          chapter: s.chapter,
          index: order.rank(s.id) ?? 0,
          ...(t ? { storyTime: t } : {}),
          fields: JSON.parse(JSON.stringify(s.meta)) as Record<string, unknown>,
        }
      }),
      entries: g.entries.map((e) => ({ id: e.id, name: e.name, kind: e.kind, aliases: e.aliases })),
      facts: g.facts.map(factOut),
      changed,
      params: JSON.parse(JSON.stringify(params)) as Record<string, unknown>,
      language: lang,
    }
    return ctx
  }

  /** What script checks found when they last ran, by check id. */
  const found = shallowRef<Map<string, Finding[]>>(new Map())
  const running = ref(false)
  let timer: ReturnType<typeof setTimeout> | null = null
  let generation = 0
  /**
   * What changed since a check last ran (20.2 `ctx.changed`): scenes whose fields, words or
   * readings differ, and entries whose name or fields differ. On a check's first run, or after
   * one that failed, everything since it last ran well.
   */
  const seen = new Map<string, { scenes: Map<string, string>; entries: Map<string, string> }>()
  function signatures(d: StoryData) {
    const g = given(d)
    return {
      scenes: new Map(
        g.scenes.map((s) => [
          s.id,
          JSON.stringify([s.meta, s.words, d.readings(s.id).map((r) => [r.id, r.state, r.value])]),
        ]),
      ),
      entries: new Map(g.entries.map((e) => [e.id, JSON.stringify([e.name, e.aliases, e.data])])),
    }
  }
  function changedFor(id: string, now: ReturnType<typeof signatures>): StoryCheckInput['changed'] {
    const was = seen.get(id)
    const diff = (a: Map<string, string>, b?: Map<string, string>) =>
      [...a].filter(([k, v]) => !b || b.get(k) !== v).map(([k]) => k)
    return { scenes: diff(now.scenes, was?.scenes), entries: diff(now.entries, was?.entries) }
  }
  async function runScriptChecks() {
    const s = story()
    const d = s.data
    const checks = s.checks.filter((c) => c.script)
    const prefs = s.findingsFile.checks
    if (!d || !checks.length) {
      if (found.value.size) found.value = new Map()
      return
    }
    const mine = ++generation
    running.value = true
    const lang = s.lang
    const next = new Map<string, Finding[]>()
    const scene = lookups(d).scene
    const now = signatures(d)
    for (const c of checks) {
      if (prefs[c.id]?.on === false) continue
      const host = await plugins()
        .hostOf(c.script!.plugin)
        .catch(() => null)
      if (!host) continue
      try {
        const changed = changedFor(c.id, now)
        const list = await host.runStoryCheck(
          c.script!.id,
          context(d, c.params ?? {}, lang, changed),
          {
            template: !!c.script!.template,
          },
        )
        seen.set(c.id, now)
        next.set(
          c.id,
          list
            .map((f): Finding => ({
              id: findingId(c.id, f.key),
              check: c.id,
              severity: prefs[c.id]?.severity ?? f.severity ?? c.severity,
              message: f.message,
              passages: f.passages.map((p) => ({
                scene: p.scene,
                title: scene.get(p.scene)?.title ?? '',
                ...(p.quote ? { quote: p.quote } : {}),
              })),
              ...(f.subjects?.length ? { subjects: f.subjects } : {}),
              by: `plugin:${c.script!.plugin}`,
            }))
            .filter((f) => !isExempt(d, f.passages, null, c.id)),
        )
      } catch {
        // A check that fails or runs out of time finds nothing; the host pauses it after three.
      }
    }
    if (mine === generation) {
      found.value = next
      running.value = false
    }
  }
  afterSetup(() =>
    watch(
      () => [story().data, story().checks, plugins().ready] as const,
      () => {
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => void runScriptChecks(), 300)
      },
      { immediate: true },
    ),
  )
  const findings = computed(() => [...found.value.values()].flat())

  // ---------------------------------------------------------------- the API's reads (20.2)

  function query(q: unknown): StoryQueryResult {
    const d = story().data
    if (!d) return { items: [], count: 0 }
    const parsed = readQuery(q, entryIds(d))
    if (!parsed) throw new Error('This is not a query Shiro reads')
    const g = given(d)
    const r = runQuery(d, parsed)
    const items = r.items
      .filter((it) =>
        it.source === 'scenes'
          ? g.sceneIds.has(it.id)
          : it.source === 'facts'
            ? !g.hiddenEntries.has(it.fact.subject) &&
              (!it.fact.scene || g.sceneIds.has(it.fact.scene))
            : it.source === 'entries'
              ? !g.hiddenEntries.has(it.id)
              : true,
      )
      .slice(0, 2000)
      .map((it) => ({
        id: it.id,
        source: it.source,
        label:
          it.source === 'scenes'
            ? it.scene.title
            : it.source === 'facts'
              ? `${lookups(d).entry.get(it.fact.subject)?.name ?? it.fact.subject}: ${displayValue(d, it.fact.value)}`
              : 'title' in it
                ? String((it as { title: unknown }).title)
                : 'name' in it
                  ? String((it as { name: unknown }).name)
                  : it.id,
        ...(it.source === 'facts' ? { value: it.fact.value } : {}),
      }))
    return { items, count: items.length }
  }
  function facts(o: { type?: string; subject?: string; at?: string }): StoryFact[] {
    const d = story().data
    if (!d) return []
    const g = given(d)
    const rank = o.at ? lookups(d).order('reading') : null
    const now = o.at ? (rank!.rank(o.at) ?? null) : null
    return g.facts
      .filter((f) => (!o.type || f.type === o.type) && (!o.subject || f.subject === o.subject))
      .filter((f) => {
        if (now === null) return true
        const from = f.from ? rank!.rank(f.from) : null
        const until = f.until ? rank!.rank(f.until) : null
        return (
          (from === null || from === undefined || from <= now) &&
          (until === null || until === undefined || until >= now)
        )
      })
      .map(factOut)
  }
  function findingsList(o: { check?: string; scene?: string }) {
    const d = story().data
    const hidden = d
      ? new Set(
          lookups(d)
            .scenes.filter((s) => s.meta.ai === 'never')
            .map((s) => s.id),
        )
      : new Set()
    return story()
      .findings.filter(
        (f) =>
          (!o.check || f.check === o.check) &&
          (!o.scene || f.passages.some((p) => p.scene === o.scene)) &&
          !f.passages.some((p) => hidden.has(p.scene)),
      )
      .map((f) => ({
        id: f.id,
        check: f.check,
        severity: f.severity,
        message: f.message,
        passages: f.passages,
        ...(f.subjects ? { subjects: f.subjects } : {}),
      }))
  }

  /** Calendar entries a plugin offers, added to the World as the writer's own. */
  async function addCalendar(c: (typeof calendarFiles.value)[number]) {
    const w = workspace.world
    if (!w) return null
    const existing = w.list().find((e) => e.kind === 'calendar' && e.name === c.name)
    if (existing) return existing
    const { type: _t, name: _n, ...data } = c.data as Record<string, unknown>
    void _t
    void _n
    const e = await w.create('calendar', c.name, data, {})
    if (c.body.trim()) await w.update(e.id, {}, c.body)
    workspace.touchWorld()
    return e
  }
  const calendarProblems = (c: (typeof calendarFiles.value)[number]) =>
    parseCalendar(c.data, c.name).problems

  return {
    declarations,
    trackers,
    marks,
    relationLabels,
    viewFiles,
    scriptViews,
    calendarFiles,
    fieldTypes,
    engines,
    engineVersion,
    scriptChecks,
    templates,
    findings,
    running,
    runScriptChecks,
    query,
    facts,
    findingsList,
    addCalendar,
    calendarProblems,
  }
})
