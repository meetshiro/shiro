import {
  KINDLE_BY_EMAIL,
  SEND_TO_KINDLE_URL,
  BOOK_FORMATS,
  type BookFormat,
  ALL_SPELLINGS,
  authorOf,
  compileFile,
  defaultSpelling,
  diffText,
  languageOf,
  PRESETS,
  PROJECT_TYPES,
  projectSettings,
  readOwn,
  readPublish,
  spellingsFor,
  dayRun,
  rhythmOf,
  weeksInARow,
  LIBRARY_KINDS,
  type LibraryKind,
  type LibraryResult,
  type Goals,
  type PresetId,
  type ProjectType,
  type PublishInfo,
  type Spelling,
} from '@shiro/core'
import { z } from 'zod'
import { isHidden, type Book } from '../agent/book'
import { agentCard } from './skills-ext'
import { focusResult } from './where'
import { EXPORT_DESCRIPTION, exportSchema, runExport } from '../agent/export'
import {
  describeProposal,
  listProposals,
  loadProposal,
  readSettled,
  withdrawProposal,
} from './proposals'
import {
  appTool,
  done,
  failed,
  json,
  needsConfirmation,
  writes,
  type AppEnv,
  type AppTool,
  type McpResult,
} from './registry'

const findScene = (b: Book, ref: string) =>
  b.vault.scenes().find((s) => !isHidden(b, s.id) && (s.id === ref || s.title === ref))

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------------------------------------------------------------- project

const project = appTool({
  name: 'project',
  description:
    'The open project and the account’s others. card: title, type, language and spelling, size, cast, style sheet. list, open, create. search: every project at once (query; mode text or meaning; projects, kind, limit), hits grouped by project with the ids the other tools take; the writer’s editor stays where it is. rename: the open book’s title. settings: its language and spelling. duplicate, delete (to Recently deleted, 30 days; needs confirmed), deleted (the list), restore. focus: where the writer is in Shiro now (the book they have open, the lens, the scene or page, the selection); the book they have open is the one they mean unless they name another.',
  schema: z.object({
    action: z.enum([
      'card',
      'list',
      'open',
      'create',
      'rename',
      'settings',
      'duplicate',
      'delete',
      'deleted',
      'restore',
      'focus',
      'search',
    ]),
    id: z
      .string()
      .optional()
      .describe('open, duplicate, delete, restore: the project’s id (from list or deleted).'),
    title: z.string().optional().describe('create, rename: the title; duplicate: the copy’s.'),
    type: z.enum(PROJECT_TYPES as unknown as [ProjectType, ...ProjectType[]]).optional(),
    language: z.enum(['en', 'fr']).optional(),
    spelling: z
      .enum(ALL_SPELLINGS as [Spelling, ...Spelling[]])
      .optional()
      .describe(
        'The spelling the spellchecker and Shiro follow, as a language tag with its region. Default: the language’s first (en-US, fr-FR).',
      ),
    format: z
      .enum(BOOK_FORMATS as unknown as [BookFormat, ...BookFormat[]])
      .optional()
      .describe(
        'create: what the book is written as. Default prose; screenplay and stage-play scenes are Fountain.',
      ),
    confirmed: z.boolean().optional().describe('delete: set after the writer said yes.'),
    query: z
      .string()
      .optional()
      .describe('search: the words, as written (text), or a description of the passage (meaning).'),
    mode: z
      .enum(['text', 'meaning'])
      .optional()
      .describe(
        'search: text (default) finds the words as written; meaning ranks passages by what they say, with each book’s index where it allows it, else by words.',
      ),
    projects: z
      .array(z.string())
      .optional()
      .describe('search: project ids (from list); every project when absent.'),
    kind: z
      .enum(LIBRARY_KINDS as unknown as [LibraryKind, ...LibraryKind[]])
      .optional()
      .describe('search: scene, note, entry (World or Research) or inbox; every kind when absent.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe('search: hits per project, default 10.'),
  }),
  async run(i, env) {
    const { host } = env
    const life = host.lifecycle
    switch (i.action) {
      case 'search': {
        if (!host.searchProjects) return failed('This server works on one project.')
        const query = i.query?.trim()
        if (!query) return failed('Give the query.')
        const r = await host.searchProjects({
          query,
          ...(i.mode ? { mode: i.mode } : {}),
          ...(i.projects?.length ? { projects: i.projects } : {}),
          ...(i.kind ? { kind: i.kind } : {}),
          limit: i.limit ?? 10,
        })
        return json(r, searchText(query, r))
      }
      case 'card':
        return done(await agentCard(host))
      case 'list': {
        if (!host.projects) return done(await agentCard(host))
        const list = await host.projects()
        return json(
          list,
          list.map((p) => `${p.title} [${p.id}] (${p.type})`).join('\n') || 'No projects.',
        )
      }
      case 'open': {
        if (!host.open || !i.id) return failed('This server works on one project.')
        await host.open(i.id)
        return done(await agentCard(host))
      }
      case 'create': {
        if (!host.create || !i.title) return failed('Creating projects is not available here.')
        const language = i.language ?? (i.spelling ? languageOf(i.spelling) : 'en')
        if (i.spelling && !spellingsFor(language).includes(i.spelling))
          return failed(`Spelling ${i.spelling} is not a variant of ${language}.`)
        // A new project changes no book the writer has.
        const id = await host.create({
          title: i.title,
          type: i.type ?? 'novel',
          language,
          ...(i.spelling ? { spelling: i.spelling } : {}),
          ...(i.format ? { format: i.format } : {}),
        })
        return done(`Created "${i.title}" [${id}].`, { id })
      }
      case 'rename': {
        const title = i.title?.trim()
        if (!title) return failed('Give the new title.')
        return writes(env, 'project', i, `Rename the book “${title}”`, async () => {
          const b = await host.book()
          await b.vault.saveProject({ title })
          const id = (await life?.current?.()) ?? null
          if (id) await life?.renamed?.(id, title)
          host.changed?.()
          return done(`The book is now “${title}”.`)
        })
      }
      case 'settings': {
        if (!i.language && !i.spelling) return failed('Give a language, a spelling or both.')
        const b = await host.book()
        const language = i.language ?? b.vault.project.language
        if (i.spelling && !spellingsFor(language).includes(i.spelling))
          return failed(`Spelling ${i.spelling} is not a variant of ${language}.`)
        const what = [i.language, i.spelling].filter(Boolean).join(', ')
        return writes(env, 'project', i, `Set the book’s language to ${what}`, async () => {
          const relanguaged = !!i.language && i.language !== b.vault.project.language
          await b.vault.saveProject({
            ...(i.language ? { language: i.language } : {}),
            ...(i.spelling
              ? { spelling: i.spelling }
              : relanguaged
                ? { spelling: defaultSpelling(i.language!) }
                : {}),
          })
          host.changed?.()
          return done(
            `Language: ${b.vault.project.language}; spelling: ${String(b.vault.project.spelling ?? defaultSpelling(b.vault.project.language))}.`,
          )
        })
      }
      case 'duplicate': {
        if (!life?.duplicate) return failed('Duplicating projects is not available here.')
        const id = i.id ?? (await life.current?.()) ?? null
        if (!id) return failed('Say which project, by id.')
        const made = await life.duplicate(id, i.title)
        return done(`Made a copy [${made}].`, { id: made })
      }
      case 'delete': {
        if (!life?.remove) return failed('Deleting projects is not available here.')
        if (!i.id) return failed('Say which project, by id (from list).')
        const title = (await host.projects?.())?.find((p) => p.id === i.id)?.title ?? i.id
        const remove = life.remove
        return writes(
          env,
          'project',
          i,
          `Move “${title}” to Recently deleted`,
          async () => {
            await remove(i.id!)
            return done(`“${title}” is in Recently deleted for 30 days; restore brings it back.`)
          },
          `Move “${title}” to Recently deleted?`,
        )
      }
      case 'deleted': {
        if (!life?.deleted) return failed('Recently deleted is not available here.')
        const list = await life.deleted()
        return json(
          list,
          list.map((p) => `${p.title} [${p.id}] deleted ${p.deletedAt}`).join('\n') ||
            'Nothing in Recently deleted.',
        )
      }
      case 'restore': {
        if (!life?.restore) return failed('Restoring projects is not available here.')
        if (!i.id) return failed('Say which project, by id (from deleted).')
        await life.restore(i.id)
        return done('Restored from Recently deleted.')
      }
      case 'focus':
        return focusResult(host)
    }
  },
})

const WHY: Record<string, string> = {
  'ai-off': 'AI is off for this book',
  'local-only': 'the book only uses local models',
  'no-index': 'not read for search yet',
  'other-space': 'read with another search model',
  'no-model': 'no search model here',
}
const SKIPPED: Record<string, string> = {
  e2e: 'end-to-end encrypted: the writer opens it in Shiro on their computer',
  locked: 'encrypted and locked on this device',
  unreadable: 'could not be read',
  cancelled: 'not reached',
  limit: 'past the projects one search covers: name it in projects',
  'ai-off': 'AI is off for this book',
  offline: 'on Shiro Cloud, which is not reachable now',
}

/** `project search` as the agent reads it: hits grouped by project, then what was skipped. */
function searchText(query: string, r: LibraryResult): string {
  const found = r.books.filter((b) => b.hits.length)
  const lines: string[] = []
  for (const b of found) {
    const how = b.searched === 'words' ? ` (by words: ${WHY[b.why ?? ''] ?? 'no index'})` : ''
    lines.push(`${b.title} [${b.id}]: ${b.total} found${how}`)
    for (const h of b.hits) {
      const where = h.where ? ` in ${h.where}` : ''
      const range = h.from ? ` ¶${h.from} to ${h.to}` : ''
      lines.push(`  ${h.kind} “${h.title}” [${h.id}]${where}${range}: ${h.snippet}`)
    }
  }
  const none = r.books.filter((b) => !b.hits.length)
  if (none.length) lines.push(`Nothing in ${none.map((b) => `${b.title} [${b.id}]`).join(', ')}.`)
  for (const s of r.skipped) lines.push(`Skipped ${s.title} [${s.id}]: ${SKIPPED[s.why] ?? s.why}.`)
  if (!found.length) lines.unshift(`No project has “${query}”.`)
  else lines.push('Open a project with project open, then read the scene or entry by its id.')
  return lines.join('\n')
}

// ---------------------------------------------------------------- snapshots

const snapshots = appTool({
  name: 'snapshots',
  description:
    'A scene’s History, as the writer sees it in Shiro: snapshots (copies of its text, named or kept by Shiro) and, on Shiro Cloud, the cloud’s automatic copies. Call it History when you talk to the writer; alternatives are something else (named takes of a scene). list, take, restore (keeps a snapshot of the current text first; give snapshot or version), rename, delete (needs confirmed), pin (kept whatever thinning does), compare (a snapshot or cloud copy against the current text), book (a snapshot of every scene), versions (Shiro Cloud’s automatic copies of the scene), version (one cloud copy’s text).',
  schema: z.object({
    action: z.enum([
      'list',
      'take',
      'restore',
      'rename',
      'delete',
      'pin',
      'compare',
      'book',
      'versions',
      'version',
    ]),
    scene: z.string().optional().describe('Scene id or title; not for book.'),
    snapshot: z.string().optional().describe('Snapshot id.'),
    version: z.string().optional().describe('A Shiro Cloud copy id (from versions).'),
    name: z.string().optional(),
    pinned: z.boolean().optional(),
    confirmed: z.boolean().optional(),
  }),
  async run(i, env) {
    const { host } = env
    const b = await host.book()
    if (i.action === 'book') {
      const name = i.name ?? host.client
      return writes(env, 'snapshots', i, `Snapshot every scene as “${name}”`, async () => {
        let n = 0
        for (const s of b.vault.scenes()) {
          if (isHidden(b, s.id)) continue
          await b.vault.takeSnapshot(s.id, name)
          n++
        }
        return done(`Took a snapshot of ${n} scenes, named “${name}”.`)
      })
    }
    // A scene hidden from Shiro is not an agent's to find, list or restore.
    const node = i.scene ? findScene(b, i.scene) : undefined
    if (!node) return failed(`No scene "${i.scene ?? ''}".`)
    const list = await b.vault.listSnapshots(node.id)
    const snap = i.snapshot ? list.find((s) => s.id === i.snapshot) : undefined
    if (i.snapshot && !snap) return failed(`No snapshot "${i.snapshot}".`)
    const versionText = async () => {
      if (!host.versions) throw new Error('Cloud copies are kept by Shiro Cloud only.')
      return host.versions.text(node.id, i.version!)
    }
    switch (i.action) {
      case 'list':
        return json(
          list.map((s) => ({ id: s.id, name: s.name ?? null, at: s.at, pinned: !!s.pinned })),
          list
            .map((s) => `${s.id}: ${s.name ?? 'Snapshot'} (${s.at})${s.pinned ? ' pinned' : ''}`)
            .join('\n') || 'No snapshots.',
        )
      case 'take': {
        // A snapshot is a copy beside the text: it changes nothing the writer reviews.
        const s = await b.vault.takeSnapshot(node.id, i.name ?? host.client)
        return done(`Took snapshot ${s.id}.`, { snapshot: s.id })
      }
      case 'versions': {
        if (!host.versions) return failed('Cloud copies are kept by Shiro Cloud only; use list.')
        const v = await host.versions.list(node.id)
        return json(
          v,
          v.map((x) => `${x.id}: ${x.at}${x.words ? ` (${x.words} words)` : ''}`).join('\n') ||
            'Nothing in History yet.',
        )
      }
      case 'version': {
        if (!i.version) return failed('Say which cloud copy.')
        return done(await versionText())
      }
      case 'compare': {
        const older = snap
          ? await b.vault.readSnapshot(snap)
          : i.version
            ? await versionText()
            : null
        if (older === null) return failed('Say which snapshot or cloud copy to compare.')
        const d = diffText(older, b.vault.bodyOf(node.id))
        if (!d.hunks.length) return done('The same as the current text.')
        return json(
          d.hunks.map((h) => ({ removed: h.del, added: h.add })),
          d.hunks
            .slice(0, 200)
            .map((h) => `- ${h.del.trim() || '(nothing)'}\n+ ${h.add.trim() || '(nothing)'}`)
            .join('\n\n'),
        )
      }
      case 'restore': {
        if (!snap && !i.version) return failed('Say which snapshot or version to restore.')
        const what = snap ? `snapshot “${snap.name ?? snap.id}”` : `version ${i.version}`
        return writes(
          env,
          'snapshots',
          i,
          `Restore ${node.title} to ${what}`,
          async () => {
            if (snap) await b.vault.restoreSnapshot(node.id, snap)
            else {
              const text = await versionText()
              await b.vault.takeSnapshot(node.id, `Before ${what}`)
              await b.vault.saveScene(node.id, text)
            }
            host.changed?.()
            return done(`Restored ${node.title}; its text before is kept as a snapshot.`)
          },
          `Restore ${node.title} to ${what}?`,
        )
      }
      case 'rename': {
        if (!snap || !i.name) return failed('Say which snapshot and its new name.')
        return writes(env, 'snapshots', i, `Rename a snapshot of ${node.title}`, async () => {
          await b.vault.renameSnapshot(node.id, snap, i.name!)
          return done('Renamed.')
        })
      }
      case 'pin': {
        if (!snap) return failed('Say which snapshot.')
        const on = i.pinned ?? true
        return writes(
          env,
          'snapshots',
          i,
          `${on ? 'Pin' : 'Unpin'} a snapshot of ${node.title}`,
          async () => {
            await b.vault.pinSnapshot(node.id, snap, on)
            return done(on ? 'Pinned.' : 'Unpinned.')
          },
        )
      }
      case 'delete': {
        if (!snap) return failed('Say which snapshot.')
        return writes(
          env,
          'snapshots',
          i,
          `Delete snapshot “${snap.name ?? snap.id}” of ${node.title}`,
          async () => {
            await b.vault.deleteSnapshot(node.id, snap)
            return done('Deleted.')
          },
          `Delete snapshot “${snap.name ?? snap.id}” of ${node.title}?`,
        )
      }
    }
  },
})

// ---------------------------------------------------------------- goals

const goals = appTool({
  name: 'goals',
  description:
    'The book’s writing goals: words a day (a session, for a writer who counts by the week), the book’s target and a deadline. get, set (null clears a value), history (words per day, the writer’s run and the sprints, for the last `days`). How the writer counts (daily or weekly, writing days, breaks) is theirs, not the book’s: the rhythm tool.',
  schema: z.object({
    action: z.enum(['get', 'set', 'history']),
    daily: z.number().int().positive().nullable().optional(),
    target: z.number().int().positive().nullable().optional(),
    deadline: z.string().nullable().optional().describe('YYYY-MM-DD'),
    ownDaily: z
      .boolean()
      .optional()
      .describe('Keep `daily` over the words a day the deadline works out.'),
    days: z.number().int().min(1).max(366).optional().describe('history: how many days back.'),
  }),
  async run(i, env) {
    const { host } = env
    const b = await host.book()
    const g = (b.vault.project.goals as Goals | undefined) ?? {}
    // Writing days are the writer's now (the rhythm tool); older books may still carry theirs.
    const shown: Goals = { ...g }
    delete shown.writingDays
    if (i.action === 'get') return json({ ...shown, words: b.vault.words })
    if (i.action === 'history') {
      const stats = await b.vault.dayStats()
      const days = i.days ?? 30
      const from = new Date()
      from.setDate(from.getDate() - days + 1)
      const start = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`
      const perDay = Object.fromEntries(
        Object.entries(stats)
          .filter(([d]) => d >= start)
          .sort(([a], [c]) => a.localeCompare(c))
          .map(([d, s]) => [
            d,
            { added: s.added, removed: s.removed, ...(s.ai ? { ai: s.ai } : {}) },
          ]),
      )
      const sprints = (await b.vault.readSprints()).filter((s) => s.at.slice(0, 10) >= start)
      return json({
        days: perDay,
        // This book's days, counted as the writer counts (days in a row, or held weeks).
        run: await (async () => {
          const r = env.host.rhythm ? await env.host.rhythm.get() : rhythmOf(undefined)
          return r.mode === 'weekly'
            ? { unit: 'weeks', n: weeksInARow(stats, today(), r) }
            : { unit: 'days', n: dayRun(stats, today(), r).days }
        })(),
        sprints: sprints.map((s) => ({ at: s.at, minutes: s.minutes, words: s.words })),
      })
    }
    const next: Goals = { ...g }
    const set = <K extends keyof Goals>(k: K, v: Goals[K] | null | undefined) => {
      if (v === undefined) return
      if (v === null) delete next[k]
      else next[k] = v
    }
    set('daily', i.daily)
    set('target', i.target)
    set('deadline', i.deadline)
    if (i.ownDaily !== undefined) set('ownDaily', i.ownDaily || null)
    if (i.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(i.deadline))
      return failed('The deadline is a date as YYYY-MM-DD.')
    return writes(env, 'goals', i, 'Change the writing goals', async () => {
      await b.vault.saveProject({ goals: next })
      host.changed?.()
      return json(next, 'Goals saved.')
    })
  },
})

// ---------------------------------------------------------------- publish

const publishFields = z.object({
  title: z.string().optional().describe('The book’s title (the same as project rename).'),
  subtitle: z.string().optional(),
  description: z.string().optional().describe('The store description.'),
  keywords: z.array(z.string()).max(7).optional(),
  genre: z.string().optional(),
  dedication: z.string().optional(),
  epigraph: z.string().optional(),
  isbn: z.string().optional().describe('The print ISBN.'),
  ebookIsbn: z.string().optional(),
  publisher: z.string().optional(),
  year: z.string().optional().describe('The copyright year.'),
  contact: z.string().optional().describe('Contact lines for a standard manuscript’s first page.'),
  aiUse: z
    .enum(['none', 'assisted', 'generated'])
    .optional()
    .describe('What KDP asks about AI in the text.'),
  target: z.number().int().positive().optional().describe('The target length in words.'),
  // Arrays, not z.tuple: tuples become `items: [..]` in draft-7, which Claude rejects as draft
  // 2020-12 and so refuses every chat that offers this tool.
  ageRange: z
    .object({
      age: z.array(z.number().int()).length(2).optional(),
      grade: z.array(z.number().int()).length(2).optional(),
    })
    .partial()
    .nullable()
    .optional()
    .describe(
      'The reading age and US grade range, set by hand; null for the ones Shiro works out.',
    ),
  checked: z.array(z.string()).optional().describe('KDP checklist items ticked.'),
  bio: z
    .string()
    .optional()
    .describe(
      'This book’s own About the author, in place of its pen name’s; empty for the pen name’s.',
    ),
  alsoBy: z
    .array(z.string())
    .max(50)
    .optional()
    .describe('Titles added to the pen name’s Also by, for this book only.'),
  newsletter: z
    .object({ url: z.string(), text: z.string().optional() })
    .nullable()
    .optional()
    .describe(
      'This book’s own newsletter link, in place of its pen name’s; null for the pen name’s.',
    ),
})

const IMAGE = /\.(png|jpe?g|webp|gif|avif)$/i

const publish = appTool({
  name: 'publish',
  description:
    'The book details used for publishing (Publish › Details and KDP). get: every field, with the author (the book’s pen name, which the writer chooses in Publish › Details). set: subtitle, store description, keywords, genre, dedication, epigraph, ISBNs, publisher, year, contact, AI use, target, age range, KDP checklist, and this book’s own about-the-author text, also-by titles and newsletter. cover: set the cover from an image in the project (`image`, a path such as one media import made), or remove it with image "".',
  schema: z.object({
    action: z.enum(['get', 'set', 'cover']),
    fields: publishFields.optional(),
    image: z.string().optional().describe('cover: an image path in the project; "" removes it.'),
  }),
  async run(i, env) {
    const { host } = env
    const b = await host.book()
    const cur = readPublish(b.vault.project)
    const lang = b.vault.project.language
    if (i.action === 'get') {
      const who = authorOf(cur, lang)
      const rest: PublishInfo = { ...cur }
      const penName = rest.penName
      delete rest.penName
      delete rest.penNameOwn
      delete rest.own
      return json({
        title: b.vault.project.title,
        ...rest,
        author: who.name,
        penName: penName ? { id: penName.id, name: penName.name } : null,
        aboutTheAuthor: who.bio ?? null,
        alsoBy: who.alsoBy,
        newsletter: who.newsletter ?? null,
      })
    }
    if (i.action === 'cover') {
      const path = i.image?.trim() ?? ''
      if (path && (!IMAGE.test(path) || !(await b.vault.fs.exists(path))))
        return failed(`No image "${path}" in the project. Bring one in with media import first.`)
      return writes(
        env,
        'publish',
        i,
        path ? `Set the cover to ${path}` : 'Remove the cover',
        async () => {
          const next: PublishInfo = { ...readPublish(b.vault.project) }
          if (path) next.cover = path
          else delete next.cover
          await b.vault.saveProject({ publish: next })
          host.changed?.()
          return done(
            path ? `The cover is ${path}.` : 'The book has no cover now; the file is kept.',
          )
        },
      )
    }
    const { bio, alsoBy, newsletter, title, ageRange, ...plain } = i.fields ?? {}
    return writes(env, 'publish', i, 'Change the book details', async () => {
      const now = readPublish(b.vault.project)
      const own = { ...readOwn(now.own) } as Record<string, unknown>
      if (bio !== undefined) own.bio = bio.trim() || undefined
      if (alsoBy !== undefined) own.alsoBy = alsoBy.length ? alsoBy : undefined
      if (newsletter !== undefined) own.newsletter = newsletter ?? undefined
      const cleaned = readOwn(own)
      const next: PublishInfo = { ...now, ...plain }
      if (ageRange === null) delete next.ageRange
      else if (ageRange) next.ageRange = ageRange as PublishInfo['ageRange']
      if (Object.keys(cleaned).length) next.own = cleaned
      else delete next.own
      await b.vault.saveProject({
        publish: next,
        ...(title?.trim() ? { title: title.trim() } : {}),
      })
      if (title?.trim()) {
        const id = (await host.lifecycle?.current?.()) ?? null
        if (id) await host.lifecycle?.renamed?.(id, title.trim())
      }
      host.changed?.()
      return done('Book details saved.')
    })
  },
})

// ---------------------------------------------------------------- compile and export

const compile = appTool({
  name: 'compile',
  description: `Compile the book with a preset (${PRESETS.join(', ')}) to EPUB, Word, Markdown, HTML, text or print PDF, with each scene's alternative in the book or the ones named in \`alternatives\`. Returns where the file was saved, or a download link. For editions, export styles, store EPUBs, box sets and series bibles, use export.`,
  schema: z.object({
    preset: z.enum(PRESETS as unknown as [PresetId, ...PresetId[]]).default('ebook'),
    format: z.enum(['epub', 'pdf', 'docx', 'md', 'html', 'txt']).optional(),
    alternatives: z
      .string()
      .optional()
      .describe(
        "Scene alternatives: the name of the ones to print where scenes have one (an alternate edition); the others print the one in the book. Default: the preset's, usually the one in the book.",
      ),
  }),
  offered: (h) => !!h.saveExport,
  async run(i, { host }) {
    const b = await host.book()
    const v = b.vault
    const base = await projectSettings(v, i.preset)
    // The book as an agent may read it: scenes hidden from Shiro stay out.
    const hidden = v.scenes().filter((s) => isHidden(b, s.id))
    const settings = {
      ...base,
      ...(i.format ? { format: i.format } : {}),
      ...(i.alternatives !== undefined ? { alternatives: i.alternatives } : {}),
      exclude: [...base.exclude, ...hidden.map((s) => s.id)],
    }
    if (settings.format === 'pdf' && !host.typstPdf)
      return failed('Print PDF is not available here; try EPUB or Word.')
    const out = await compileFile(
      { vault: v, world: b.world, settings, publish: readPublish(v.project), series: null },
      {
        ...(host.typstPdf ? { typstPdf: host.typstPdf } : {}),
        ...(host.fonts ? { fonts: host.fonts } : {}),
      },
    )
    const where = await host.saveExport!(out.name, out.data, out.mime)
    if (!where) return failed(`${out.name} was not saved: the writer cancelled.`)
    const left = hidden.length ? `; ${hidden.length} scenes hidden from Shiro were left out` : ''
    return done(`Saved ${out.name}${out.pages ? ` (${out.pages} pages)` : ''}${left}: ${where}`, {
      saved: where,
    })
  },
})

const EXPORT_ASKS = new Set(['delete', 'delete_style'])

const exportTool = appTool({
  name: 'export',
  description: KINDLE_BY_EMAIL
    ? `${EXPORT_DESCRIPTION} With send: "kindle", export also emails the ebook to the writer's Kindle address (Shiro Cloud).`
    : EXPORT_DESCRIPTION,
  schema: exportSchema.extend({
    send: z
      .enum(['kindle'])
      .optional()
      .describe('export: also send the EPUB to the writer’s Kindle (needs confirmed).'),
  }),
  async run(i, env) {
    const { host } = env
    const { send, ...input } = i as typeof i & { send?: 'kindle' }
    if (send === 'kindle') {
      if (!KINDLE_BY_EMAIL)
        return failed(
          `Shiro does not email books to a Kindle yet. Export the EPUB; the writer uploads it at ${SEND_TO_KINDLE_URL}.`,
        )
      if (!host.kindle) return failed('Send to Kindle comes with Shiro Cloud.')
      if (!env.confirmed)
        return needsConfirmation('Send the ebook to the writer’s Kindle?', 'export')
    }
    const sent: string[] = []
    const r = await runExport(
      {
        book: () => host.book(),
        ...(host.series ? { series: () => host.series!() } : {}),
        ...(host.fonts ? { fonts: host.fonts } : {}),
        ...(host.typstPdf ? { typstPdf: host.typstPdf } : {}),
        ...(host.saveExport
          ? {
              save: (files) =>
                Promise.all(
                  files.map(async (f) => {
                    const where = await host.saveExport!(f.name, f.data, f.mime)
                    if (send === 'kindle' && where && f.name.toLowerCase().endsWith('.epub'))
                      sent.push(await host.kindle!(f.name, f.data))
                    return where
                  }),
                ),
            }
          : {}),
        ...(host.changed ? { changed: () => host.changed!() } : {}),
      },
      { ...input, ...(EXPORT_ASKS.has(input.action) ? { confirmed: env.confirmed } : {}) },
    )
    const kindle = sent.length ? `\nSent to ${sent[0]}.` : ''
    return r.isError ? failed(r.text) : done(`${r.text}${kindle}`)
  },
})

// ---------------------------------------------------------------- proposals

const proposals = appTool({
  name: 'proposals',
  description:
    'The changes this connected agent suggested with suggest, each a proposal the writer applies or rejects in Shiro. list: return its waiting proposals and the last 20 settled outcomes (applied, rejected or stale), so you know what the writer did. read: return one proposal by id, including its operations or settled outcome. withdraw: immediately remove its waiting proposal, or one operation by its zero-based number; this discards the suggested changes without applying them to the manuscript. Other agents’ proposals cannot be read or withdrawn.',
  schema: z.object({
    action: z.enum(['list', 'read', 'withdraw']),
    id: z.string().optional().describe('For read and withdraw: the proposal id.'),
    op: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('withdraw: the zero-based operation number; omit to withdraw the whole proposal.'),
  }),
  async run(i, { host }) {
    const b = await host.book()
    const mine = (p: { client: string; clientId?: string }) =>
      p.client === host.client && (p.clientId ?? null) === (host.clientId ?? null)
    if (i.action === 'list') {
      const waiting = (await listProposals(b)).filter(mine).map(describeProposal)
      const settled = (await readSettled(b)).filter(mine).slice(-20)
      return json({ waiting, settled })
    }
    if (!i.id) return failed('Say which proposal, by id.')
    if (i.action === 'read') {
      const p = await loadProposal(b, i.id)
      if (p && mine(p)) return json({ ...describeProposal(p), change: p.change.ops })
      const s = (await readSettled(b)).find((x) => x.id === i.id && mine(x))
      return s ? json(s) : failed(`No proposal ${i.id} of yours.`)
    }
    const r = await withdrawProposal(b, i.id, host, i.op)
    if (r === 'missing') return failed(`No proposal ${i.id} waiting.`)
    if (r === 'not-yours') return failed('That proposal is another agent’s.')
    host.changed?.()
    return done(i.op === undefined ? 'Withdrawn.' : `Op ${i.op} withdrawn.`)
  },
})

export const APP_TOOLS: AppTool[] = [
  project,
  snapshots,
  goals,
  publish,
  compile,
  exportTool,
  proposals,
]

export type { AppEnv, McpResult }
