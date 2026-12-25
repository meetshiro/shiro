import { MAX_BREAK_DAYS, MAX_PER_WEEK, MIN_PER_WEEK } from '@shiro/core'
import { z } from 'zod'
import { FEEDBACK_KINDS, MEMBER_ROLES, pluginMediaRefusal, type MemberRole } from './host'
import { appTool, done, failed, json, writes, type AppTool } from './registry'

/**
 * Tools whose work happens in the host (spec docs/agents/mcp.md section 5): Shiro Cloud's
 * account, sharing, pen names and readers, the desktop app's plugins and series, and the
 * feedback that reaches Shiro's team. Each is offered only where its host member is set.
 */

const feedback = appTool({
  name: 'feedback',
  description:
    'Send a note to Shiro’s team, only when the writer said yes to sending it: no tool can do what they asked (missing_tool), a tool failed in a way its error did not explain (bug), a tool was unclear (confusing), or a result did not match the request (wrong_result). Offer it first; never send it on your own. Write what you tried, in your own words, and never quote the book. Then tell the writer it was sent. Nobody replies.',
  schema: z.object({
    kind: z.enum(FEEDBACK_KINDS),
    message: z.string().min(10).max(2000),
    tool: z
      .string()
      .max(64)
      .optional()
      .describe('The tool it is about; for missing_tool, a name for what is missing.'),
  }),
  offered: (h) => !!h.feedback,
  async run(i, { host }) {
    const id = await host.feedback!({
      kind: i.kind,
      message: i.message,
      ...(i.tool ? { tool: i.tool } : {}),
      client: host.client,
    })
    return done('Received by Shiro’s team. Tell the writer it was sent.', { feedback: id })
  },
})

const account = appTool({
  name: 'account',
  description:
    'The writer’s Shiro Cloud account: plan, storage used and the limit, credits, today’s tool calls against the fair-use limit, and AI spending by day. Read only: plans and credits are managed by the writer on the web.',
  schema: z.object({ action: z.enum(['get']).default('get') }),
  offered: (h) => !!h.account,
  async run(_i, { host }) {
    return json(await host.account!())
  },
})

const files = appTool({
  name: 'files',
  description:
    'Files in and out. list: the project’s exported files and pictures (by path). link: a download link to one, valid an hour. upload: a link the writer opens to drop a file from their device (an hour); then bring it in with `upload` in media import or import.',
  schema: z.object({
    action: z.enum(['list', 'link', 'upload']),
    path: z.string().optional().describe('link: the file’s path in the project.'),
    folder: z.string().optional().describe('list: only this folder (Exports, World).'),
  }),
  offered: (h) => !!h.links,
  async run(i, { host }) {
    const b = await host.book()
    if (i.action === 'upload') {
      const u = await host.links!.upload()
      return json(
        u,
        `Give the writer this link to drop the file on: ${u.url} (until ${u.expiresAt}). Then call media import or import with upload: "${u.id}".`,
      )
    }
    if (i.action === 'link') {
      if (!i.path) return failed('Say which file, by its path (files list).')
      if (!(await b.vault.fs.exists(i.path))) return failed(`No file "${i.path}".`)
      const l = await host.links!.link(i.path)
      return json(l, `${i.path}: ${l.url} (until ${l.expiresAt})`)
    }
    const out: string[] = []
    const walk = async (dir: string) => {
      for (const e of await b.vault.fs.list(dir).catch(() => [])) {
        const p = dir ? `${dir}/${e.name}` : e.name
        if (e.name.startsWith('.')) continue
        if (e.kind === 'dir') await walk(p)
        else if (!p.endsWith('.md')) out.push(p)
      }
    }
    await walk(i.folder?.replace(/^\/|\/$/g, '') ?? '')
    return json(out, out.join('\n') || 'No files.')
  },
})

const members = appTool({
  name: 'members',
  description:
    'Who shares the open book on Shiro Cloud, and their roles: viewer, commenter, editor or co-author, on the whole book or some chapters. list; invite (by email); role (a member’s or a pending invite’s); revoke (a pending invite); remove (a member). All but list need confirmed.',
  schema: z.object({
    action: z.enum(['list', 'invite', 'role', 'revoke', 'remove']),
    email: z.string().email().optional(),
    id: z.string().optional().describe('role, remove: the member; role, revoke: the invite.'),
    role: z.enum(MEMBER_ROLES as unknown as [MemberRole, ...MemberRole[]]).optional(),
    chapters: z
      .array(z.string())
      .optional()
      .describe('Only these chapters, by id or title; the whole book when left out.'),
    confirmed: z.boolean().optional(),
  }),
  offered: (h) => !!h.members,
  async run(i, env) {
    const m = env.host.members!
    switch (i.action) {
      case 'list':
        return json(await m.list())
      case 'invite':
        if (!i.email || !i.role) return failed('Give the email and the role.')
        return writes(
          env,
          'members',
          i,
          `Invite ${i.email} as ${i.role}`,
          async () =>
            json(
              await m.invite({
                email: i.email!,
                role: i.role!,
                ...(i.chapters ? { chapters: i.chapters } : {}),
              }),
              `Invited ${i.email}; they get an email.`,
            ),
          `Invite ${i.email} to the book as ${i.role}? They get an email.`,
        )
      case 'role':
        if (!i.id || !i.role) return failed('Give the member or invite id and the role.')
        return writes(
          env,
          'members',
          i,
          `Make ${i.id} ${i.role}`,
          async () => json(await m.role(i.id!, i.role!, i.chapters)),
          `Change ${i.id}’s role to ${i.role}?`,
        )
      case 'revoke':
        if (!i.id) return failed('Give the invite id.')
        return writes(
          env,
          'members',
          i,
          `Revoke the invite ${i.id}`,
          async () => {
            await m.revoke(i.id!)
            return done('Invite revoked.')
          },
          `Revoke the invite ${i.id}?`,
        )
      case 'remove':
        if (!i.id) return failed('Give the member id.')
        return writes(
          env,
          'members',
          i,
          `Remove ${i.id} from the book`,
          async () => {
            await m.remove(i.id!)
            return done('Removed from the book.')
          },
          `Remove ${i.id} from the book?`,
        )
    }
  },
})

const penFields = z
  .object({
    name: z.string(),
    bio: z.string(),
    website: z.string(),
    alsoBy: z.array(z.string()),
    newsletter: z.object({ url: z.string(), text: z.string().optional() }).nullable(),
    links: z.record(z.string(), z.string()),
  })
  .partial()

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

const rhythm = appTool({
  name: 'rhythm',
  description:
    'How the writer counts their writing, for every book (docs/goals): every day (a run of days in a row, with writing days; other days are rest days) a few times a week (sessions that hold a week), or free (no run, no reminders: only the words written). get; set (mode, writingDays, perWeek, minimum, forgive, breaks). A day counts with one word of the writer’s own or one cut, or with `minimum` words. `forgive` passes over one missed writing day a week (daily) or one short week between two held ones (weekly). A break, up to 90 days, keeps the run.',
  schema: z.object({
    action: z.enum(['get', 'set']),
    mode: z.enum(['daily', 'weekly', 'free']).optional(),
    writingDays: z
      .array(z.number().int().min(0).max(6))
      .nullable()
      .optional()
      .describe('Daily: the days that count, 0 is Sunday; null for every day.'),
    perWeek: z
      .number()
      .int()
      .min(MIN_PER_WEEK)
      .max(MAX_PER_WEEK)
      .optional()
      .describe('Weekly: sessions that hold a week.'),
    minimum: z
      .number()
      .int()
      .positive()
      .nullable()
      .optional()
      .describe('Own words a day needs to count; null for one word.'),
    forgive: z.boolean().optional(),
    breaks: z
      .array(z.object({ from: z.string(), to: z.string() }))
      .optional()
      .describe(`Breaks as YYYY-MM-DD days, both included, each ${MAX_BREAK_DAYS} days at most.`),
  }),
  offered: (h) => !!h.rhythm,
  async run(i, env) {
    const r = env.host.rhythm!
    if (i.action === 'get') return json(await r.get())
    if (i.breaks?.some((b) => !ISO_DAY.test(b.from) || !ISO_DAY.test(b.to) || b.to < b.from))
      return failed('A break is two days as YYYY-MM-DD, the second not before the first.')
    const patch = {
      ...(i.mode ? { mode: i.mode } : {}),
      ...(i.writingDays !== undefined ? { writingDays: i.writingDays ?? undefined } : {}),
      ...(i.perWeek ? { perWeek: i.perWeek } : {}),
      ...(i.minimum !== undefined ? { minimum: i.minimum ?? undefined } : {}),
      ...(i.forgive !== undefined ? { forgive: i.forgive } : {}),
      ...(i.breaks ? { breaks: i.breaks } : {}),
    }
    if (!Object.keys(patch).length) return failed('Say what to change.')
    return writes(env, 'rhythm', i, 'Change how your writing is counted', async () =>
      json(await r.set(patch), 'Saved.'),
    )
  },
})

const penNames = appTool({
  name: 'pen_names',
  description:
    'The writer’s pen names and their author pages. list; create; update (name, bio, website, also by, newsletter, links); delete (needs confirmed); page (read the author page); publish_page (save and publish it, needs confirmed); take_down (needs confirmed). Which pen name a book carries the writer chooses in Publish › Details.',
  schema: z.object({
    action: z.enum(['list', 'create', 'update', 'delete', 'page', 'publish_page', 'take_down']),
    id: z.string().optional().describe('The pen name’s id (from list).'),
    fields: penFields.optional(),
    page: z
      .record(z.string(), z.unknown())
      .optional()
      .describe('publish_page: the page, as page returns it.'),
    confirmed: z.boolean().optional(),
  }),
  offered: (h) => !!h.penNames,
  async run(i, env) {
    const p = env.host.penNames!
    if (i.action === 'list') return json(await p.list())
    if (i.action === 'create') {
      if (!i.fields?.name?.trim()) return failed('Give the pen name.')
      return writes(env, 'pen_names', i, `Add the pen name ${i.fields.name}`, async () =>
        json(await p.create(i.fields!)),
      )
    }
    if (!i.id) return failed('Say which pen name, by id.')
    switch (i.action) {
      case 'update':
        return writes(env, 'pen_names', i, `Change the pen name ${i.id}`, async () =>
          json(await p.update(i.id!, i.fields ?? {})),
        )
      case 'delete':
        return writes(
          env,
          'pen_names',
          i,
          `Delete the pen name ${i.id}`,
          async () => {
            await p.remove(i.id!)
            return done('Deleted.')
          },
          'Delete this pen name? Books keep their copy of it.',
        )
      case 'page': {
        const page = await p.page(i.id)
        return page ? json(page) : done('No author page yet.')
      }
      case 'publish_page':
        if (!i.page) return failed('Give the page.')
        return writes(
          env,
          'pen_names',
          i,
          `Publish the author page of ${i.id}`,
          async () => json(await p.publishPage(i.id!, i.page!)),
          'Publish this author page? Anyone with its address can read it.',
        )
      case 'take_down':
        return writes(
          env,
          'pen_names',
          i,
          `Take down the author page of ${i.id}`,
          async () => {
            await p.takeDown(i.id!)
            return done('Taken down.')
          },
          'Take the author page down?',
        )
    }
    return failed('Unknown action.')
  },
})

const readers = appTool({
  name: 'readers',
  description:
    'The writer’s readers: list (who signed up on an author page; filter by pen name), questions (what readers asked), answer (save a draft reply the writer sends from Shiro), remove (a reader from the list, needs confirmed).',
  schema: z.object({
    action: z.enum(['list', 'questions', 'answer', 'remove']),
    penName: z.string().optional(),
    id: z.string().optional().describe('answer: the question; remove: the reader.'),
    text: z.string().optional().describe('answer: the draft.'),
    confirmed: z.boolean().optional(),
  }),
  offered: (h) => !!h.readers,
  async run(i, env) {
    const r = env.host.readers!
    switch (i.action) {
      case 'list':
        return json(await r.list(i.penName))
      case 'questions':
        return json(await r.questions())
      case 'answer':
        if (!i.id || !i.text?.trim()) return failed('Give the question and the draft.')
        // A draft reaches nobody until the writer sends it.
        return json(
          await r.answer(i.id, i.text.trim()),
          'Draft saved; the writer sends it from Shiro.',
        )
      case 'remove':
        if (!i.id) return failed('Say which reader.')
        return writes(
          env,
          'readers',
          i,
          `Remove a reader from the list`,
          async () => {
            await r.remove(i.id!)
            return done('Removed.')
          },
          'Remove this reader from the list? They get no more emails.',
        )
    }
  },
})

const plugins = appTool({
  name: 'plugins',
  description:
    'The plugins installed in Shiro: list (with their commands), on and off (in this project), run (one of a plugin’s commands, as the writer would from the command palette). run refuses the commands of a plugin listed with media: true (it can make images or video): the writer runs those in Shiro.',
  schema: z.object({
    action: z.enum(['list', 'on', 'off', 'run']),
    id: z.string().optional().describe('The plugin’s id.'),
    command: z.string().optional().describe('run: the command’s id.'),
  }),
  offered: (h) => !!h.plugins,
  async run(i, env) {
    const p = env.host.plugins!
    if (i.action === 'list') return json(await p.list())
    if (!i.id) return failed('Say which plugin.')
    if (i.action === 'run') {
      if (!i.command) return failed('Say which command.')
      // Checked here so no proposal waits for a run that cannot happen; the app's run refuses
      // it too, whoever calls it.
      const plugin = (await p.list()).find((x) => x.id === i.id)
      if (plugin?.media) return failed(pluginMediaRefusal(plugin.name))
      return writes(env, 'plugins', i, `Run ${i.id} › ${i.command}`, async () =>
        done(await p.run(i.id!, i.command!)),
      )
    }
    const on = i.action === 'on'
    return writes(
      env,
      'plugins',
      i,
      `Turn ${i.id} ${on ? 'on' : 'off'} in this project`,
      async () => {
        await p.set(i.id!, on)
        return done(on ? 'On in this project.' : 'Off in this project.')
      },
    )
  },
})

const series = appTool({
  name: 'series',
  description:
    'The series the open book is in: get (its books in order and settings), create (start one with this book first), join (put this book in a series of the workspace), add (another project of the workspace), order (the books in reading order, by project id), set (name, numbered, genre).',
  schema: z.object({
    action: z.enum(['get', 'create', 'join', 'add', 'order', 'set']),
    name: z.string().optional().describe('create: the series’ name; join: which series.'),
    project: z.string().optional().describe('add: the project’s id.'),
    projects: z.array(z.string()).optional().describe('order: every book, in reading order.'),
    fields: z.record(z.string(), z.unknown()).optional().describe('set: name, numbered, genre.'),
  }),
  offered: (h) => !!h.seriesAdmin,
  async run(i, env) {
    const s = env.host.seriesAdmin!
    switch (i.action) {
      case 'get': {
        const got = await s.get()
        return got ? json(got) : done('The book is in no series.')
      }
      case 'create':
        if (!i.name?.trim()) return failed('Give the series’ name.')
        return writes(env, 'series', i, `Start the series ${i.name}`, async () =>
          json(await s.create(i.name!.trim())),
        )
      case 'join':
        if (!i.name) return failed('Say which series.')
        return writes(env, 'series', i, `Put the book in the series ${i.name}`, async () =>
          json(await s.join(i.name!)),
        )
      case 'add':
        if (!i.project) return failed('Say which project.')
        return writes(env, 'series', i, 'Add a book to the series', async () =>
          json(await s.add(i.project!)),
        )
      case 'order':
        if (!i.projects?.length) return failed('Give every book in reading order.')
        return writes(env, 'series', i, 'Change the series’ reading order', async () =>
          json(await s.order(i.projects!)),
        )
      case 'set':
        return writes(env, 'series', i, 'Change the series’ settings', async () =>
          json(await s.set(i.fields ?? {})),
        )
    }
  },
})

export const HOST_TOOLS: AppTool[] = [
  feedback,
  account,
  files,
  members,
  penNames,
  rhythm,
  readers,
  plugins,
  series,
]
