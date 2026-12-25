import {
  LEARN_WHATS,
  outline,
  plainProse,
  readProvenance,
  voiceSample,
  type ExtraTool,
  type LearnWhat,
} from '@shiro/ai'
import { documentText, fileExtension, isDocument, type Entry } from '@shiro/core'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { pdfText } from '../chatUploads'
import { useShiroStore } from './shiro'
import { useWorkspaceStore } from './workspace'

/**
 * What a skill can be made from ("Make a skill from this", docs/ai/skills.md): a part of the book,
 * a Notebook page, folder or file, or any text (a passage, an Inbox item).
 */
export type SkillFrom =
  | { kind: 'book'; title: string }
  | { kind: 'chapter' | 'scene'; id: string; title: string }
  | { kind: 'entry'; id: string; title: string }
  | { kind: 'folder'; dir: string; title: string }
  | { kind: 'file'; path: string; title: string }
  | { kind: 'text'; text: string; title: string; own?: boolean }

/** The text a skill is learned from, and whether the writer wrote it. */
export interface SkillText {
  text: string
  /** The writer's own book: its voice is a voice; anything else gives a style. */
  own: boolean
}

/** A Notebook file's text: a PDF page by page, a document as Markdown, else nothing. */
async function fileText(path: string): Promise<string> {
  const world = useWorkspaceStore().world
  if (!world) return ''
  const data = await world.fs.readBytes(path).catch(() => null)
  if (!data) return ''
  if (fileExtension(path) === 'pdf') return pdfText(data).catch(() => '')
  return (await documentText(path, data).catch(() => null))?.text ?? ''
}

/** A Notebook page: its name, its notes, and the text of the documents kept on it. */
async function entryText(e: Entry): Promise<string> {
  const files: string[] = []
  for (const m of e.media) {
    if (!isDocument(m) && fileExtension(m) !== 'pdf') continue
    const t = await fileText(m)
    if (t.trim()) files.push(t.trim())
  }
  return [`# ${e.name}`, e.body.trim(), ...files].filter(Boolean).join('\n\n')
}

/**
 * The text of a source, whole. Scenes Shiro is kept from, and sentences Shiro wrote or rewrote,
 * are left out of the book's own text, so a voice learned from it is the writer's.
 */
export async function textOfSource(from: SkillFrom): Promise<SkillText> {
  const workspace = useWorkspaceStore()
  if (from.kind === 'text') return { text: from.text, own: !!from.own }
  if (from.kind === 'file') return { text: await fileText(from.path), own: false }
  if (from.kind === 'entry') {
    const e = workspace.world?.get(from.id)
    return { text: e ? await entryText(e) : '', own: false }
  }
  if (from.kind === 'folder') {
    const w = workspace.world
    const inside = (w?.list(undefined, { pages: true }) ?? []).filter((e) =>
      e.path.startsWith(`${from.dir}/`),
    )
    const texts: string[] = []
    for (const e of inside) texts.push(await entryText(e))
    return { text: texts.filter((t) => t.trim()).join('\n\n'), own: false }
  }
  const b = useShiroStore().book()
  if (!b) return { text: '', own: true }
  const rows = outline(b).filter((r) => !r.hidden && r.words > 0)
  const under =
    from.kind === 'book'
      ? null
      : new Set(
          from.kind === 'scene'
            ? [from.id]
            : b.vault.scenes(b.vault.node(from.id) ?? b.vault.manuscript).map((s) => s.id),
        )
  const ids = rows.filter((r) => !under || under.has(r.id)).map((r) => r.id)
  const provenance = await readProvenance(b.vault).catch(() => [])
  const s = voiceSample(b, ids, { provenance, maxWords: Number.POSITIVE_INFINITY })
  return { text: plainProse(s.text), own: true }
}

/** "Make a skill from this": the source the dialog is open on, and what to learn, if asked. */
export const useMakeSkillStore = defineStore('makeSkill', () => {
  const asking = ref<{ from: SkillFrom; what?: LearnWhat; other?: string } | null>(null)
  /** Opens the dialog on a source; the chat may say what to learn already. */
  function open(from: SkillFrom, what?: LearnWhat, other?: string) {
    asking.value = { from, ...(what ? { what } : {}), ...(other ? { other } : {}) }
  }

  /**
   * The chat's way in (pick 1C): Shiro opens the dialog on what the writer named, with what to
   * learn picked. The writer still starts it, seeing the cost, and edits the skill before keeping
   * it, so the tool changes nothing by itself.
   */
  function chatTools(): ExtraTool[] {
    const workspace = useWorkspaceStore()
    if (!workspace.vault) return []
    return [
      {
        spec: {
          name: 'make_skill',
          description:
            'Open “Make a skill from this” for the writer, when they ask to make, learn or build a skill (a voice, a style, a structure, a checklist, facts) from their book, a chapter, a scene, a Notebook page or folder, a file they added to their message, or some text. It opens the dialog with what to learn picked; the writer starts it, sees what it costs, and edits the skill before keeping it. They can also add it to a skill they already have there. Never write the skill yourself with the skill tool when they ask for this.',
          parameters: {
            type: 'object',
            properties: {
              from: {
                type: 'string',
                enum: ['book', 'chapter', 'scene', 'entry', 'folder', 'file', 'text'],
                description:
                  'book: the whole book. chapter, scene: by id or title in `id`. entry: a Notebook page by name or id in `id`. folder: a Notebook folder path in `id` (Lore, Lore/Magic). file: a file added to the message or kept in the Notebook, by its path in `id`. text: the words in `text`.',
              },
              id: { type: 'string' },
              text: { type: 'string', description: 'With from text: the words to learn from.' },
              title: {
                type: 'string',
                description: 'With from text or file: a short name for it.',
              },
              what: { type: 'string', enum: LEARN_WHATS },
              other: {
                type: 'string',
                description: 'With what other: what to take from it, in the writer’s words.',
              },
            },
            required: ['from'],
          },
        },
        source: 'Shiro',
        readOnly: true,
        async run(input) {
          const i = (input ?? {}) as Record<string, unknown>
          const s = (k: string) => (typeof i[k] === 'string' ? (i[k] as string).trim() : '')
          const what = LEARN_WHATS.find((w) => w === i.what)
          const id = s('id')
          const v = workspace.vault
          let from: SkillFrom | null = null
          if (i.from === 'book') from = { kind: 'book', title: v?.project.title ?? '' }
          else if ((i.from === 'chapter' || i.from === 'scene') && v) {
            const kind = i.from === 'scene' ? 'scene' : 'folder'
            // Chapters are the folders the scenes sit in.
            const chapters = [
              ...new Map(
                v.scenes().flatMap((x) => {
                  const c = v.chapterOf(x.id)
                  return c ? [[c.id, c] as const] : []
                }),
              ).values(),
            ]
            const n =
              v.node(id) ??
              (kind === 'scene' ? v.scenes() : chapters).find(
                (x) => x.title.toLowerCase() === id.toLowerCase(),
              )
            if (n) from = { kind: i.from, id: n.id, title: n.title }
          } else if (i.from === 'entry') {
            const e = workspace.world?.get(id) ?? workspace.world?.find(id)
            if (e) from = { kind: 'entry', id: e.id, title: e.name }
          } else if (i.from === 'folder' && id) from = { kind: 'folder', dir: id, title: id }
          else if (i.from === 'file' && id)
            from = { kind: 'file', path: id, title: s('title') || id.split('/').pop()! }
          else if (i.from === 'text' && s('text'))
            from = { kind: 'text', text: s('text'), title: s('title') || s('text').slice(0, 40) }
          if (!from) throw new Error(`Found nothing to learn from as “${id}”.`)
          open(from, what, s('other') || undefined)
          return `The “Make a skill” dialog is open on “${from.title}”${what ? ` with ${what} picked` : ''}. The writer starts it there and edits the skill before keeping it: say so in one line, and do not write the skill yourself.`
        },
      },
    ]
  }

  return { asking, open, chatTools }
})
