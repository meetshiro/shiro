import {
  BUILTIN_SKILL_FILES,
  BUILTIN_SKILLS,
  mergeSkills,
  projectSkills,
  readBookSound,
  removeProjectSkill,
  serializeSkill,
  skillZip,
  writeProjectSkill,
  type CheckedSkill,
  type Skill,
  structureSkills,
  writeBookSound,
} from '@shiro/ai'
import {
  BOOK_SETTINGS,
  CloudError,
  type GallerySubmitted,
  type LibrarySkill,
  type ListingStatus,
  type ReviewAction,
  type SkillListing,
  type SkillListingDetail,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, shallowRef, watch } from 'vue'
import { useBackend } from '../backend/types'
import {
  SkillLibrary,
  agentNew,
  librarySkill,
  seenKey,
  updatesFor,
  type SkillTarget,
  type SkillUpdate,
} from '../skills/library'
import { usePluginsStore } from './plugins'
import { useStructuresStore } from './structures'
import { useWorkspaceStore } from './workspace'

/** What the editor fills in; the rest of a skill (where, its source) comes from where it is saved. */
export type SkillDraft = Omit<Skill, 'where' | 'gallery'>

/**
 * Skills (AI System section 9): built-in, plugins' and the writer's library (synced, cached for
 * offline use; on this device alone while signed out). The writer's skills are always theirs, never
 * a project's. What Shiro keeps of one book in its `.shiro/skills` (its style, its characters'
 * voices, rules learned from the writer's notes) is read too and wins on a name, but is never
 * listed as the writer's. The gallery is read only when the writer opens it, and needs an account;
 * importing never does.
 */
export const useSkillsStore = defineStore('skills', () => {
  const backend = useBackend()
  const workspace = useWorkspaceStore()
  const cloud = backend.cloud ?? null

  const signedIn = computed(() => !!cloud?.state.account)
  const reachable = computed(() => {
    void cloud?.state.online
    void cloud?.state.offlineMode
    void cloud?.state.account
    return !!cloud?.reachable
  })
  const admin = computed(() => !!cloud?.state.account?.admin)

  const library = new SkillLibrary({
    api: () => cloud?.api ?? null,
    account: () => cloud?.state.account?.id ?? null,
    reachable: () => !!cloud?.reachable,
    storage: globalThis.localStorage ?? null,
  })
  const rows = shallowRef<LibrarySkill[]>([])
  const project = shallowRef<Skill[]>([])

  const mine = computed(() => rows.value.flatMap((r) => (r.installed ? [] : [r])))
  const account = computed(() => rows.value.flatMap((r) => librarySkill(r) ?? []))
  // Plugins bring skills too; the writer's own win on a name clash.
  // Structures are craft skills too (docs/structures): the project's copies win over Shiro's own.
  const all = computed(() => {
    const st = useStructuresStore()
    const own = structureSkills(
      st.available.filter((s) => s.where !== 'builtin' && s.where !== 'skill'),
    )
    return mergeSkills(
      [...project.value, ...own.filter((s) => s.where === 'project')],
      account.value,
      [...usePluginsStore().skills, ...own.filter((s) => s.where === 'plugin'), ...BUILTIN_SKILLS],
    )
  })

  async function loadLibrary() {
    rows.value = [...(await library.load())]
  }
  watch(
    () => cloud?.state.account?.id ?? null,
    () => void loadLibrary(),
    { immediate: true },
  )

  async function loadProject() {
    const v = workspace.vault
    project.value = v ? await projectSkills(v.fs).catch(() => []) : []
  }
  watch(
    () => [workspace.currentId, workspace.vault, workspace.skillsVersion] as const,
    () => void loadProject(),
    { immediate: true },
  )

  // ---------------------------------------------------------------- how the open book sounds

  /**
   * The styles of the writer's library the open book is written in (Publish › Book, How this
   * book sounds; an agent sets them with the skill tool's `sound`), by name.
   */
  const sound = shallowRef<string[]>([])
  async function loadSound() {
    const v = workspace.vault
    sound.value = v ? await readBookSound(v.fs).catch(() => []) : []
  }
  let unSound: (() => void) | null = null
  watch(
    () => workspace.vault,
    (v) => {
      unSound?.()
      unSound = null
      void loadSound()
      // A co-author or an agent on Shiro Cloud changed the book's settings: read them again.
      if (v)
        unSound = v.changes.on((c) => {
          if (c.files.includes(BOOK_SETTINGS)) void loadSound()
        })
    },
    { immediate: true },
  )
  async function setSound(names: string[]) {
    const v = workspace.vault
    if (!v) return
    await writeBookSound(v.fs, names)
    sound.value = [...names]
  }
  /** The library's styles the book names, as skills; one since gone from the library is left out. */
  const soundStyles = computed(() =>
    sound.value.flatMap((n) => account.value.find((s) => s.name === n && s.kind === 'style') ?? []),
  )
  /**
   * The skills the book's own actions read: what Shiro keeps of the book, the writer's voices from
   * their library (narrowed to the scene's by the runner), and the library's styles the book names.
   */
  const forBook = computed(() =>
    all.value.filter(
      (s) =>
        s.where === 'project' ||
        (s.where === 'account' &&
          (s.kind === 'voice' || (s.kind === 'style' && sound.value.includes(s.name)))),
    ),
  )

  // ---------------------------------------------------------------- following the library

  /**
   * An agent saves to the library from outside the app (Claude over the connector): while a page
   * shows the library, it is read again every few seconds and when the window comes back, so a
   * skill saved a moment ago appears without a reload.
   */
  const FOLLOW_MS = 5000
  let followers = 0
  let timer: ReturnType<typeof setInterval> | null = null
  async function refresh() {
    if (await library.refresh()) rows.value = [...library.items]
  }
  const onBack = () => {
    if (globalThis.document?.visibilityState !== 'hidden') void refresh()
  }
  function follow(): () => void {
    followers++
    if (followers === 1) {
      void refresh()
      timer = setInterval(() => {
        if (globalThis.document?.visibilityState !== 'hidden') void refresh()
      }, FOLLOW_MS)
      globalThis.addEventListener?.('focus', onBack)
      globalThis.document?.addEventListener('visibilitychange', onBack)
    }
    let done = false
    return () => {
      if (done) return
      done = true
      followers--
      if (followers > 0) return
      if (timer) clearInterval(timer)
      timer = null
      globalThis.removeEventListener?.('focus', onBack)
      globalThis.document?.removeEventListener('visibilitychange', onBack)
    }
  }

  /** Rows the writer has opened since an agent saved them, so New goes once seen. */
  const SEEN_KEY = 'shiro.skills.seen'
  const seen = shallowRef<Set<string>>(
    (() => {
      try {
        const v = JSON.parse(globalThis.localStorage?.getItem(SEEN_KEY) ?? '[]') as unknown
        return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
      } catch {
        return new Set<string>()
      }
    })(),
  )
  /** Who saved a library skill, when an agent did: its name, and whether it made it or changed it. */
  function agentOf(s: Skill): { by: string; made: boolean } | null {
    if (s.where !== 'account') return null
    const r = library.byName(s.name)
    if (!r?.by) return null
    return { by: r.by, made: r.createdAt === r.updatedAt }
  }
  function isNew(s: Skill): boolean {
    if (s.where !== 'account') return false
    const r = rows.value.find((x) => x.name === s.name)
    return !!r && agentNew(r, seen.value)
  }
  function markSeen(s: Skill) {
    const r = library.byName(s.name)
    if (!r?.by || seen.value.has(seenKey(r))) return
    const next = new Set(seen.value)
    next.add(seenKey(r))
    seen.value = next
    try {
      globalThis.localStorage?.setItem(SEEN_KEY, JSON.stringify([...next].slice(-200)))
    } catch {
      // Storage full or blocked: New shows for this session only.
    }
  }

  // ---------------------------------------------------------------- files

  /** A skill's folder as text files: SKILL.md as written, then its extra files. */
  async function filesOf(s: Skill): Promise<Record<string, string>> {
    if (s.where === 'builtin') return { ...BUILTIN_SKILL_FILES[s.name] }
    if (s.where === 'account') {
      const r = library.byName(s.name)
      if (r) return { 'SKILL.md': r.text, ...r.files }
    }
    const v = workspace.vault
    if (s.where === 'project' && v)
      return { 'SKILL.md': await v.fs.read(`.shiro/skills/${s.name}/SKILL.md`), ...(s.files ?? {}) }
    return { 'SKILL.md': serializeSkill(s), ...(s.files ?? {}) }
  }

  function download(name: string, data: Uint8Array) {
    if (backend.saveFile) return backend.saveFile(name, data)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/zip' }))
    a.download = name
    a.click()
    URL.revokeObjectURL(a.href)
    return Promise.resolve(name)
  }

  async function exportZip(s: Skill) {
    return download(`${s.name}.zip`, skillZip(s, await filesOf(s)))
  }
  const canExportFolder = !!backend.saveFolder
  async function exportFolder(s: Skill) {
    return backend.saveFolder?.(s.name, await filesOf(s)) ?? null
  }

  // ---------------------------------------------------------------- create, edit, delete

  /**
   * Saves a skill: the writer's go to the library; `project` is only for what Shiro keeps of the
   * book. Editing one that lived elsewhere, or under another name, moves it: the old copy goes.
   */
  async function save(
    d: SkillDraft,
    to: SkillTarget = 'library',
    previous?: Skill | null,
    text?: string,
  ): Promise<void> {
    const body = text ?? serializeSkill(d)
    const files = d.files ?? {}
    if (to === 'library') {
      const prev = previous?.where === 'account' ? library.byName(previous.name) : null
      await library.save({ text: body, files }, prev?.id)
    } else {
      const v = workspace.vault
      if (!v) throw new Error('No project is open')
      await writeProjectSkill(v.fs, { ...d, files }, body)
    }
    if (previous?.where === 'project' && (to !== 'project' || previous.name !== d.name))
      await removeProjectSkill(workspace.vault!.fs, previous.name)
    if (previous?.where === 'account' && to !== 'library') {
      const r = library.byName(previous.name)
      if (r) await library.remove(r.id)
    }
    rows.value = [...library.items]
    await loadProject()
  }

  /** Saves an imported skill (already checked and previewed) as it was written. */
  async function saveImported(c: CheckedSkill) {
    if (!c.skill) return
    await save({ ...c.skill, files: c.files }, 'library', null, c.text)
  }

  /** Deletes a skill, or uninstalls a gallery copy. */
  async function remove(s: Skill) {
    if (s.where === 'project' && workspace.vault)
      await removeProjectSkill(workspace.vault.fs, s.name)
    if (s.where === 'account') {
      const r = library.byName(s.name)
      if (r) await library.remove(r.id)
      rows.value = [...library.items]
    }
    await loadProject()
  }

  /** A name not taken yet in the library: "noir", then "noir-2". */
  function freeName(name: string) {
    const taken = new Set(library.skills().map((s) => s.name))
    if (!taken.has(name)) return name
    for (let i = 2; ; i++) if (!taken.has(`${name}-${i}`)) return `${name}-${i}`
  }

  /**
   * How an agent writes the writer's skills (the skill tool, in Shiro's chat or over MCP): to the
   * library, as Settings › Skills saves them.
   */
  const agentWrites = {
    async saveSkill(s: Skill) {
      const { where: _w, gallery: _g, ...draft } = s
      void _w
      void _g
      const previous = account.value.find((x) => x.name === s.name && !x.gallery) ?? null
      await save(draft, 'library', previous)
    },
    async deleteSkill(name: string) {
      const s = account.value.find((x) => x.name === name)
      if (!s) throw new Error(`No skill ${name} in the writer's library.`)
      await remove(s)
    },
  }

  // ---------------------------------------------------------------- gallery

  const submissions = shallowRef<SkillListing[]>([])
  const updates = shallowRef<SkillUpdate[]>([])

  const api = () => {
    if (!cloud || !cloud.reachable) throw new Error('offline')
    return cloud.api
  }

  /** Installs a copy in the library, recording the listing, version and hash it came from. */
  async function install(l: SkillListing) {
    const r = await api().installSkill(l.id)
    library.put(r.skill)
    rows.value = [...library.items]
    updates.value = updates.value.filter((u) => u.listing !== l.id)
  }

  /** Skills installed from the gallery, by listing. */
  const installed = computed(() => account.value.filter((s) => s.gallery))

  /** Asks Cloud for newer versions of installed skills; the writer applies each one. */
  async function checkUpdates() {
    if (!signedIn.value || !cloud?.reachable) return
    const sources = library.skills().flatMap((s) => (s.gallery ? [s.gallery] : []))
    if (!sources.length) return (updates.value = [])
    try {
      updates.value = updatesFor(
        sources,
        await api().listingVersions([...new Set(sources.map((s) => s.listing))]),
      )
    } catch {
      // Offline: no updates to offer.
    }
  }

  async function update(s: Skill) {
    if (!s.gallery) return
    const l = { id: s.gallery.listing } as SkillListing
    await install(l)
  }

  async function loadSubmissions() {
    try {
      submissions.value = await api().mySubmissions()
    } catch {
      submissions.value = []
    }
  }

  /** Submits a snapshot of a library skill; the private copy stays private. */
  async function submit(s: Skill): Promise<GallerySubmitted> {
    const r = library.byName(s.name)
    if (!r) throw new Error('Only skills in your library can be submitted')
    const out = await api().submitSkill(r.id)
    await loadSubmissions()
    return out
  }

  // ---------------------------------------------------------------- admin

  const queue = shallowRef<SkillListingDetail[]>([])
  async function loadQueue(status: ListingStatus = 'pending') {
    queue.value = await api().reviewQueue(status)
  }
  async function review(id: string, action: ReviewAction, note?: string, harm?: boolean) {
    await api().review(id, action, note, harm)
    queue.value = queue.value.filter((l) => l.id !== id)
  }

  /** The problems a server check found, from a 422 answer. */
  function problemsOf(e: unknown) {
    return e instanceof CloudError && e.code === 'checks' ? 'checks' : null
  }

  return {
    signedIn,
    reachable,
    admin,
    rows,
    account,
    mine,
    project,
    all,
    forBook,
    sound,
    soundStyles,
    loadSound,
    setSound,
    follow,
    refresh,
    agentOf,
    isNew,
    markSeen,
    installed,
    filesOf,
    exportZip,
    exportFolder,
    canExportFolder,
    save,
    saveImported,
    remove,
    freeName,
    agentWrites,
    loadLibrary,
    loadProject,
    install,
    updates,
    checkUpdates,
    update,
    submissions,
    loadSubmissions,
    submit,
    queue,
    loadQueue,
    review,
    problemsOf,
  }
})
