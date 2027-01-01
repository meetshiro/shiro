import { langOf } from '@shiro/core'
import {
  defaultSeries,
  dropWorld,
  liftWorld,
  newId,
  parseSeriesFile,
  SERIES_FILE,
  typeOf,
  Vault,
  writeSeriesFile,
  type BookSource,
  type GroupItem,
  type SeriesFile,
} from '@shiro/core'
import type { Backend, Backups, GroupInfo } from '../backend/types'
import type { Cloud } from './cloud'

/**
 * Local projects and cloud projects side by side (desktop), or cloud projects alone (web and
 * phone, with `base` null). Calls about a cloud project go to the cloud; the rest to the device.
 */
export function withCloud(base: Backend | null, cloud: Cloud): Backend {
  const local = (id: string) => (cloud.isCloud(id) ? null : base)

  // ---------------------------------------------------------------- series on Shiro Cloud

  /** Which cloud series each opened series document is, to find it again from its GroupInfo. */
  const seriesOfFs = new WeakMap<object, string>()

  /** A cloud series as Home and the workspace see a series folder (docs/series/cloud.md). */
  async function cloudGroup(sid: string, title: string): Promise<GroupInfo> {
    const fs = await cloud.fs(sid)
    seriesOfFs.set(fs, sid)
    const books = cloud.seriesBooks(sid)
    const read = parseSeriesFile(await fs.read(SERIES_FILE).catch(() => ''))
    const file: SeriesFile = read ?? { ...defaultSeries(title), id: sid }
    const byProject = new Map(file.items.map((i) => [i.project, i]))
    return {
      fs,
      file,
      members: books.map((b) => {
        const item = byProject.get(b.id)
        return { id: b.id, folder: item?.folder ?? b.title, title: b.title, kind: 'book' as const }
      }),
    }
  }

  /** Adds a book to the series' file, under a folder name the series does not use yet. */
  async function addItem(group: GroupInfo, item: GroupItem) {
    const file = parseSeriesFile(await group.fs.read(SERIES_FILE).catch(() => '')) ?? group.file
    const used = new Set(file.items.map((i) => i.folder))
    let folder = item.folder
    for (let n = 2; used.has(folder); n++) folder = `${item.folder} ${n}`
    await writeSeriesFile(group.fs, { ...file, items: [...file.items, { ...item, folder }] })
  }

  /** The cloud series a GroupInfo stands for, or null for a folder on this device. */
  const cloudSeriesOf = (group: GroupInfo) => seriesOfFs.get(group.fs) ?? null

  // The web and phones offer no Offline mode (stores/account): one left on from before would keep
  // them from syncing with no switch to end it.
  if (!base && cloud.state.offlineMode) cloud.setOfflineMode(false)
  return {
    kind: base?.kind ?? 'web',
    demo: base?.demo,
    cloudOnly: !base,
    cloud,
    secrets: base?.secrets,
    hardware: base?.hardware?.bind(base),
    local: base?.local,
    fetch: base?.fetch,
    getPage: base?.getPage?.bind(base),
    localApi: base?.localApi,
    mcpProcess: base?.mcpProcess,
    oauth: base?.oauth,
    appData: base?.appData,
    speech: base?.speech,
    dictation: base?.dictation,
    shared: base?.shared,
    captureLinks: base?.captureLinks,
    widgets: base?.widgets,
    native: base?.native,
    handoff: base?.handoff?.bind(base),
    panelUrl: base?.panelUrl?.bind(base),
    openExternal: base?.openExternal?.bind(base),
    signInHere: base?.signInHere?.bind(base),
    humanCheck: base?.humanCheck?.bind(base),
    sourceKnown: base?.sourceKnown,
    reveal: base?.reveal?.bind(base),
    openWindow: base?.openWindow?.bind(base),
    closeWindow: base?.closeWindow?.bind(base),
    desk: base?.desk,
    store: base?.store,
    appStore: base?.appStore,
    noEncryptedBooks: base?.noEncryptedBooks,
    opensOffline: base?.opensOffline,
    storeUrl: base?.storeUrl,
    updates: base?.updates,
    pickImport: base?.pickImport?.bind(base),
    saveFile: base?.saveFile?.bind(base),
    saveFolder: base?.saveFolder?.bind(base),
    keepAwake: base?.keepAwake?.bind(base),
    notify: base?.notify?.bind(base),
    openFolder: base?.openFolder?.bind(base),
    newProjectLocation: base?.newProjectLocation?.bind(base),
    pickNewProjectLocation: base?.pickNewProjectLocation?.bind(base),
    async list() {
      const [mine, theirs] = await Promise.all([base?.list() ?? [], cloud.projects()])
      return [...mine, ...theirs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    },
    fs: (id) => local(id)?.fs(id) ?? cloud.fs(id),
    async create(opts) {
      if (base && opts.storage !== 'cloud') return base.create(opts)
      const id = await cloud.create({ ...opts, type: opts.type ?? typeOf(opts.book ?? {}) })
      const fs = await cloud.fs(id)
      if (opts.fill) await opts.fill(fs)
      else await Vault.create(fs, opts)
      return id
    },
    touch: async (id) => local(id)?.touch?.(id),
    // Cloud projects report what other devices and co-authors change (docs/analysis 10.1).
    async watch(id, cb) {
      if (cloud.isCloud(id)) {
        await cloud.fs(id)
        return cloud.watch(id, (c) => cb(c.paths, { sync: true, typed: c.typed }))
      }
      return (await base?.watch?.(id, cb)) ?? (() => {})
    },
    location: (id) => local(id)?.location?.(id),
    async groups(id) {
      if (!cloud.isCloud(id)) return (await base?.groups?.(id)) ?? []
      const s = cloud.seriesOf(id)
      return s ? [await cloudGroup(s.id, s.title)] : []
    },
    // A series is all on this device or all on Shiro Cloud (docs/series/cloud.md 3): a cloud book
    // starts or joins a cloud series, a book on this device a folder.
    async startSeries(id, name) {
      if (!cloud.isCloud(id)) {
        if (!base?.startSeries) throw new Error('Series are not available here')
        return base.startSeries(id, name)
      }
      if (cloud.isE2E(id)) throw new Error('An encrypted book joins no series yet')
      const book = await cloud.fs(id)
      const project = JSON.parse(await book.read('.shiro/project.json')) as BookSource & {
        title: string
        language?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
      }
      const sid = await cloud.createSeries({
        title: name,
        type: typeOf(project),
        language: langOf(project.language),
      })
      const fs = await cloud.fs(sid)
      await writeSeriesFile(fs, {
        ...defaultSeries(name),
        id: newId(),
        items: [{ folder: project.title, title: project.title, kind: 'book', project: id }],
      })
      // The World goes up to the series, copied before it leaves the book.
      await liftWorld(book, fs)
      await cloud.setSeries(id, { id: sid, index: 1 })
      return id
    },
    async joinSeries(group, id, folder) {
      const sid = cloudSeriesOf(group)
      if (!sid) {
        if (cloud.isCloud(id)) throw new Error('Move the series to Shiro Cloud first')
        if (!base?.joinSeries) throw new Error('Series are not available here')
        return base.joinSeries(group, id, folder)
      }
      if (!cloud.isCloud(id)) throw new Error('Move the book to Shiro Cloud first')
      if (cloud.isE2E(id)) throw new Error('An encrypted book joins no series yet')
      if (cloud.seriesOf(id)) throw new Error('This book is already in a series')
      const book = await cloud.fs(id)
      const project = JSON.parse(await book.read('.shiro/project.json')) as { title: string }
      await addItem(group, { folder, title: project.title, kind: 'book', project: id })
      await cloud.setSeries(id, { id: sid })
      // Merged into the series before (workspace.joinSeries): the book's own World goes.
      await dropWorld(book)
      return id
    },
    async addBook(group, opts) {
      const sid = cloudSeriesOf(group)
      if (!sid) {
        if (!base?.addBook) throw new Error('Series are not available here')
        return base.addBook(group, opts)
      }
      const id = await cloud.create({
        title: opts.title,
        type: opts.type ?? typeOf(opts.book ?? {}),
        language: opts.language,
      })
      const fs = await cloud.fs(id)
      if (opts.fill) await opts.fill(fs)
      else await Vault.create(fs, opts)
      await addItem(group, { folder: opts.title, title: opts.title, kind: 'book', project: id })
      await cloud.setSeries(id, { id: sid })
      return id
    },
    forget: base?.forget?.bind(base),
    // Cloud projects keep their own history; only projects on this device are backed up here.
    // The rest of the calls reach the device's own backups through the prototype.
    backups:
      base?.backups &&
      Object.assign(Object.create(base.backups) as Backups, {
        opened: (id: string) => local(id)?.backups?.opened(id),
        closed: (id: string) => local(id)?.backups?.closed(id),
      }),
  }
}
