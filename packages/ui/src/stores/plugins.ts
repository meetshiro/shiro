import { langOf } from '@shiro/core'
import {
  applyAll,
  checkScan,
  complete,
  creditsFor,
  fieldsOp,
  findAll,
  impliedPermissions,
  findOne,
  insertOp,
  mediaCredits,
  newChangeSet,
  outline,
  pluginContent,
  proposeFrom,
  proposeOps,
  skillAsPlugin,
  structuredCall,
  visibleEntries,
  type Action,
  type ExtraTool,
  type Op,
  type Skill,
  useOfAction,
} from '@shiro/ai'
import {
  CloudError,
  factAt,
  factsOf,
  hiddenFromShiro,
  lookups,
  marksIn,
  passesSummary,
  scenesInPass,
  typeOf,
  answerList,
  bookOf,
  fieldsOf,
  setupOf,
  plotlinesFor,
  sceneBeats,
  tropesFor,
  type Entry,
  type GallerySearch,
  type GallerySubmitted,
  textSha256,
  type SkillListing,
  type VaultFs,
  compareVersions,
  mergeTemplateLanguages,
  parseFile,
} from '@shiro/core'
import {
  CALL_TIMEOUT,
  checkPackage,
  createPluginHost,
  LIBRARY_DIRS,
  MY_TEMPLATES,
  MY_TEMPLATES_PREFIX,
  myTemplates,
  type LibraryChange,
  loadPackage,
  parseManifest,
  pluginLayers,
  sandboxScript,
  STORAGE_BYTES,
  holdsCode,
  type HostServices,
  type ImportFile,
  type PluginEvent,
  type PluginManifest,
  runsCode,
  satisfies,
  usesAi,
  withLocales,
  type PanelLocation,
  type PluginPackage,
  type WorldEntryInfo,
  type When,
  whenMatches,
} from '@shiro/sdk'
import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef, watch } from 'vue'
import { useBackend } from '../backend/types'
import { storeTakes } from '../extras/catalogue'
import { BUILTIN_PLUGINS } from '../plugins/builtin'
import { useActionsStore } from './actions'
import { BUNDLED_PLUGINS } from '../plugins/bundled'
import { useStructuresStore } from './structures'
import { useAgentsStore } from './agents'
import { useAiStore } from './ai'
import { useMediaStore } from './media'
import { useCommentsStore } from './comments'
import { usePassesStore } from './passes'
import { useShiroStore } from './shiro'
import { useSkillsStore } from './skills'
import { useUiStore } from './ui'
import { useWorkspaceStore } from './workspace'
import { useWorldScanStore } from './worldScan'
import { usePluginStoryStore } from './pluginStory'
import { useStoryStore } from './story'
import { useAnalysisStore } from './analysis'

const KEY = 'shiro.plugins'
const APPROVED = 'shiro.plugins.approved'
/** Plugins from packages/ui/plugins that start only when first used (the Structure board). */
const BUNDLED_IDS = new Set(BUNDLED_PLUGINS.map((p) => p.manifest.id))
/** Built-in plugins the writer turned off, everywhere or in some projects. */
const BUILTIN = 'shiro.plugins.builtin'
const USAGE = 'shiro.plugins.usage'
/** Plugins a project carries, one folder each. */
export const PROJECT_PLUGINS = '.shiro/plugins'
const MANIFEST = 'shiro-plugin.json'
/** The library plugin that carries the writer's own actions across devices. */
export const MY_ACTIONS = 'com.meetshiro.my-actions'
// The writer's own templates in My library (docs/templates): their plugins' ids.
export { MY_TEMPLATES, MY_TEMPLATES_PREFIX } from '@shiro/sdk'

export type PluginOrigin = 'gallery' | 'link' | 'file' | 'project' | 'builtin'

export interface InstalledPlugin {
  manifest: PluginManifest
  /** Every file of the package, by path relative to the manifest. */
  files: Record<string, string>
  /** Where it came from: the gallery, a link (its manifest URL), a folder, or the project. */
  origin: PluginOrigin
  source: string
  /** Installed from a gallery listing: which one and which snapshot. */
  listing?: { id: string; version: number; hash: string }
  /** Its id in the Shiro Cloud library, when signed in. */
  cloudId?: string
  installedAt: string
  enabled: boolean
  /**
   * A plugin of the project: the mark (SHA-256) of its manifest and every file, as they were read.
   * The writer's approval is for that mark, so a changed script or manifest asks again.
   */
  mark?: string
  /** Its gallery listing was taken down: it stays installed, with a notice. */
  removed?: boolean
  /** Taken down because it did harm: off everywhere, and it cannot be turned on. */
  blocked?: boolean
  /** Projects where the writer turned it off. */
  offIn: string[]
  /**
   * In an app from a phone store: the plugin brings code Shiro did not ship with, so it does not
   * run here and none of its files are kept on the device. The account keeps it whole.
   */
  held?: boolean
}

type Host = ReturnType<typeof createPluginHost>

/**
 * A plugin something outside Shiro asks to install (`shiro plugin dev`, through the desktop
 * app's local API). It waits here until the writer answers in Shiro's own dialog
 * (PluginSurface), which names it and lists what it asks for. Only that dialog calls `answer`.
 */
export interface InstallAsk {
  pkg: PluginPackage
  /** The connected agent or tool that sent it, as named in Settings › Agents, and its id. */
  from: string
  clientId: string
  /** The plugin it would replace, by its name, when one of the same id is installed. */
  replaces: string | null
  answer(yes: boolean): Promise<void>
}

/** What became of a plugin sent from outside (`McpHost.devPlugin`). */
export type OutsideInstall = {
  status: 'loaded' | 'waiting' | 'cancelled' | 'busy'
  name: string
}

/** Said to whatever asks a store app for a plugin that brings code: no screen offers one there. */
const NOT_HERE = 'This app runs only the plugins built into it.'

/** How long a request from outside waits for the writer before it hears "waiting". */
const OUTSIDE_WAIT = 60_000

/** Reads the device's library; packages saved before plugins had files keep their script. */
function load(raw = globalThis.localStorage?.getItem(KEY) ?? '[]'): InstalledPlugin[] {
  try {
    const v = JSON.parse(raw) as (InstalledPlugin & {
      code?: string
    })[]
    if (!Array.isArray(v)) return []
    return v.flatMap((p) => {
      const m = parseManifest(p.manifest)
      if (!m.ok) return []
      const files = p.files ?? (p.code && m.manifest.main ? { [m.manifest.main]: p.code } : {})
      return [
        {
          manifest: m.manifest,
          files,
          origin: p.origin ?? (p.source === 'file' ? 'file' : 'link'),
          source: p.source,
          ...(p.listing ? { listing: p.listing } : {}),
          ...(p.cloudId ? { cloudId: p.cloudId } : {}),
          installedAt: p.installedAt,
          enabled: p.enabled && !p.blocked,
          offIn: p.offIn ?? [],
          ...(p.removed ? { removed: true } : {}),
          ...(p.blocked ? { blocked: true } : {}),
          ...(p.held ? { held: true } : {}),
        },
      ]
    })
  } catch {
    return []
  }
}
function loadApproved(): string[] {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(APPROVED) ?? '[]') as string[]
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/**
 * Plugins (plugins spec sections 3 and 10): the writer's library, on this device and in Shiro
 * Cloud when signed in; plugins a project carries in `.shiro/plugins`; the gallery. Each plugin
 * brings skills, actions, a script run in its own worker, panels and connectors. Plugins without
 * code are on as soon as they are installed; a script a project brings waits until this writer
 * turns it on.
 */
export const usePluginsStore = defineStore('plugins', () => {
  const backend = useBackend()
  const workspace = useWorkspaceStore()
  const ai = useAiStore()
  const shiro = useShiroStore()
  const ui = useUiStore()
  const agents = useAgentsStore()
  const cloud = backend.cloud ?? null

  // On desktop the library is a file in the app's data folder (plugins spec section 3.2); in a
  // browser, this tab's storage. A library kept in storage by an older version moves to the file.
  const appData = backend.appData
  const LIBRARY_FILE = 'plugins.json'
  /**
   * An app from a phone store runs only the plugins it ships with (Apple's guidelines 2.5.2 and
   * 4.7, Google Play's device and network abuse policy): one that brings code, from the account or
   * from a project, is listed without its files. What holds none (templates, structures, skills)
   * works as anywhere.
   */
  const store = !!backend.store
  const kept = (p: InstalledPlugin): InstalledPlugin =>
    store && (p.held || holdsCode(p)) ? { ...p, files: {}, held: true } : p
  const installed = ref<InstalledPlugin[]>(appData ? [] : load().map(kept))
  let libraryRead = !appData
  if (appData)
    void appData
      .read(LIBRARY_FILE)
      .then((text) => {
        const old = load()
        installed.value = (text !== null ? load(text) : old).map(kept)
        if (old.length) globalThis.localStorage?.removeItem(KEY)
      })
      .catch(() => (installed.value = load().map(kept)))
      .finally(() => (libraryRead = true))
  watch(
    installed,
    (v) => {
      if (!libraryRead) return
      if (appData) {
        void appData.write(LIBRARY_FILE, JSON.stringify(v)).catch(() => undefined)
        return
      }
      try {
        globalThis.localStorage?.setItem(KEY, JSON.stringify(v))
      } catch {
        // Storage full or blocked: the list holds for this session.
      }
    },
    { deep: true },
  )
  /** Hosts the writer let a plugin reach: `<plugin>:<host>`. */
  const HOSTS = 'shiro.plugins.hosts'
  const hostsApproved = ref<string[]>(
    (() => {
      try {
        const v = JSON.parse(globalThis.localStorage?.getItem(HOSTS) ?? '[]') as string[]
        return Array.isArray(v) ? v : []
      } catch {
        return []
      }
    })(),
  )
  watch(hostsApproved, (v) => {
    try {
      globalThis.localStorage?.setItem(HOSTS, JSON.stringify(v))
    } catch {
      // As below.
    }
  })
  /** Scripts brought by a project, approved by this writer: `<project>:<plugin>:<version>:<mark>`. */
  const approved = ref<string[]>(loadApproved())
  watch(approved, (v) => {
    try {
      globalThis.localStorage?.setItem(APPROVED, JSON.stringify(v))
    } catch {
      // As above.
    }
  })

  const busy = ref<string | null>(null)
  const error = ref<{ id: string; message: string } | null>(null)
  /** Short messages from plugins, shown for a few seconds. */
  const messages = ref<{ id: number; plugin: string; text: string }[]>([])
  /** A plugin asking to reach a host; the writer answers once per host and session. */
  const asking = ref<{ plugin: string; host: string; answer(ok: boolean): void } | null>(null)
  /** Questions that wait for the one on screen to be answered. */
  const questions: (() => void)[] = []

  const doFetch = (u: string, init?: RequestInit) => (backend.fetch ?? fetch)(u, init)
  const signedIn = computed(() => !!cloud?.state.account && !!cloud.reachable)

  // ---------------------------------------------------------------- the library

  /** The library plugin that holds the writer's own actions, when signed in. */
  let myActionsId: string | null = null
  /** Keeps the writer's library actions in Shiro Cloud, as one plugin of actions. */
  async function saveMyActions(files: Record<string, string>) {
    if (!signedIn.value) return
    const actions = Object.keys(files).filter(
      (f) => f.endsWith('.md') && !/\.(fr|de|es|hi|ja)\.md$/.test(f),
    )
    if (!actions.length) {
      if (myActionsId) await cloud!.api.deletePlugin(myActionsId).catch(() => {})
      myActionsId = null
      return
    }
    const saved = await cloud!.api
      .savePlugin({
        manifest: {
          id: MY_ACTIONS,
          name: 'My actions',
          version: '1.0.0',
          description: 'The writer’s own actions, on every device.',
          author: cloud!.state.account?.name || 'Me',
          repository: 'https://meetshiro.com',
          permissions: [],
          actions,
          contributes: {},
        },
        files,
      })
      .catch(() => null)
    if (saved) myActionsId = saved.id
  }

  /** The Cloud library replaces this device's list when the writer is signed in. */
  async function syncLibrary() {
    if (!signedIn.value) return
    try {
      const list = await cloud!.api.plugins()
      const local = new Map(installed.value.map((p) => [p.manifest.id, p]))
      const fromCloud: InstalledPlugin[] = []
      for (const r of list) {
        // The writer's own actions travel in the library as one plugin of their own.
        if (r.pluginId === MY_ACTIONS) {
          myActionsId = r.id
          useActionsStore().mergeLibrary(r.files)
          continue
        }
        // The account's cap and usage, across devices.
        if (r.cap !== null || r.usage) {
          const id = String((r.manifest as { id?: unknown }).id ?? r.pluginId)
          const mine = usage.value[id]
          const credits =
            r.usage?.month === month() ? Math.max(r.usage.credits, usedBy(id)) : usedBy(id)
          usage.value = {
            ...usage.value,
            [id]: {
              month: month(),
              credits,
              ...(r.cap !== null
                ? { cap: r.cap }
                : mine?.cap !== undefined
                  ? { cap: mine.cap }
                  : {}),
            },
          }
        }
        const m = parseManifest(r.manifest)
        if (!m.ok) continue
        const here = local.get(m.manifest.id)
        fromCloud.push(
          kept({
            manifest: m.manifest,
            files: r.files,
            origin: r.installed ? 'gallery' : (here?.origin ?? 'file'),
            source: here?.source ?? (r.installed ? 'gallery' : 'cloud'),
            ...(r.installed
              ? {
                  listing: {
                    id: r.installed.listing,
                    version: r.installed.version,
                    hash: r.installed.hash,
                  },
                }
              : {}),
            cloudId: r.id,
            installedAt: r.createdAt,
            enabled: r.enabled,
            offIn: r.offIn,
          }),
        )
        local.delete(m.manifest.id)
      }
      // Plugins installed on this device before signing in join the Cloud library.
      for (const p of local.values()) {
        // Without its files here: never sent back in place of the whole one.
        if (p.held) {
          if (!p.cloudId) fromCloud.push(p)
          continue
        }
        const saved = await cloud!.api
          .savePlugin({
            manifest: { ...p.manifest },
            files: p.files,
            enabled: p.enabled,
            offIn: p.offIn,
          })
          .catch(() => null)
        fromCloud.push(saved ? { ...p, cloudId: saved.id } : p)
      }
      installed.value = fromCloud
    } catch {
      // Offline: the device's copy serves.
    }
  }
  watch(signedIn, (on) => on && void syncLibrary(), { immediate: true })

  async function add(
    pkg: PluginPackage,
    origin: PluginOrigin,
    source: string,
    listing?: InstalledPlugin['listing'],
  ) {
    if (store && holdsCode(pkg)) throw new Error(NOT_HERE)
    const prev = installed.value.find((p) => p.manifest.id === pkg.manifest.id)
    const next: InstalledPlugin = {
      manifest: pkg.manifest,
      files: pkg.files,
      origin,
      source,
      ...(listing ? { listing } : {}),
      ...(prev?.cloudId ? { cloudId: prev.cloudId } : {}),
      installedAt: new Date().toISOString(),
      enabled: prev?.enabled ?? true,
      offIn: prev?.offIn ?? [],
    }
    if (signedIn.value && origin !== 'gallery') {
      const saved = await cloud!.api
        .savePlugin({
          manifest: { ...pkg.manifest },
          files: pkg.files,
          enabled: next.enabled,
          offIn: next.offIn,
        })
        .catch(() => null)
      if (saved) next.cloudId = saved.id
    }
    installed.value = [...installed.value.filter((p) => p.manifest.id !== pkg.manifest.id), next]
    return next
  }

  /** Downloads a package from a link, for the writer to see before installing it. */
  async function preview(url: string): Promise<PluginPackage | null> {
    if (store) {
      error.value = { id: url, message: NOT_HERE }
      return null
    }
    busy.value = url
    error.value = null
    try {
      return await loadPackage(url, doFetch as typeof fetch)
    } catch (e) {
      error.value = { id: url, message: (e as Error).message }
      return null
    } finally {
      busy.value = null
    }
  }
  /** Installs a package the writer has seen (from a link or a folder). */
  // ---------------------------------------------------------------- the writer's templates

  const author = () => cloud?.state.account?.name || 'Me'
  const bump = (v?: string) => {
    const [a, b, c] = (v ?? '0.0.0').split('.').map((x) => Number(x) || 0)
    return `${a}.${b}.${(c ?? 0) + 1}`
  }

  /**
   * Saves a chapter, scene, entry or note template to My library: one plugin, "My templates",
   * that holds them all and follows the writer to every device when signed in.
   */
  async function saveLibraryTemplate(
    kind: 'chapter' | 'scene' | 'entry' | 'note',
    id: string,
    text: string,
  ) {
    const prev = installed.value.find((p) => p.manifest.id === MY_TEMPLATES)
    const files = { ...(prev?.files ?? {}), [`${LIBRARY_DIRS[kind]}/${id}.md`]: text }
    return add(myTemplates(files, prev, author()), 'file', 'library')
  }

  /**
   * Changes to the writer's own templates in My library (`LibraryChange`, from the SDK's
   * Duplicate, Rename, Delete and Import): each plugin put in place of the one of its id, or added.
   */
  async function changeTemplates(change: LibraryChange) {
    for (const id of change.remove) await remove(id)
    for (const p of change.put) await add(p, 'file', 'library')
  }
  /**
   * A book template taken whole from a share link (docs/templates/README.md, “Sharing by link”)
   * follows its listing, on every device: a newer version the sharer publishes is then taken like a
   * gallery plugin's (`checkUpdates`), and What's new offers it to the books made from it (4.9).
   * Changed by the writer, it is theirs and follows no more (`add` keeps no listing).
   */
  async function follow(id: string, listing: NonNullable<InstalledPlugin['listing']>) {
    const p = installed.value.find((x) => x.manifest.id === id)
    if (!p || p.held) return
    const next: InstalledPlugin = { ...p, origin: 'gallery', source: 'gallery', listing }
    if (signedIn.value) {
      const saved = await cloud!.api
        .savePlugin({
          manifest: { ...p.manifest },
          files: p.files,
          installed: { listing: listing.id, version: listing.version, hash: listing.hash },
          enabled: p.enabled,
          offIn: p.offIn,
        })
        .catch(() => null)
      if (saved) next.cloudId = saved.id
    }
    installed.value = installed.value.map((x) => (x.manifest.id === id ? next : x))
  }
  /** The writer's own template plugins, as packages, for the SDK's library functions. */
  const myTemplatePlugins = computed<PluginPackage[]>(() =>
    installed.value
      .filter((p) => p.manifest.id.startsWith(MY_TEMPLATES_PREFIX))
      .map((p) => ({ manifest: p.manifest, files: p.files })),
  )

  /**
   * Saves a book template to My library as a small plugin of its own, so it can be submitted
   * to the gallery: the template's folder, and the structures it uses when they are the book's own.
   */
  async function saveProjectTemplate(
    meta: { id: string; name: string; description?: string },
    template: Record<string, string>,
    structures: Record<string, string>,
    /**
     * The book's language, and whether the book was made from this template: saved over one in
     * two languages, the other is kept (`mergeTemplateLanguages`).
     */
    from: { language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'; madeFrom?: boolean } = {
      language: 'en',
    },
  ) {
    const id = `${MY_TEMPLATES_PREFIX}${meta.id}`
    const prev = installed.value.find((p) => p.manifest.id === id)
    const files: Record<string, string> = {}
    const before = Object.fromEntries(
      Object.entries(prev?.files ?? {}).flatMap(([path, text]) =>
        path.startsWith(`${meta.id}/`) ? [[path.slice(meta.id.length + 1), text]] : [],
      ),
    )
    const two = before['template.fr.md'] !== undefined && before['template.md'] !== undefined
    const merged = mergeTemplateLanguages(before, template, from.language, {
      madeFrom: !!from.madeFrom,
    })
    // Its version goes up at every save, past one its template.md named (an imported one's).
    const had = parseFile(before['template.md'] ?? '').data.version
    const version = [
      prev?.manifest.version,
      typeof had === 'string' || typeof had === 'number' ? String(had) : undefined,
    ]
      .filter((x): x is string => !!x)
      .sort(compareVersions)
      .pop()
    // The folder's name is the template's id.
    for (const [path, text] of Object.entries(merged)) files[`${meta.id}/${path}`] = text
    for (const [path, text] of Object.entries(structures)) files[`structures/${path}`] = text
    const structureFiles = Object.keys(structures).map((f) => `structures/${f}`)
    return add(
      {
        manifest: {
          id,
          // A template in two languages saved from a French book keeps its English name.
          ...(two && from.language === 'fr' && prev
            ? { name: prev.manifest.name, nameFr: meta.name }
            : { name: meta.name }),
          version: bump(version),
          description: meta.description || 'A book template.',
          author: author(),
          repository: 'https://meetshiro.com',
          permissions: [],
          templates: [meta.id],
          ...(structureFiles.length ? { structures: structureFiles } : {}),
          contributes: {},
        },
        files,
      },
      'file',
      'library',
    )
  }

  async function install(pkg: PluginPackage, origin: 'link' | 'file', source: string) {
    const problems = [
      ...(store ? [NOT_HERE] : []),
      ...checkPackage(pkg),
      // A plugin made for another version of Shiro's plugin API (plugins spec section 3.1).
      ...(pkg.manifest.shiro && !satisfies(pkg.manifest.shiro)
        ? [`${pkg.manifest.name} needs Shiro ${pkg.manifest.shiro}`]
        : []),
    ]
    if (problems.length) {
      error.value = { id: pkg.manifest.id, message: problems.join('\n') }
      return null
    }
    return add(pkg, origin, source)
  }

  // ---------------------------------------------------------------- installs asked from outside

  const installAsk = shallowRef<InstallAsk | null>(null)
  /**
   * What the writer let an outside client install, until Shiro quits: that client, that plugin,
   * and everything the dialog showed (permissions, hosts, what its actions imply, its layers).
   * A reload that asks for nothing more replaces it without asking again; anything more asks.
   */
  const outsideApproved = new Set<string>()
  const outsideKey = (client: string, pkg: PluginPackage) =>
    JSON.stringify([
      client,
      pkg.manifest.id,
      [...pkg.manifest.permissions].sort(),
      [...(pkg.manifest.hosts ?? [])].sort(),
      impliedPermissions(pluginContent(pkg).actions).sort(),
      pluginLayers(pkg.manifest).sort(),
    ])

  /**
   * Installs a plugin sent from outside Shiro once the writer says yes in Shiro's dialog. Until
   * then nothing of it is installed and none of its code runs; a no leaves nothing behind. Waits
   * for the answer up to `wait` ms, then says it is still waiting: the dialog stays open, and a yes
   * after that still installs it.
   */
  async function installFromOutside(
    pkg: PluginPackage,
    client: { id: string; name: string },
    o: { wait?: number } = {},
  ): Promise<OutsideInstall> {
    const problems = [
      ...(store ? [NOT_HERE] : []),
      ...checkPackage(pkg),
      ...(pkg.manifest.shiro && !satisfies(pkg.manifest.shiro)
        ? [`${pkg.manifest.name} needs Shiro ${pkg.manifest.shiro}`]
        : []),
    ]
    if (problems.length) throw new Error(problems.join('\n'))
    const id = pkg.manifest.id
    const name = pkg.manifest.name
    const key = outsideKey(client.id, pkg)
    const prev = installed.value.find((p) => p.manifest.id === id)
    // A reload of the plugin the writer let this client install, asking for nothing more.
    if (outsideApproved.has(key) && prev?.source === 'dev') {
      const r = await install(pkg, 'file', 'dev')
      if (!r) throw new Error(error.value?.message ?? 'The plugin was not loaded.')
      return { status: 'loaded', name }
    }
    const open = installAsk.value
    if (open)
      return {
        status: open.pkg.manifest.id === id && open.clientId === client.id ? 'waiting' : 'busy',
        name,
      }
    let settle!: (r: OutsideInstall) => void
    const done = new Promise<OutsideInstall>((resolve) => (settle = resolve))
    const ask: InstallAsk = markRaw({
      pkg,
      from: client.name,
      clientId: client.id,
      replaces: (prev ?? builtins.value.find((p) => p.manifest.id === id))?.manifest.name ?? null,
      async answer(yes: boolean) {
        // Answered once: a second click or a closing dialog changes nothing.
        if (installAsk.value !== ask) return
        installAsk.value = null
        if (!yes) return settle({ status: 'cancelled', name })
        const r = await install(pkg, 'file', 'dev')
        if (r) outsideApproved.add(key)
        settle(r ? { status: 'loaded', name } : { status: 'cancelled', name })
      },
    })
    installAsk.value = ask
    let timer: ReturnType<typeof setTimeout> | undefined
    const later = new Promise<OutsideInstall>((resolve) => {
      timer = setTimeout(() => resolve({ status: 'waiting', name }), o.wait ?? OUTSIDE_WAIT)
    })
    try {
      return await Promise.race([done, later])
    } finally {
      clearTimeout(timer)
    }
  }

  /** A plugin folder the writer picked: `shiro-plugin.json` and the files beside it. */
  function packageFromFiles(files: Record<string, string>): PluginPackage | string {
    // A bare skill folder is a plugin with one skill.
    if (!files[MANIFEST] && files['SKILL.md']) {
      const s = skillAsPlugin(files, cloud?.state.account?.name ?? '')
      if (!s) return 'SKILL.md needs a name and a description'
      const m = parseManifest(s.manifest)
      return m.ok ? { manifest: m.manifest, files } : m.errors.join('\n')
    }
    let json: unknown
    try {
      json = JSON.parse(files[MANIFEST] ?? '')
    } catch {
      return 'shiro-plugin.json is not valid JSON'
    }
    const r = parseManifest(json)
    if (!r.ok) return r.errors.join('\n')
    const rest = Object.fromEntries(Object.entries(files).filter(([f]) => f !== MANIFEST))
    const pkg = withLocales({ manifest: r.manifest, files: rest })
    const problems = checkPackage(pkg)
    return problems.length ? problems.join('\n') : pkg
  }

  async function remove(id: string) {
    const p = installed.value.find((x) => x.manifest.id === id)
    installed.value = installed.value.filter((x) => x.manifest.id !== id)
    if (p?.cloudId && signedIn.value) await cloud!.api.deletePlugin(p.cloudId).catch(() => {})
  }
  async function patch(id: string, change: { enabled?: boolean; offIn?: string[] }) {
    const own = installed.value.find((p) => p.manifest.id === id)
    if ((!own || own.held) && builtinIds.has(id)) {
      const was = builtinState.value[id] ?? { enabled: true, offIn: [] }
      builtinState.value = { ...builtinState.value, [id]: { ...was, ...change } }
      return
    }
    // It does not run in this app: its switches here would only turn it off everywhere else.
    if (own?.held) return
    installed.value = installed.value.map((p) => (p.manifest.id === id ? { ...p, ...change } : p))
    const p = installed.value.find((x) => x.manifest.id === id)
    if (p?.cloudId && signedIn.value) await cloud!.api.setPlugin(p.cloudId, change).catch(() => {})
  }
  // A plugin removed for harm cannot be turned on again.
  const setEnabled = (id: string, on: boolean) =>
    patch(id, { enabled: on && !installed.value.find((p) => p.manifest.id === id)?.blocked })
  function setInProject(id: string, on: boolean) {
    const project = workspace.currentId
    const p =
      installed.value.find((x) => x.manifest.id === id && !x.held) ??
      builtins.value.find((x) => x.manifest.id === id)
    if (!project || !p) return
    return patch(id, {
      offIn: on ? p.offIn.filter((x) => x !== project) : [...new Set([...p.offIn, project])],
    })
  }

  // ---------------------------------------------------------------- the project's plugins

  /** Plugins this project carries in `.shiro/plugins/<id>/`, read when it opens. */
  const inProject = shallowRef<InstalledPlugin[]>([])
  async function loadProject() {
    const fs = workspace.vault?.fs
    inProject.value = []
    if (!fs || !(await fs.exists(PROJECT_PLUGINS))) return
    const out: InstalledPlugin[] = []
    for (const e of await fs.list(PROJECT_PLUGINS)) {
      if (e.kind !== 'dir') continue
      const files = await readTree(fs, `${PROJECT_PLUGINS}/${e.name}`)
      const pkg = packageFromFiles(files)
      if (typeof pkg === 'string') continue
      const whole = Object.entries(files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      out.push(
        kept({
          ...pkg,
          mark: await textSha256(JSON.stringify(whole)),
          origin: 'project',
          source: `${PROJECT_PLUGINS}/${e.name}`,
          installedAt: '',
          enabled: true,
          offIn: [],
        }),
      )
    }
    inProject.value = out
  }
  watch(
    () => workspace.vault,
    () => void loadProject(),
    { immediate: true },
  )
  /** Copies a plugin into the project, so everyone working on it has it (spec section 3.2). */
  async function addToProject(id: string) {
    const fs = workspace.vault?.fs
    const p = installed.value.find((x) => x.manifest.id === id)
    if (!fs || !p || p.held) return
    const dir = `${PROJECT_PLUGINS}/${p.manifest.id}`
    await fs.write(`${dir}/${MANIFEST}`, `${JSON.stringify(p.manifest, null, 2)}\n`)
    for (const [f, text] of Object.entries(p.files)) await fs.write(`${dir}/${f}`, text)
    await loadProject()
    // The writer put it there themself: it runs without asking them again.
    const copy = inProject.value.find((x) => x.manifest.id === id)
    if (copy) approve(copy)
  }
  async function removeFromProject(id: string) {
    const fs = workspace.vault?.fs
    if (!fs) return
    await removeTree(fs, `${PROJECT_PLUGINS}/${id}`)
    await loadProject()
  }
  // By the plugin's mark, not only its id and version: anyone who can write the project folder
  // can change the script or add permissions and keep the version number.
  const approvalKey = (p: InstalledPlugin) =>
    `${workspace.currentId}:${p.manifest.id}:${p.manifest.version}:${p.mark ?? ''}`
  /** The writer saw this plugin of the project, as it is now, and turned it on. */
  function approve(p: InstalledPlugin) {
    if (p.mark && !approved.value.includes(approvalKey(p)))
      approved.value = [...approved.value, approvalKey(p)]
  }
  /**
   * A project plugin's script runs once this writer saw its permissions and turned it on, and
   * only as long as its manifest and files are the ones they saw.
   */
  const scriptAllowed = (p: InstalledPlugin) =>
    !p.held &&
    (p.origin !== 'project' ||
      !runsCode(p.manifest) ||
      (!!p.mark && approved.value.includes(approvalKey(p))))

  const activeHere = (p: InstalledPlugin) =>
    p.enabled &&
    !p.held &&
    !p.blocked &&
    !!workspace.currentId &&
    !p.offIn.includes(workspace.currentId) &&
    !(ai.disabled && usesAi(p.manifest))

  // ---------------------------------------------------------------- built in

  const builtinIds = new Set(BUILTIN_PLUGINS.map((p) => p.manifest.id))
  const builtinState = ref<Record<string, { enabled: boolean; offIn: string[] }>>(
    (() => {
      try {
        const v = JSON.parse(globalThis.localStorage?.getItem(BUILTIN) ?? '{}') as Record<
          string,
          { enabled: boolean; offIn: string[] }
        >
        return v && typeof v === 'object' ? v : {}
      } catch {
        return {}
      }
    })(),
  )
  watch(
    builtinState,
    (v) => {
      try {
        globalThis.localStorage?.setItem(BUILTIN, JSON.stringify(v))
      } catch {
        // As above.
      }
    },
    { deep: true },
  )
  /** Plugins that ship with Shiro: on unless the writer turned them off. */
  const builtins = computed<InstalledPlugin[]>(() =>
    BUILTIN_PLUGINS.map((pkg) => ({
      ...pkg,
      origin: 'builtin',
      source: 'builtin',
      installedAt: '',
      enabled: builtinState.value[pkg.manifest.id]?.enabled ?? true,
      offIn: builtinState.value[pkg.manifest.id]?.offIn ?? [],
    })),
  )

  /** Plugins on in the open project: the project's first, then the library's, then Shiro's. */
  const active = computed(() => {
    const seen = new Set<string>()
    const out: InstalledPlugin[] = []
    for (const p of [...inProject.value, ...installed.value, ...builtins.value])
      if (!seen.has(p.manifest.id) && activeHere(p)) {
        seen.add(p.manifest.id)
        out.push(p)
      }
    return out
  })

  /** What active plugins bring without code: their skills and actions. */
  const content = computed(() =>
    active.value.map((p) => ({
      plugin: p,
      ...pluginContent(p, { untrusted: p.origin !== 'file' }),
    })),
  )
  const pluginActions = computed<Action[]>(() => content.value.flatMap((c) => c.actions))
  const pluginSkills = computed<Skill[]>(() => content.value.flatMap((c) => c.skills))

  // ---------------------------------------------------------------- the gallery

  const listings = shallowRef<SkillListing[] | null>(null)
  const galleryError = ref(false)
  /** Reads the gallery; called when the writer opens it, never in the background. */
  async function browse(q: GallerySearch = {}) {
    galleryError.value = false
    if (!cloud) {
      galleryError.value = true
      return
    }
    try {
      listings.value = await cloud.api.gallery(q)
    } catch {
      galleryError.value = true
    }
  }
  /**
   * A listing whose plugin id the writer has a plugin of their own with: Shiro Cloud asks before
   * replacing it (409 `exists`), and the page asks the writer (docs/templates/README.md,
   * “Sharing by link”).
   */
  const clash = ref<{ listing: SkillListing; message: string } | null>(null)
  /** Installs a plugin listing into the library, or a skill listing as a skill. */
  async function installListing(l: SkillListing, o: { replace?: boolean } = {}) {
    if (store && !storeTakes(l)) return void (error.value = { id: l.id, message: NOT_HERE })
    busy.value = l.id
    error.value = null
    try {
      if (l.type === 'skill') return void (await useSkillsStore().install(l))
      const r = await cloud!.api.installPlugin(l.id, o)
      const m = parseManifest(r.plugin.manifest)
      if (!m.ok) throw new Error(m.errors.join('\n'))
      const listing = { id: l.id, version: r.listing.version, hash: r.listing.hash }
      const p = await add(
        { manifest: m.manifest, files: r.plugin.files },
        'gallery',
        'gallery',
        listing,
      )
      p.cloudId = r.plugin.id
    } catch (e) {
      if (e instanceof CloudError && e.code === 'exists')
        clash.value = { listing: l, message: e.message }
      else error.value = { id: l.id, message: (e as Error).message }
    } finally {
      busy.value = null
    }
  }

  /** Newer versions of plugins installed from the gallery, and whether they ask for more. */
  const updates = ref<{ id: string; listing: string; morePermissions: boolean }[]>([])
  /**
   * Checks the gallery for the library's plugins (plugins spec section 10.3): on launch, updates
   * that ask for no new permission are taken at once; the others wait for the writer. A removed
   * listing stays installed with a notice; one removed for harm is turned off everywhere.
   */
  async function checkUpdates(apply = false) {
    if (!signedIn.value) return
    const from = installed.value.filter((p) => p.listing)
    if (!from.length) return (updates.value = [])
    try {
      const v = await cloud!.api.listingVersions(from.map((p) => p.listing!.id))
      installed.value = installed.value.map((p) => {
        const n = p.listing ? v.find((x) => x.id === p.listing!.id) : undefined
        if (!n || n.status !== 'removed') return p
        return n.harmful
          ? { ...p, removed: true, blocked: true, enabled: false }
          : { ...p, removed: true }
      })
      updates.value = from.flatMap((p) => {
        const n = v.find((x) => x.id === p.listing!.id)
        return n && !p.held && n.status !== 'removed' && n.hash !== p.listing!.hash
          ? [{ id: p.manifest.id, listing: n.id, morePermissions: false }]
          : []
      })
      if (apply) for (const u of [...updates.value]) await update(u.id).catch(() => undefined)
    } catch {
      // Offline: nothing to offer.
    }
  }
  // On launch, and when the writer signs in.
  watch(signedIn, (yes) => yes && void checkUpdates(true), { immediate: true })

  /** Takes a newer version; one that asks for more permissions waits for the writer's yes. */
  async function update(id: string, agree = false) {
    const u = updates.value.find((x) => x.id === id)
    const p = installed.value.find((x) => x.manifest.id === id)
    if (!u || !p || p.held || !cloud) return
    const d = await cloud.api.listing(u.listing)
    const m = parseManifest(JSON.parse(d.text))
    if (!m.ok) return
    // The next version brings code: a store app stays on the one it has.
    if (store && holdsCode({ manifest: m.manifest, files: d.files ?? {} })) return
    const more = m.manifest.permissions.filter((x) => !p.manifest.permissions.includes(x))
    if (more.length && !agree) {
      updates.value = updates.value.map((x) => (x.id === id ? { ...x, morePermissions: true } : x))
      return more
    }
    await installListing({ id: u.listing, type: 'plugin' } as SkillListing)
    updates.value = updates.value.filter((x) => x.id !== id)
  }

  /**
   * Project copies older than the library's: they update only when the writer chooses (10.3),
   * since everyone on the project gets the new version.
   */
  const projectUpdates = computed(() =>
    inProject.value.flatMap((p) => {
      const lib = installed.value.find((x) => x.manifest.id === p.manifest.id)
      return lib && lib.manifest.version !== p.manifest.version
        ? [{ id: p.manifest.id, from: p.manifest.version, to: lib.manifest.version }]
        : []
    }),
  )
  async function updateProjectCopy(id: string) {
    if (installed.value.some((x) => x.manifest.id === id && x.held)) return
    await removeFromProject(id)
    await addToProject(id)
  }

  /** Submits a plugin the writer made to the gallery. */
  async function submit(id: string): Promise<GallerySubmitted | null> {
    const p = installed.value.find((x) => x.manifest.id === id)
    if (!p?.cloudId || !cloud) return null
    return cloud.api.submitPlugin(p.cloudId)
  }

  function notify(plugin: string, text: string) {
    const id = Date.now() + Math.random()
    messages.value = [...messages.value, { id, plugin, text }]
    setTimeout(() => (messages.value = messages.value.filter((m) => m.id !== id)), 6000)
  }

  // ---------------------------------------------------------------- running

  const running = shallowRef(new Map<string, { host: Host; close(): void; code: string }>())

  // ---------------------------------------------------------------- costs

  /** Shiro Cloud credits each plugin used this month, and the cap the writer set. */
  const usage = ref<Record<string, { month: string; credits: number; cap?: number }>>(
    (() => {
      try {
        return JSON.parse(globalThis.localStorage?.getItem(USAGE) ?? '{}') as Record<
          string,
          { month: string; credits: number; cap?: number }
        >
      } catch {
        return {}
      }
    })(),
  )
  watch(
    usage,
    (v) => {
      try {
        globalThis.localStorage?.setItem(USAGE, JSON.stringify(v))
      } catch {
        // As above.
      }
    },
    { deep: true },
  )
  const month = () => new Date().toISOString().slice(0, 7)
  function usedBy(id: string) {
    const u = usage.value[id]
    return u && u.month === month() ? u.credits : 0
  }
  function setCap(id: string, cap: number | null) {
    const u = usage.value[id] ?? { month: month(), credits: 0 }
    usage.value = {
      ...usage.value,
      [id]: { ...u, ...(cap === null ? { cap: undefined } : { cap }) },
    }
    // The cap holds for the whole account (plugins spec section 6.2).
    const cloudId = installed.value.find((p) => p.manifest.id === id)?.cloudId
    if (cloudId && signedIn.value) void cloud!.api.setPlugin(cloudId, { cap }).catch(() => {})
  }
  /** Sends a plugin's usage to the account, a few seconds after the last call. */
  const usageTimers = new Map<string, ReturnType<typeof setTimeout>>()
  function shareUsage(id: string) {
    const cloudId = installed.value.find((p) => p.manifest.id === id)?.cloudId
    if (!cloudId || !signedIn.value) return
    clearTimeout(usageTimers.get(id))
    usageTimers.set(
      id,
      setTimeout(() => {
        void cloud!.api
          .setPlugin(cloudId, { usage: { month: month(), credits: usedBy(id) } })
          .catch(() => {})
      }, 3000),
    )
  }
  /** Before a call that costs credits: refused once the plugin reached its cap. */
  function checkCap(m: PluginManifest) {
    const cap = usage.value[m.id]?.cap
    if (cap !== undefined && usedBy(m.id) >= cap)
      throw new Error(`${m.name} reached the cap of ${cap} credits this month`)
  }
  /** After: the writer sees the plugin's name and what it cost. */
  function charge(m: PluginManifest, credits: number) {
    if (!credits) return
    const u = usage.value[m.id]
    usage.value = {
      ...usage.value,
      [m.id]: {
        month: month(),
        credits: usedBy(m.id) + credits,
        ...(u?.cap !== undefined ? { cap: u.cap } : {}),
      },
    }
    notify(m.name, `${credits} credit${credits > 1 ? 's' : ''}`)
    shareUsage(m.id)
  }

  // ---------------------------------------------------------------- what plugins can call

  const askedBy = () => cloud?.state.account?.name || 'me'
  const book = () => {
    const b = shiro.book()
    if (!b) throw new Error('No project is open')
    return b
  }
  const entryInfo = (e: Entry): WorldEntryInfo => {
    const b = book()
    const fields: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(e.data))
      if (
        ![
          'id',
          'type',
          'name',
          'aliases',
          'include',
          'relations',
          'media',
          'locked',
          'created',
          'image_view',
          'cover_image',
          'cover_y',
          'ai_filled',
          // Which template made it, and what it offers to try in empty fields.
          'template',
          'suggestions',
        ].includes(k)
      )
        fields[k] = factAt(v, b.book).value
    return { id: e.id, name: e.name, kind: e.kind, aliases: e.aliases, fields, notes: e.body }
  }
  const PLUGIN_DATA = '.shiro/plugin-data'
  /** The last `storage.set` of each plugin, for the next one to wait on. */
  const storing = new Map<string, Promise<void>>()

  async function readData(id: string): Promise<Record<string, unknown>> {
    const fs = workspace.vault?.fs
    const f = `${PLUGIN_DATA}/${id}.json`
    if (!fs || !(await fs.exists(f))) return {}
    try {
      return JSON.parse(await fs.read(f)) as Record<string, unknown>
    } catch {
      return {}
    }
  }

  /** The last change a plugin wrote directly (the `fields` permission), with its Undo. */
  const written = ref<{ plugin: string; n: number; undo: () => Promise<void> } | null>(null)
  /** Draws a panel again, as when the book it shows changed. */
  function redrawPanel(key: string) {
    panelVersion.value = { ...panelVersion.value, [key]: Date.now() }
  }

  const services: HostServices = {
    async project() {
      const p = book().vault.project
      const b = book()
      const genre = bookOf(p, b.vault.series).genre
      const state = setupOf(p)
      const picked = new Set(Object.values(state?.answers ?? {}).flatMap(answerList))
      return {
        id: p.id,
        title: p.title,
        type: typeOf(p),
        language: p.language,
        words: b.vault.words,
        scenes: b.vault.scenes().length,
        ...(genre ? { genre } : {}),
        plotlines: plotlinesFor(p).map((x) => ({ name: x.name, color: x.color })),
        ...(state && typeof p.template === 'string'
          ? {
              setup: {
                template: p.template,
                answers: state.answers,
                promises: state.promises,
                // The tropes picked, as the book's language tells them.
                tropes: tropesFor(genre, langOf(p.language))
                  .filter((x) => picked.has(x.id))
                  .map((x) => ({
                    id: x.id,
                    name: x.label,
                    ...(x.description ? { description: x.description } : {}),
                    ...(x.expect ? { expect: x.expect } : {}),
                    ...(x.fresh ? { fresh: x.fresh } : {}),
                    cards: (x.beats ?? []).map((c) => ({
                      slot: `beat.${c.id}`,
                      name: c.name,
                      at: c.at,
                      promise: !!c.promise,
                    })),
                  })),
              },
            }
          : {}),
      }
    },
    async outline() {
      const b = book()
      const defs = fieldsOf(b.vault)
      return outline(b).map(({ synopsis, status, pov, ...r }) => {
        const meta = r.hidden ? {} : (b.vault.node(r.id)?.meta ?? {})
        const lanes = r.hidden ? [] : Object.keys(sceneBeats({ meta }))
        const values = Object.fromEntries(
          defs.filter((d) => meta[d.key] !== undefined).map((d) => [d.key, meta[d.key]]),
        )
        return {
          ...r,
          ...(synopsis ? { synopsis } : {}),
          ...(status ? { status } : {}),
          ...(pov ? { pov } : {}),
          ...(typeof meta.slot === 'string' ? { slot: meta.slot } : {}),
          ...(lanes.length ? { plotlines: lanes } : {}),
          ...(Object.keys(values).length ? { values } : {}),
        }
      })
    },
    async scene(id) {
      const b = book()
      const n = b.vault.node(id)
      if (!n || n.kind === 'folder') throw new Error(`No scene ${id}`)
      // A scene or note hidden from Shiro reads as empty for plugins too: no text, no front
      // matter (the synopsis is there), and the title the outline gives it.
      if (hiddenFromShiro(n))
        return {
          id,
          title: outline(b).find((r) => r.id === id)?.title ?? '',
          body: '',
          meta: {},
        }
      return { id, title: n.title, body: (await b.vault.readScene(id)).body, meta: { ...n.meta } }
    },
    async focus() {
      const f = shiro.focus
      const a = passes.active
      const pass = a ? { id: a.id, name: a.name, color: a.color } : null
      if (f.view === 'write')
        return {
          view: 'write',
          scene: f.scene,
          ...(f.selection ? { selection: f.selection } : {}),
          ...(f.cursorBefore ? { cursor: f.cursorBefore } : {}),
          mode: passes.mode,
          pass,
        }
      return {
        view: f.view === 'board' || f.view === 'world' || f.view === 'publish' ? f.view : 'none',
        pass,
      }
    },
    async passes() {
      const b = book()
      const s = passesSummary(b.vault, { hidden: (n) => hiddenFromShiro(n) })
      return {
        active: s.active,
        passes: s.passes.map((d) => ({
          id: d.id,
          name: d.name,
          color: d.color,
          state: d.state,
          checklist: d.checklist,
          progress: {
            total: d.progress.total,
            todo: d.progress.todo,
            doing: d.progress.doing,
            done: d.progress.done,
            skip: d.progress.skip,
          },
          scenes: scenesInPass(b.vault, d)
            .filter((n) => !hiddenFromShiro(n))
            .map((n) => n.id),
        })),
        scenes: s.scenes,
      }
    },
    async addTask(m, d) {
      const b = book()
      if (hiddenFromShiro(b.vault.node(d.scene))) throw new Error('The scene is hidden from Shiro')
      if (d.quote && !findAll(b.vault.bodyOf(d.scene), d.quote).length)
        throw new Error('The quote is not in the scene')
      if (d.pass && !passes.list.some((x) => x.id === d.pass))
        throw new Error(`No pass "${d.pass}"`)
      const [made] = await useCommentsStore().addShiro(
        [
          {
            scene: d.scene,
            quote: d.quote,
            note: d.text,
            task: { ...(d.pass ? { pass: d.pass } : {}), ...(d.due ? { due: d.due } : {}) },
          },
        ],
        { action: m.id, model: m.name, askedBy: askedBy(), author: m.name },
      )
      return made!.id
    },
    // Story data (docs/analysis 20.2): what queries, checks and views read, never hidden.
    query: async (q) => usePluginStoryStore().query(q),
    facts: async (o) => usePluginStoryStore().facts(o),
    findings: async (o) => usePluginStoryStore().findingsList(o),
    async marks(o) {
      const d = useStoryStore().data
      if (!d) return []
      return d.books
        .flatMap((b) => b.scenes)
        .filter((sc) => sc.meta.ai !== 'never' && (!o.scene || sc.id === o.scene))
        .flatMap((sc) =>
          marksIn(d.readings(sc.id))
            .filter((m) => !o.kind || m.kind === o.kind)
            .map((m) => ({ ...m, scene: sc.id })),
        )
    },
    async ledger(o) {
      const d = useStoryStore().data
      if (!d) return []
      return d.books
        .flatMap((b) => b.scenes)
        .filter((sc) => sc.meta.ai !== 'never' && (!o.scope || sc.id === o.scope))
        .flatMap((sc) => d.readings(sc.id).map((r) => ({ ...r, scope: sc.id })))
        .filter(
          (r) =>
            (!o.key || r.key === o.key) &&
            (!o.subject || r.subject === o.subject) &&
            (!o.by || r.by === o.by) &&
            (!o.state || r.state === o.state),
        )
    },
    async analysisStatus() {
      const a = useAnalysisStore()
      const on = new Set(a.running.map((x) => x.id))
      return {
        reading: a.reading,
        queue: { ...a.status },
        analyzers: a.list
          .filter((r) => r.action.run)
          .map((r) => ({
            id: r.action.id,
            on: on.has(r.action.id),
            ...(a.last[r.action.id] ? { last: { ...a.last[r.action.id] } } : {}),
          })),
      }
    },
    async runAnalysis(m, id, scope) {
      const a = useAnalysisStore()
      const own = a.list.find((r) => r.action.id === id && r.action.plugin === m.id && r.action.run)
      if (!own) throw new Error(`${m.name} has no analyzer ${id}`)
      if (!a.running.some((x) => x.id === id))
        throw new Error(
          `${id} does not read in this project: install the plugin here and turn it on`,
        )
      const v = workspace.vault
      if (!v) throw new Error('No project is open')
      let scenes: string[] | undefined
      if (scope) {
        const n = v.node(scope)
        if (!n) throw new Error(`No scene or chapter ${scope}`)
        scenes = n.kind === 'scene' ? [n.id] : v.scenes(n).map((s) => s.id)
      }
      if (scenes) scenes = scenes.filter((s) => !hiddenFromShiro(v.node(s)))
      a.readAgain([id], scenes)
    },
    async addReadings(m, list) {
      let n = 0
      for (const r of list) {
        const v = workspace.storyVaults().find((x) => !!x.node(r.scope))
        if (!v || hiddenFromShiro(v.node(r.scope))) continue
        const subject =
          r.subject && workspace.world?.get(r.subject)
            ? `entry:${r.subject}`
            : (r.subject ?? 'scene')
        const added = await v.readings.add(
          r.scope,
          [
            {
              by: `plugin:${m.id}`,
              subject,
              key: r.key.replace(/^fact:/, ''),
              value: r.value,
              ...(r.quote ? { quote: r.quote } : {}),
              ...(r.from ? { from: r.from } : {}),
              ...(r.until ? { until: r.until } : {}),
              state: 'found',
            },
          ],
          `plugin:${m.id}`,
        )
        n += added.length
      }
      return n
    },
    async addMark(m, mark) {
      const v = workspace.storyVaults().find((x) => !!x.node(mark.scene))
      if (!v || hiddenFromShiro(v.node(mark.scene))) throw new Error(`No scene ${mark.scene}`)
      await v.readings.add(
        mark.scene,
        [
          {
            by: `plugin:${m.id}`,
            subject: 'passage',
            key: mark.kind,
            quote: mark.quote,
            state: 'found',
          },
        ],
        `plugin:${m.id}`,
      )
    },
    async worldList(kind) {
      return visibleEntries(book())
        .filter((e) => !kind || e.kind === kind)
        .map(entryInfo)
    },
    async worldEntry(id) {
      const e = visibleEntries(book()).find((x) => x.id === id || x.name === id)
      if (!e) throw new Error(`No entry ${id}`)
      return entryInfo(e)
    },
    async worldPropose(_m, changes) {
      const scan = useWorldScanStore()
      const raw = {
        proposals: changes.map((c) => ({
          name: c.entry,
          kind: c.kind ?? '',
          fields: [{ key: c.field, value: c.value }],
          scene: c.scene,
          quote: c.quote,
        })),
      }
      const found = checkScan(book(), scan.file, raw as Parameters<typeof checkScan>[2])
      await scan.addProposals(found)
      return found.length
    },
    async comments(scene) {
      const list = useCommentsStore()
      return list.list
        .filter((c) => !list.isPrivate(c) && (!scene || c.doc === scene))
        .map((c) => ({
          id: c.id,
          scene: c.doc,
          // The quote is the scene's own text: none from a scene hidden from Shiro.
          quote: hiddenFromShiro(book().vault.node(c.doc)) ? '' : c.quote,
          text: c.text,
          author: c.author,
          resolved: !!c.resolved,
          replies: (c.replies ?? []).map((r) => ({ author: r.author, text: r.text })),
          ...(c.task ? { task: { pass: c.task.pass, due: c.task.due } } : {}),
        }))
    },
    async addComment(m, d) {
      const b = book()
      if (hiddenFromShiro(b.vault.node(d.scene))) throw new Error('The scene is hidden from Shiro')
      if (d.quote && !findAll(b.vault.bodyOf(d.scene), d.quote).length)
        throw new Error('The quote is not in the scene')
      const [made] = await useCommentsStore().addShiro(
        [{ scene: d.scene, quote: d.quote, note: d.text }],
        { action: m.id, model: m.name, askedBy: askedBy(), author: m.name },
      )
      return made!.id
    },
    async suggest(plugin, changes) {
      const id = await proposeFrom(book(), plugin.name, changes)
      await agents.refresh()
      return id
    },
    async insert(m, s) {
      const b = book()
      const n = b.vault.node(s.scene)
      if (!n || n.kind === 'folder') throw new Error(`No scene ${s.scene}`)
      const body = b.vault.bodyOf(n.id)
      let at = body.trimEnd().length
      if (s.after) {
        const hit = findOne(body, s.after)
        if (!hit.ok) throw new Error(hit.error)
        at = hit.match.to
      }
      const sep = !body.trim() ? '' : s.after ? ' ' : '\n\n'
      const op = { ...insertOp(n, body, at, `${sep}${s.text}`), origin: 'plugin' as const }
      const id = await proposeOps(b, m.name, [op])
      await agents.refresh()
      return id
    },
    async setFields(m, changes) {
      const v = workspace.vault
      if (!v) throw new Error('No project is open')
      // What each field held before, so one Undo puts all of them back.
      const before = new Map<string, Record<string, unknown>>()
      const after = new Map<string, Record<string, unknown>>()
      for (const c of changes) {
        const n = v.node(c.scene)
        if (!n || n.kind !== 'scene') throw new Error(`No scene ${c.scene}`)
        before.set(c.scene, { ...before.get(c.scene), [c.field]: n.meta[c.field] })
        after.set(c.scene, { ...after.get(c.scene), [c.field]: c.value ?? undefined })
      }
      await v.history.batch({ what: 'plugin', label: m.name, source: 'plugin' }, async () => {
        for (const [scene, patch] of after) await v.updateMeta(scene, patch)
      })
      workspace.touch()
      written.value = {
        plugin: m.name,
        n: after.size,
        undo: async () => {
          for (const [scene, patch] of before) if (v.node(scene)) await v.updateMeta(scene, patch)
          workspace.touch()
          written.value = null
        },
      }
    },
    async addScene(m, s) {
      const v = workspace.vault
      if (!v) throw new Error('No project is open')
      const prev = s.after ? v.node(s.after) : null
      const first = v.scenes()[0]
      const parent =
        (prev ? v.parentOf(prev.id) : first ? v.parentOf(first.id) : null) ?? v.manuscript
      const index = prev ? parent.children.indexOf(prev) + 1 : first ? 0 : undefined
      const fields = Object.fromEntries(
        Object.entries(s.fields ?? {}).filter(([, x]) => x !== null && x !== undefined),
      )
      const node = await v.history.batch(
        { what: 'plugin', label: m.name, source: 'plugin' },
        async () => {
          const made = await v.createScene(parent.id, s.title, index)
          await v.updateMeta(made.id, {
            ...(s.synopsis ? { synopsis: s.synopsis } : {}),
            ...fields,
          })
          return made
        },
      )
      workspace.touch()
      written.value = {
        plugin: m.name,
        n: 1,
        undo: async () => {
          if (v.node(node.id)) await v.trash(node.id)
          workspace.touch()
          written.value = null
        },
      }
      return node.id
    },
    structure: async () => useStructuresStore().view(),
    closeCheck: async () => useStructuresStore().closeCheck(),
    async fields(m, s) {
      const op = fieldsOp(book(), s.scene, s.values)
      if (!op) throw new Error('No field to fill')
      const id = await proposeOps(book(), m.name, [op])
      await agents.refresh()
      return id
    },
    async fetch(url, init) {
      const res = await doFetch(url, init)
      const headers: Record<string, string> = {}
      res.headers.forEach((v, k) => (headers[k] = v))
      return { status: res.status, headers, body: await res.text() }
    },
    async ai(prompt, opts) {
      // A plugin's call is its own action, in the category of its kind.
      const m = await ai.handle(
        useOfAction({ key: `${opts.plugin ?? 'plugin'}/ai`, kind: opts.kind ?? 'chat' }),
      )
      if (!m) throw new Error('No model is chosen for this')
      if (opts.plugin && m.route === 'cloud') checkCap(opts.plugin)
      const req = {
        system: opts.system ? [{ text: opts.system }] : [],
        messages: [{ role: 'user' as const, content: [{ type: 'text' as const, text: prompt }] }],
        maxTokens: 2000,
        ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
      }
      let text: string
      let used: { inputTokens: number; outputTokens: number }
      if (opts.schema) {
        const r = await structuredCall(m, req, { name: 'plugin', schema: opts.schema }, () => null)
        if (r.value === null) throw new Error('The model did not answer in the shape asked')
        text = JSON.stringify(r.value)
        used = r.usage
      } else {
        let streamed = ''
        const r = await complete(m.adapter, { model: m.id, ...req }, undefined, (d) => {
          streamed += d
          opts.onText?.(streamed)
        })
        text = r.text
        used = r.usage
      }
      if (opts.plugin && m.route === 'cloud')
        charge(opts.plugin, creditsFor(m.id, used.inputTokens, used.outputTokens))
      return text
    },
    async runAction(m, id, o) {
      const actions = useActionsStore()
      const a = actions.byKey(`${m.id}/${id}`)
      if (!a) throw new Error(`No action ${id} in ${m.name}`)
      const f = shiro.focus
      const place =
        f.view === 'write'
          ? { scene: f.scene, ...(f.selection ? { selection: f.selection } : {}) }
          : {}
      if (a.kind === 'analyze' || a.kind === 'chat')
        return actions.runAndDeliver(a, {
          place,
          ...(o.form ? { form: o.form } : {}),
          ...(o.guide ? { guide: o.guide } : {}),
        })
      const r = await actions.run(a, {
        place,
        ...(o.form ? { form: o.form } : {}),
        ...(o.guide ? { guide: o.guide } : {}),
      })
      return r && (r.kind === 'write' || r.kind === 'rewrite') ? r : null
    },
    async image(m, r) {
      const media = useMediaStore()
      const c = media.defaultChoice('image')
      if (!c) throw new Error('Add a Replicate key in Settings › Keys, or use Shiro Cloud')
      const ask = { prompt: r.prompt, shape: r.aspect ?? '16:9' }
      if (c.route === 'shiro') checkCap(m)
      const out = await media.run(c, ask)
      if (!out?.urls[0]) throw new Error('The image provider is not connected')
      if (c.route === 'shiro') charge(m, mediaCredits(c.model, { ...ask, model: c.model.id }))
      issued.add(out.urls[0])
      return { url: out.urls[0], mime: 'image/png' }
    },
    async video(m, r) {
      const media = useMediaStore()
      const c = media.defaultChoice('video')
      if (!c) throw new Error('Add a Replicate key in Settings › Keys, or use Shiro Cloud')
      const ask = { prompt: '', start: r.image, length: r.seconds ?? 5, shape: r.aspect ?? '16:9' }
      if (c.route === 'shiro') checkCap(m)
      const out = await media.run(c, ask)
      if (!out?.urls[0]) throw new Error('The video provider is not connected')
      if (c.route === 'shiro') charge(m, mediaCredits(c.model, { ...ask, model: c.model.id }))
      issued.add(out.urls[0])
      return { url: out.urls[0], mime: 'video/mp4' }
    },
    async storageGet(m, key) {
      return (await readData(m.id))[key]
    },
    storageSet(m, key, value) {
      // One write at a time per plugin: each reads the whole file and writes it back, so two
      // at once would each drop the other's key.
      const write = async () => {
        const fs = workspace.vault?.fs
        if (!fs) throw new Error('No project is open')
        const all = { ...(await readData(m.id)), [key]: value }
        const text = JSON.stringify(all)
        if (text.length > STORAGE_BYTES) throw new Error('A plugin keeps at most 1 MB')
        if (!(await fs.exists(PLUGIN_DATA))) await fs.mkdir(PLUGIN_DATA)
        await fs.write(`${PLUGIN_DATA}/${m.id}.json`, `${text}\n`)
      }
      const done = (storing.get(m.id) ?? Promise.resolve()).then(write, write)
      storing.set(m.id, done)
      return done
    },
    async notify(plugin, text) {
      notify(plugin.name, text)
    },
    approveHost(plugin, host) {
      // The writer approves each host once (plugins spec section 9); a no is asked again later.
      const key = `${plugin.id}:${host}`
      if (hostsApproved.value.includes(key)) return Promise.resolve(true)
      return new Promise<boolean>((resolve) => {
        // One question is on screen at a time. The others wait their turn: a question that
        // replaced another would leave the first plugin without an answer for good.
        const ask = () => {
          if (hostsApproved.value.includes(key)) {
            resolve(true)
            return void questions.shift()?.()
          }
          asking.value = {
            plugin: plugin.name,
            host,
            answer: (ok) => {
              asking.value = null
              if (ok) hostsApproved.value = [...hostsApproved.value, key]
              resolve(ok)
              questions.shift()?.()
            },
          }
        }
        if (asking.value) questions.push(ask)
        else ask()
      })
    },
    refreshPanel(plugin, panel) {
      panelVersion.value = { ...panelVersion.value, [`${plugin.id}/${panel}`]: Date.now() }
    },
    openPanel(plugin, panel) {
      openPanel(`${plugin.id}/${panel}`)
    },
    async postPanel(plugin, panel, raw) {
      const key = `${plugin.id}/${panel}`
      const data = await inlineMedia(raw)
      const n = {
        method: 'ui/notifications/tool-result',
        params: {
          content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data) }],
          ...(data !== null && typeof data === 'object' ? { structuredContent: data } : {}),
        },
      }
      // The last 20 messages: a panel opened later still gets the latest state.
      panelPosts.value = {
        ...panelPosts.value,
        [key]: [...(panelPosts.value[key] ?? []), n].slice(-20),
      }
    },
  }
  /** Bumped when a plugin asks for its panel to be drawn again. */
  const panelVersion = ref<Record<string, number>>({})
  /**
   * Images and clips Shiro made for plugins. HTML panels reach nothing outside their frame, so
   * these, and only these, go to a panel as `data:` URLs.
   */
  const issued = new Set<string>()
  const inlined = new Map<string, Promise<string>>()
  function dataUrl(url: string) {
    let p = inlined.get(url)
    if (!p) {
      p = (async () => {
        const res = await (backend.fetch ?? fetch)(url)
        const blob = await res.blob()
        return await new Promise<string>((resolve, reject) => {
          const r = new FileReader()
          r.onload = () => resolve(String(r.result))
          r.onerror = () => reject(r.error)
          r.readAsDataURL(blob)
        })
      })().catch(() => url)
      inlined.set(url, p)
    }
    return p
  }
  async function inlineMedia(v: unknown): Promise<unknown> {
    if (typeof v === 'string') return issued.has(v) ? dataUrl(v) : v
    if (Array.isArray(v)) return Promise.all(v.map(inlineMedia))
    if (v && typeof v === 'object')
      return Object.fromEntries(
        await Promise.all(
          Object.entries(v).map(async ([k, x]) => [k, await inlineMedia(x)] as const),
        ),
      )
    return v
  }

  /** What scripts sent their HTML panels, as MCP Apps notifications. */
  const panelPosts = ref<Record<string, { method: string; params: unknown }[]>>({})

  // ---------------------------------------------------------------- panels (spec section 7)

  /** Every panel of the plugins on in this project. */
  // Revision passes: contributions with `when` follow Write's posture and the active pass.
  const passes = usePassesStore()
  const here = computed(() => ({ mode: passes.mode, pass: passes.active?.id ?? null }))
  const on = (c: { when?: When }) => whenMatches(c.when, here.value)

  const panels = computed(() =>
    active.value.filter(scriptAllowed).flatMap((p) =>
      (p.manifest.contributes.panels ?? []).filter(on).map((c) => ({
        key: `${p.manifest.id}/${c.id}`,
        plugin: p.manifest,
        panel: c,
      })),
    ),
  )
  const panelOf = (key: string) => panels.value.find((x) => x.key === key)
  /** The open panel in each place: a side tab, a full view, a sheet, a dialog, a Board mode. */
  const opened = ref<Record<PanelLocation, string | null>>({
    side: null,
    view: null,
    sheet: null,
    dialog: null,
    board: null,
  })
  function openPanel(key: string) {
    const x = panelOf(key)
    if (!x) return
    opened.value = { ...opened.value, [x.panel.location]: key }
    if (x.panel.location === 'side') ui.openSection('plugin')
  }
  function closePanel(location: PanelLocation) {
    opened.value = { ...opened.value, [location]: null }
    if (location === 'side' && ui.sceneSection === 'plugin') ui.sceneSection = null
  }
  // The panel closed or moved on: a plugin's panel in it has closed.
  watch(
    () => ui.scenePage && ui.sceneSection === 'plugin',
    (on) => {
      if (!on && opened.value.side) opened.value = { ...opened.value, side: null }
    },
  )

  // ---------------------------------------------------------------- running

  /** Paused plugins: their worker failed too often; the writer turns them on again. */
  // Kept across launches: a plugin that failed stays paused until the writer resumes it.
  const PAUSED = 'shiro.plugins.paused'
  const paused = ref<string[]>(
    (() => {
      try {
        const v = JSON.parse(globalThis.localStorage?.getItem(PAUSED) ?? '[]') as string[]
        return Array.isArray(v) ? v : []
      } catch {
        return []
      }
    })(),
  )
  watch(paused, (v) => {
    try {
      globalThis.localStorage?.setItem(PAUSED, JSON.stringify(v))
    } catch {
      // As above.
    }
  })
  function start(p: InstalledPlugin, code: string) {
    const url = URL.createObjectURL(new Blob([sandboxScript(code)], { type: 'text/javascript' }))
    const worker = new Worker(url, { name: p.manifest.id })
    URL.revokeObjectURL(url)
    const host = markRaw(
      createPluginHost(p.manifest, worker, services, {
        onPaused: (reason) => {
          paused.value = [...new Set([...paused.value, p.manifest.id])]
          notify(p.manifest.name, reason)
        },
      }),
    )
    return {
      host,
      code,
      close: () => {
        host.stop()
        worker.terminate()
      },
    }
  }

  const wanted = computed(
    () =>
      new Map(
        active.value
          .filter(
            (p) => p.manifest.main && scriptAllowed(p) && !paused.value.includes(p.manifest.id),
          )
          .map((p) => [p.manifest.id, { p, code: p.files[p.manifest.main!] ?? '' }]),
      ),
  )
  /** Runs the plugins on in the open project, and stops the others. */
  function sync() {
    if (typeof Worker === 'undefined') return
    const want = wanted.value
    const next = new Map(running.value)
    for (const [id, r] of next)
      if (want.get(id)?.code !== r.code) {
        r.close()
        next.delete(id)
      }
    // The Structure board listens for nothing: it starts when first used.
    for (const [id, w] of want)
      if (!next.has(id) && w.code && !BUNDLED_IDS.has(id)) next.set(id, start(w.p, w.code))
    running.value = next
  }
  watch(
    () => [workspace.currentId, active.value, approved.value, paused.value] as const,
    () => sync(),
    { deep: true, immediate: true },
  )
  /** A plugin's worker, started again if it was stopped while idle. */
  async function hostOf(id: string): Promise<Host | null> {
    if (paused.value.includes(id)) return null
    let r = running.value.get(id)
    if (!r) {
      const w = wanted.value.get(id)
      if (!w || typeof Worker === 'undefined') return null
      r = start(w.p, w.code)
      running.value = new Map(running.value).set(id, r)
    }
    // A script that threw before it registered anything never becomes ready. The wait has an
    // end, and the call made next is the one that fails and counts toward the pause.
    await Promise.race([r.host.ready, new Promise((done) => setTimeout(done, CALL_TIMEOUT))])
    return r.host
  }
  // Workers idle for five minutes stop; they start again when something of theirs is used.
  const IDLE = 5 * 60_000
  if (typeof window !== 'undefined')
    setInterval(() => {
      const next = new Map(running.value)
      let changed = false
      for (const [id, r] of next)
        if (Date.now() - r.host.lastUsed > IDLE && !subscribes(id)) {
          r.close()
          next.delete(id)
          changed = true
        }
      if (changed) running.value = next
    }, 60_000)
  /** Plugins that listen for the writer's work keep running. */
  const subscribes = (id: string) => !!running.value.get(id)?.host.listens()

  /** Tells running plugins about the writer's work (`shiro.on`). */
  function emit(event: PluginEvent, data: unknown) {
    for (const r of running.value.values()) r.host.emit(event, data)
  }
  watch(
    () => (shiro.focus.view === 'write' ? shiro.focus.scene : null),
    (scene) => scene && emit('scene-opened', { scene }),
  )
  watch(
    () => (shiro.focus.view === 'write' ? shiro.focus.selection : undefined),
    (selection) =>
      selection &&
      shiro.focus.view === 'write' &&
      emit('selection', { scene: shiro.focus.scene, selection }),
  )
  // Story data, findings and the analysis queue (docs/analysis section 20.2). These watch other
  // stores that read this one, so they start once every store is set up, and only count what
  // changed while a plugin is running.
  void Promise.resolve().then(() => {
    const story = useStoryStore()
    const sig = (d: typeof story.data) => {
      if (!d) return { facts: new Set<string>(), fields: new Map<string, string>(), marks: 0 }
      const facts = new Set(
        factsOf(d).map((f) => JSON.stringify([f.subject, f.type, f.value, f.from, f.until])),
      )
      const scenes = lookups(d).scenes
      const fields = new Map(scenes.map((s) => [s.id, JSON.stringify(s.meta)]))
      const marks = scenes.reduce((n, s) => n + marksIn(d.readings(s.id)).length, 0)
      return { facts, fields, marks }
    }
    let before: ReturnType<typeof sig> | null = null
    watch(
      () => story.data,
      (d) => {
        if (!running.value.size) return void (before = null)
        const now = sig(d)
        if (before) {
          const b = before
          const facts =
            [...now.facts].filter((k) => !b.facts.has(k)).length +
            [...b.facts].filter((k) => !now.facts.has(k)).length
          const fields = [...now.fields].filter(([id, m]) => b.fields.get(id) !== m).length
          const marks = Math.abs(now.marks - b.marks)
          if (facts || fields || marks) emit('data-changed', { facts, fields, marks })
        }
        before = now
      },
      { immediate: true },
    )
    watch(
      () =>
        story.findings
          .filter((f) => !f.passages.some((x) => hiddenFromShiro(workspace.vault?.node(x.scene))))
          .map((f) => f.id),
      (now, old) => {
        const was = new Set(old ?? [])
        const is = new Set(now)
        const added = now.filter((id) => !was.has(id))
        const removed = [...was].filter((id) => !is.has(id))
        if (old && (added.length || removed.length)) emit('findings-changed', { added, removed })
      },
    )
    watch(
      () => useAnalysisStore().finished,
      (list) => {
        for (const x of list)
          emit('analysis-done', {
            analyzer: x.analyzer,
            scope: { scene: x.scene },
            written: x.written,
          })
      },
    )
  })
  // The scene the editor saved, only from the editor (docs/analysis section 20.3).
  watch(
    () => workspace.saved,
    (s) => s && emit('scene-saved', { scene: s.scene }),
  )
  // Every change on the bus, from any source; what is hidden from Shiro never reaches a plugin.
  let unbus: (() => void) | null = null
  watch(
    () => workspace.vault,
    (v) => {
      unbus?.()
      unbus = null
      if (!v) return
      unbus = v.changes.on((c) => {
        const scenes = c.scenes.filter((id) => !hiddenFromShiro(v.node(id)))
        if (scenes.length) emit('scene-changed', { scenes, origin: c.origin, text: c.text })
        const w = workspace.world
        const entries = c.entries.filter((id) => w?.get(id)?.include !== 'never')
        if (entries.length) emit('entry-changed', { entries, origin: c.origin })
      })
    },
    { immediate: true },
  )
  watch(
    () => passes.mode,
    (mode) => emit('mode-changed', { mode }),
  )
  watch(
    () => passes.active?.id ?? null,
    (pass) => emit('pass-changed', { pass }),
  )
  // A panel that `when` now hides closes.
  watch(panels, (list) => {
    for (const loc of Object.keys(opened.value) as PanelLocation[]) {
      const key = opened.value[loc]
      if (key && !list.some((x) => x.key === key)) closePanel(loc)
    }
  })

  /** Plugin contributions, from their manifests: a stopped plugin starts when one is used. */
  const ready = ref(0)
  watch(running, (r) => {
    for (const x of r.values()) void x.host.ready.then(() => ready.value++)
  })
  const scripted = computed(() => [...wanted.value.values()].map((w) => w.p.manifest))
  const contributions = computed(() => {
    void ready.value
    const out: {
      plugin: PluginManifest
      kind: 'command' | 'exporter'
      id: string
      title: string
      titleFr?: string
      run(): Promise<void>
    }[] = []
    for (const m of scripted.value) {
      for (const c of (m.contributes.commands ?? []).filter(on))
        out.push({
          plugin: m,
          kind: 'command',
          ...c,
          run: () => runContribution(m, 'command', c.id),
        })
      for (const x of m.contributes.exporters ?? [])
        out.push({
          plugin: m,
          kind: 'exporter',
          id: x.id,
          title: x.title,
          ...(x.titleFr ? { titleFr: x.titleFr } : {}),
          run: () => runContribution(m, 'exporter', x.id),
        })
    }
    return out
  })

  async function runContribution(m: PluginManifest, kind: 'command' | 'exporter', id: string) {
    try {
      const host = await hostOf(m.id)
      if (!host) throw new Error(`${m.name} is not running`)
      if (kind === 'command') return await host.runCommand(id)
      const x = m.contributes.exporters!.find((e) => e.id === id)!
      const r = await host.runExporter(id)
      const data = typeof r.data === 'string' ? new TextEncoder().encode(r.data) : r.data
      const name = `${workspace.vault?.project.title ?? 'Export'}.${x.extension}`
      if (backend.saveFile) await backend.saveFile(name, data)
      else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([data as BlobPart], { type: x.mime }))
        a.download = name
        a.click()
        URL.revokeObjectURL(a.href)
      }
    } catch (e) {
      notify(m.name, (e as Error).message)
    }
  }

  /** Reads a file the writer picks and hands it to a plugin's importer; scenes wait as a proposal. */
  function importWith(x: (typeof importers.value)[number]) {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = x.extensions.map((e) => `.${e}`).join(',')
    input.onchange = async () => {
      const f = input.files?.[0]
      if (!f) return
      try {
        await x.run({ name: f.name, text: await f.text() })
        ui.shiroOpen = true
      } catch (e) {
        notify(x.plugin.name, (e as Error).message)
      }
    }
    input.click()
  }

  /** Analyzers for the Analyze menu: each returns comments, saved as the plugin's. */
  const analyzers = computed(() =>
    scripted.value.flatMap((m) =>
      (m.contributes.analyzers ?? []).filter(on).map((a) => ({
        plugin: m,
        id: a.id,
        title: a.title,
        ...(a.titleFr ? { titleFr: a.titleFr } : {}),
        async run(place: { scene?: string; chapter?: string }) {
          const host = await hostOf(m.id)
          if (!host) return 0
          const found = await host.runAnalyzer(a.id, place)
          const b = book()
          const kept = found.filter(
            (c) =>
              b.vault.node(c.scene) &&
              (!c.quote || findAll(b.vault.bodyOf(c.scene), c.quote).length),
          )
          await useCommentsStore().addShiro(kept, {
            action: `${m.id}/${a.id}`,
            model: m.name,
            askedBy: askedBy(),
            author: m.name,
          })
          return kept.length
        },
      })),
    ),
  )

  /** Grammar and style checkers of the plugins on here (plugins spec section 6.5). */
  const checkers = computed(() =>
    scripted.value.flatMap((m) =>
      (m.contributes.checkers ?? []).filter(on).map((checker) => ({ plugin: m, checker })),
    ),
  )

  /** Importers for Import: each reads a file and proposes scenes and entries. */
  const importers = computed(() =>
    scripted.value.flatMap((m) =>
      (m.contributes.importers ?? []).map((x) => ({
        plugin: m,
        ...x,
        /** `apply`: a new project made from the file takes the scenes at once. */
        async run(file: ImportFile, o: { apply?: boolean } = {}) {
          const host = await hostOf(m.id)
          if (!host) throw new Error(`${m.name} is not running`)
          const r = await host.runImporter(x.id, file)
          const b = book()
          const ops: Op[] = []
          for (const sc of r.scenes.slice(0, 500))
            ops.push({
              kind: 'create-scene',
              scene: '',
              title: sc.title,
              parent: b.vault.manuscript.id,
              body: sc.body,
            })
          for (const e of (r.entries ?? []).slice(0, 500))
            ops.push({
              kind: 'entry',
              entry: '',
              name: e.name,
              before: null,
              after: { data: { type: e.kind, ...(e.fields ?? {}) }, body: e.notes ?? '' },
            })
          if (!ops.length) throw new Error(`${m.name} found nothing to import`)
          if (o.apply) {
            const cs = newChangeSet(`${m.name}: ${file.name}`, m.name)
            cs.source = 'plugin'
            for (const op of ops) {
              cs.ops.push(op)
              cs.opState.push('waiting')
            }
            await applyAll(b, cs)
            workspace.touch()
            return r.scenes.length
          }
          await proposeOps(b, m.name, ops, `${m.name}: ${file.name}`)
          await agents.refresh()
          return r.scenes.length
        },
      })),
    ),
  )

  /**
   * Importers of the library's plugins, for the Import dialog on Home (plugins spec 11.2): they
   * make a new project from a file.
   */
  const libraryImporters = computed(() =>
    installed.value
      .filter(
        (p) =>
          p.enabled &&
          !p.held &&
          !p.blocked &&
          p.manifest.main &&
          !(ai.disabled && usesAi(p.manifest)),
      )
      .flatMap((p) =>
        (p.manifest.contributes.importers ?? []).map((x) => ({ plugin: p.manifest, ...x })),
      ),
  )
  /** A new project from a file, through a plugin's importer: made, opened, then filled. */
  async function importAsProject(
    plugin: string,
    importer: string,
    file: ImportFile,
    o: { title: string; language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' },
  ): Promise<string | null> {
    const id = await workspace.create({ title: o.title, type: 'novel', language: o.language })
    if (!id) return null
    await workspace.open(id)
    // The plugin is on in the new project once it opens; its worker starts on first use.
    for (let i = 0; i < 50 && !importers.value.some((x) => x.plugin.id === plugin); i++)
      await new Promise((r) => setTimeout(r, 20))
    const x = importers.value.find((y) => y.plugin.id === plugin && y.id === importer)
    if (!x) throw new Error('The plugin is not on')
    await x.run(file, { apply: true })
    return id
  }

  /** Every variable of the plugins on here, for the chat's read tool (plugins spec 6.4). */
  async function allVariables() {
    const out: { plugin: string; id: string; title: string; text: string }[] = []
    for (const m of scripted.value)
      for (const v of m.contributes.variables ?? []) {
        const host = await hostOf(m.id)
        if (!host) continue
        out.push({
          plugin: m.name,
          id: v.id,
          title: v.title,
          text: await host.variable(v.id).catch(() => ''),
        })
      }
    return out
  }

  /** A plugin's variables, as text for its actions (`{{plugin.<id>}}`). */
  async function variablesFor(pluginId: string): Promise<Record<string, string>> {
    const m = scripted.value.find((x) => x.id === pluginId)
    const host = m ? await hostOf(m.id) : null
    if (!m || !host) return {}
    const out: Record<string, string> = {}
    for (const v of m.contributes.variables ?? [])
      out[v.id] = await host.variable(v.id).catch(() => '')
    return out
  }

  /** Tools and variables for the chat agent (plugins spec sections 6.3 and 6.4). */
  function chatTools(): ExtraTool[] {
    const name = (m: PluginManifest, id: string) =>
      `${m.id.split('.').pop()}_${id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)
    return scripted.value.flatMap((m) => [
      ...(m.contributes.tools ?? []).filter(on).map((t) => ({
        spec: {
          name: name(m, t.id),
          description: `${t.description} (from the plugin ${m.name})`,
          parameters: t.input ?? { type: 'object', properties: { input: { type: 'string' } } },
        },
        source: m.name,
        // A plugin's changes are proposals, so its tools follow the mode without asking.
        readOnly: true,
        async run(input: unknown) {
          const host = await hostOf(m.id)
          if (!host) throw new Error(`${m.name} is not running`)
          const r = await host.runTool(t.id, input)
          return typeof r === 'string' ? r : JSON.stringify(r)
        },
      })),
      ...(m.contributes.variables ?? []).map((v) => ({
        spec: {
          name: name(m, v.id),
          description: `Reads ${v.title} from the plugin ${m.name}.`,
          parameters: { type: 'object', properties: {} },
        },
        source: m.name,
        readOnly: true,
        async run() {
          const host = await hostOf(m.id)
          if (!host) throw new Error(`${m.name} is not running`)
          return host.variable(v.id)
        },
      })),
    ])
  }

  function resume(id: string) {
    paused.value = paused.value.filter((x) => x !== id)
  }

  return {
    /** Whether Shiro made this image or clip for a plugin: the only web addresses a panel shows. */
    mediaIssued: (url: string) => issued.has(url),
    installed,
    saveLibraryTemplate,
    saveProjectTemplate,
    changeTemplates,
    follow,
    myTemplatePlugins,
    author,
    inProject,
    active,
    busy,
    error,
    clash,
    messages,
    asking,
    contributions,
    analyzers,
    checkers,
    builtins,
    importers,
    chatTools,
    hostOf,
    /** Moves when a running plugin has said what it registered. */
    ready,
    panelVersion,
    redrawPanel,
    written,
    projectUpdates,
    importWith,
    libraryImporters,
    importAsProject,
    saveMyActions,
    updateProjectCopy,
    panelPosts,
    panels,
    panelOf,
    opened,
    openPanel,
    closePanel,
    inlineMedia,
    paused,
    resume,
    usedBy,
    setCap,
    usage,
    actions: pluginActions,
    skills: pluginSkills,
    variablesFor,
    allVariables,
    preview,
    install,
    installAsk,
    installFromOutside,
    packageFromFiles,
    remove,
    setEnabled,
    setInProject,
    activeHere,
    addToProject,
    removeFromProject,
    approve,
    scriptAllowed,
    listings,
    galleryError,
    browse,
    installListing,
    updates,
    checkUpdates,
    update,
    submit,
    syncLibrary,
  }
})

async function readTree(fs: VaultFs, dir: string, prefix = ''): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const e of await fs.list(dir)) {
    const p = prefix ? `${prefix}/${e.name}` : e.name
    if (e.kind === 'dir') Object.assign(out, await readTree(fs, `${dir}/${e.name}`, p))
    else out[p] = await fs.read(`${dir}/${e.name}`)
  }
  return out
}

async function removeTree(fs: VaultFs, dir: string) {
  if (!(await fs.exists(dir))) return
  for (const e of await fs.list(dir)) {
    if (e.kind === 'dir') await removeTree(fs, `${dir}/${e.name}`)
    else await fs.remove(`${dir}/${e.name}`)
  }
  await fs.remove(dir).catch(() => {})
}
