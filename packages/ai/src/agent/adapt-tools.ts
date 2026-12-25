import {
  adaptationFormat,
  adaptationOf,
  adaptBrief,
  adaptedFrom,
  adaptedFromOf,
  adaptSourceChanged,
  CLOSENESS,
  fromMeta,
  readFrom,
  readHeading,
  scriptProjectTitle,
  sourcePrint,
  type AdaptationLink,
  type BinderNode,
  type Closeness,
  type ProjectFile,
  type Vault,
} from '@shiro/core'
import { z } from 'zod'
import { findChapter, findScene, isHidden, readFor, type Book } from './book'
import { approved, askInManual, fail, needConfirm, ok, tool } from './toolkit'
import type { ToolCtx } from './tools'

/**
 * Prose to script for agents (docs/script, "Adapt"): the same steps the app takes, in Shiro's chat
 * and over MCP. The adaptation goes into a script project beside the book, made the first time
 * (which asks the writer first); each script scene keeps `from:` its source scene, so `status` says
 * which have changed since. The novel itself is never touched.
 */

/** Where script projects are, for the host that has them (the app, over MCP the desktop). */
export interface ScriptProjects {
  /** The project with this id (its project.json `id`), if the host can open it. */
  open(id: string): Promise<Vault | null>
  /** A new script project beside the book. `shared`: it shares the book's World (its series). */
  create(o: {
    title: string
    format: 'screenplay' | 'stage-play'
    language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  }): Promise<{ vault: Vault; shared: boolean }>
}

const schema = z.object({
  action: z
    .enum(['brief', 'outline', 'write', 'status'])
    .describe(
      'brief: the prose to adapt and how (read it first). outline: write a step outline into the script project, a chapter or the book at a time. write: write one script scene, filling an outline step or adapting one scene. status: which script scenes have a source that changed since.',
    ),
  source: z
    .string()
    .optional()
    .describe(
      'For brief and outline: a scene or a chapter of the book, by id or title, or "book".',
    ),
  closeness: z
    .enum(CLOSENESS as unknown as [Closeness, ...Closeness[]])
    .optional()
    .describe(
      'For brief, outline and write: how close to the prose: faithful (every line of dialogue word for word), balanced, or free (scenes merged, shown not told). Defaults to the saved choice, or balanced. A brief uses this choice without saving it; outline and write save it with the adaptation.',
    ),
  format: z
    .enum(['screenplay', 'stage-play'])
    .optional()
    .describe('For brief, outline and write: the script format, a screenplay by default.'),
  steps: z
    .array(
      z.object({
        heading: z.string().describe('The scene heading: INT. FERRY CABIN - NIGHT.'),
        summary: z.string().describe('One line of what happens.'),
        from: z.array(z.string()).optional().describe('The book’s scenes it comes from.'),
      }),
    )
    .optional()
    .describe('outline: the step outline, in order.'),
  scene: z
    .string()
    .optional()
    .describe(
      'write: a script scene to fill (from the step outline, by id or title), or a scene of the book to adapt on its own.',
    ),
  fountain: z
    .string()
    .optional()
    .describe('write: the script scene in Fountain, from its heading.'),
})
type Input = z.infer<typeof schema>

const nameCase = (s: string) =>
  s
    .toLocaleLowerCase()
    .replace(/(^|[\s'’-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toLocaleUpperCase())
const titleOf = (heading: string) => nameCase(readHeading(heading).place || heading).trim() || '—'

const linkOf = (b: Book) => adaptationOf(b.vault.project)

async function saveLink(b: Book, link: AdaptationLink) {
  await b.vault.saveProject({ adaptation: link } as Partial<ProjectFile>)
}

/** The script project, if there is one and the host can open it. */
async function scriptVault(ctx: ToolCtx): Promise<Vault | null> {
  const link = linkOf(ctx.book)
  if (!link || !ctx.scripts) return null
  return ctx.scripts.open(link.project)
}

/**
 * The script project, made the first time: that asks the writer, since it adds a project to their
 * shelf. The book and the script are linked both ways.
 */
async function scriptVaultOrMake(
  ctx: ToolCtx,
  i: Input,
): Promise<{ vault: Vault; note: string } | { result: ReturnType<typeof ok> }> {
  if (!ctx.scripts)
    return {
      result: fail(
        'Adapting into a script project needs the Shiro app: open the book there, or ask in Shiro’s chat.',
      ),
    }
  const have = await scriptVault(ctx)
  if (have) return { vault: have, note: '' }
  const b = ctx.book
  const p = b.vault.project
  const format = i.format ?? adaptationFormat(undefined)
  const title = scriptProjectTitle(p.title, format, p.language)
  if (!approved(ctx, 'adapt', i))
    return {
      result: needConfirm(
        ctx,
        'adapt',
        i,
        `Make "${title}", a ${format === 'screenplay' ? 'screenplay' : 'stage play'} beside the book, for the adaptation?`,
      ),
    }
  const made = await ctx.scripts.create({ title, format, language: p.language })
  await made.vault.saveProject({
    adaptedFrom: { project: p.id, title: p.title },
  } as Partial<ProjectFile>)
  await saveLink(b, {
    project: made.vault.project.id,
    title,
    format,
    ...(i.closeness ? { closeness: i.closeness } : {}),
  })
  return {
    vault: made.vault,
    note: made.shared
      ? ` Made "${title}" beside the book; it shares the book's World.`
      : ` Made "${title}". The book is not in a series, so the script has a World of its own: put both in a series from Home to share one.`,
  }
}

/** The book's scenes a source names, in order, without the ones hidden from Shiro. */
function sourceScenes(
  b: Book,
  source: string,
): { scope: 'scene' | 'chapter' | 'book'; title: string; scenes: BinderNode[] } | null {
  const visible = (ns: BinderNode[]) => ns.filter((n) => n.kind === 'scene' && !isHidden(b, n.id))
  if (source.trim().toLowerCase() === 'book')
    return { scope: 'book', title: b.vault.project.title, scenes: visible(b.vault.scenes()) }
  const scene = findScene(b, source)
  if (scene && scene.kind === 'scene' && !isHidden(b, scene.id))
    return { scope: 'scene', title: scene.title, scenes: [scene] }
  const chapter = findChapter(b, source)
  if (chapter)
    return { scope: 'chapter', title: chapter.title, scenes: visible(b.vault.scenes(chapter)) }
  return null
}

/** The script project's chapter for a source chapter: found by its title, or made. */
async function chapterIn(script: Vault, title: string): Promise<BinderNode> {
  const have = script.bookFolders().find((f) => f.node.title === title)
  if (have) return have.node
  return script.createFolder(script.manuscript.id, title)
}

function findIn(script: Vault, ref: string): BinderNode | undefined {
  const byId = script.node(ref)
  if (byId && byId.kind === 'scene') return byId
  const t = ref.trim().toLowerCase()
  return script.scenes().find((n) => n.title.toLowerCase() === t)
}

export const adapt = tool({
  name: 'adapt',
  description:
    'Adapt manuscript prose into a screenplay or stage play in a separate script project. brief: return source prose and adaptation guidance for a scene, chapter or "book", without creating a script or saving preferences. status: return adaptation progress and script scenes whose source prose has changed, without changing either project. outline: create script scenes from a step outline, creating and linking a script project when needed. write: create a script scene or replace an existing script scene’s Fountain text. Read a brief before drafting; use an outline for a chapter or book. The source manuscript prose is unchanged.',
  schema,
  async run(i, ctx) {
    const b = ctx.book
    const p = b.vault.project
    if (adaptedFromOf(p))
      return fail('This is the script: open the book it is adapted from to adapt more of it.')
    const link = linkOf(b)
    const closeness: Closeness = i.closeness ?? link?.closeness ?? 'balanced'
    const format = link?.format ?? i.format ?? adaptationFormat(undefined)
    if (i.action === 'brief') {
      if (!i.source) return fail('Name a scene, a chapter or "book" as source.')
      const src = sourceScenes(b, i.source)
      if (!src) return fail(`No scene or chapter "${i.source}".`)
      const script = await scriptVault(ctx)
      const done = script ? adaptedFrom(script, p.id) : new Map<string, BinderNode[]>()
      const parts: string[] = [
        adaptBrief({ closeness, format, scope: src.scope, lang: p.language }),
        script
          ? `The script project: "${script.project.title}".`
          : 'There is no script project yet: the first outline or write makes it, after asking the writer.',
      ]
      if (src.scope === 'book') {
        // The whole book is too long to send: its outline, then each chapter's brief in turn.
        parts.push(
          'The book, scene by scene (read a chapter’s prose with brief on that chapter):',
          src.scenes
            .map((n) => {
              const synopsis = typeof n.meta.synopsis === 'string' ? n.meta.synopsis : ''
              return `- ${n.title} [${n.id}]${synopsis ? `: ${synopsis}` : ''}${done.has(n.id) ? ' (adapted)' : ''}`
            })
            .join('\n'),
        )
      } else
        for (const n of src.scenes) {
          const text = await readFor(b, n.id)
          const mine = done.get(n.id) ?? []
          const state = mine.length
            ? ` (adapted as ${mine.map((m) => m.title).join(', ')}${mine.some((m) => adaptSourceChanged(m.meta, text)) ? '; changed since' : ''})`
            : ''
          parts.push(`## ${n.title} [${n.id}]${state}\n\n${text.trim()}`)
        }
      return ok(parts.join('\n\n'), `Read ${src.title} to adapt`)
    }

    if (i.action === 'status') {
      const script = await scriptVault(ctx)
      if (!script) return ok('Nothing is adapted yet.', 'No adaptation yet')
      const done = adaptedFrom(script, p.id)
      const lines: string[] = []
      for (const n of b.vault.scenes()) {
        if (isHidden(b, n.id)) continue
        const mine = done.get(n.id)
        if (!mine) continue
        const text = b.vault.bodyOf(n.id)
        for (const m of mine)
          if (adaptSourceChanged(m.meta, text))
            lines.push(`- ${m.title} [${m.id}], from ${n.title}: the prose changed since`)
      }
      const left = b.vault.scenes().filter((n) => !isHidden(b, n.id) && !done.has(n.id)).length
      return ok(
        [
          `"${script.project.title}": ${script.scenes().length} script scenes from ${done.size} of the book's.`,
          lines.length ? `Changed since:\n${lines.join('\n')}` : 'No source has changed since.',
          left ? `${left} scenes of the book are not adapted yet.` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        'Checked the adaptation',
      )
    }

    const wait = askInManual(ctx, 'adapt', i, `Update the script adaptation of ${p.title}?`)
    if (wait) return wait
    if (link && i.closeness && i.closeness !== link.closeness)
      await saveLink(b, { ...link, closeness: i.closeness })

    if (i.action === 'outline') {
      if (!i.steps?.length) return fail('Give the step outline as steps.')
      const src = i.source ? sourceScenes(b, i.source) : null
      if (i.source && !src) return fail(`No scene or chapter "${i.source}".`)
      const got = await scriptVaultOrMake(ctx, i)
      if ('result' in got) return got.result
      const script = got.vault
      const chapter = await chapterIn(
        script,
        src?.scope === 'chapter' ? src.title : script.project.title,
      )
      const made: string[] = []
      for (const step of i.steps) {
        const sources = (step.from ?? [])
          .map((r) => findScene(b, r))
          .filter((n): n is BinderNode => !!n && !isHidden(b, n.id))
        const first = sources[0]
        const meta: Record<string, unknown> = { synopsis: step.summary }
        if (first) Object.assign(meta, fromMeta(p.id, first.id, b.vault.bodyOf(first.id)))
        const n = await script.createScene(
          chapter.id,
          titleOf(step.heading),
          undefined,
          `${step.heading.trim()}\n`,
          meta,
        )
        made.push(`- ${n.title} [${n.id}]: ${step.summary}`)
      }
      return ok(
        `Wrote the step outline into "${script.project.title}" › ${chapter.title}.${got.note}\n${made.join('\n')}\nThe writer can change it on the script's Board; then write each scene in order.`,
        `Outlined ${i.steps.length} script scenes`,
      )
    }

    // write
    if (!i.fountain?.trim()) return fail('Give the script scene as fountain.')
    if (!i.scene) return fail('Name the script scene to fill, or the book’s scene to adapt.')
    const text = `${i.fountain.trim()}\n`
    const existing = await scriptVault(ctx)
    const step = existing ? findIn(existing, i.scene) : undefined
    if (existing && step) {
      const from = readFrom(step.meta)
      const source = from?.project === p.id ? b.vault.node(from.scene) : undefined
      const patch: Record<string, unknown> = {}
      if (source) patch.from_print = sourcePrint(b.vault.bodyOf(source.id))
      await existing.saveScene(step.id, text, patch)
      return ok(`Wrote ${step.title} in "${existing.project.title}".`, `Wrote ${step.title}`)
    }
    const source = findScene(b, i.scene)
    if (!source || source.kind !== 'scene' || isHidden(b, source.id))
      return fail(`No script scene or scene of the book "${i.scene}".`)
    const got = await scriptVaultOrMake(ctx, i)
    if ('result' in got) return got.result
    const script = got.vault
    const parent = b.vault.parentOf(source.id)
    const chapter = await chapterIn(
      script,
      parent && parent.id !== b.vault.manuscript.id ? parent.title : script.project.title,
    )
    const heading = readHeading(text.split('\n')[0] ?? '')
    const n = await script.createScene(
      chapter.id,
      heading.setting && heading.place ? nameCase(heading.place) : source.title,
      undefined,
      text,
      fromMeta(p.id, source.id, b.vault.bodyOf(source.id)),
    )
    return ok(
      `Adapted ${source.title} as ${n.title} in "${script.project.title}" › ${chapter.title}.${got.note}`,
      `Adapted ${source.title}`,
    )
  },
})

export const ADAPT_TOOLS = [adapt]
