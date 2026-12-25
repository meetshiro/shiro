import { defaultExtensions, extensionsOn } from '../book'
import { parseFile, serializeFile } from '../vault/frontmatter'
import type { VaultFs } from '../vault/fs'
import { Vault } from '../vault/vault'
import type { World } from '../world/world'
import type { BookStructure, SceneStructure } from '../structures/parse'
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import {
  applyBookTemplate,
  bookTemplateFiles,
  templateBook,
  type TemplateKeep,
  type TemplateKeepWords,
} from './apply'
import type { BookTemplate, ItemTemplate } from './parse'
import { textParagraphs } from './prompts'

// Edit template (docs/templates/README.md, “Edit template”): a template of the writer's opened as a
// book made from it, which the writer edits with the tools they know, and saved back to the
// template. The book lives in memory and is thrown away once saved or closed: it is never one of
// the writer's.

/** What a template opened as a book is made with: what New project would choose by default. */
export interface TemplateAsBook {
  template: BookTemplate
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** Its book and scene structures, as New project finds them (`structuresForNewProject`). */
  book: BookStructure | null
  scene: SceneStructure | null
  /** Scene, entry and note templates its binder can name, besides its own. */
  available?: ItemTemplate[]
  /** Titles for a book with no binder and no structure to start from, in its language. */
  starter: { chapter: string; scene: string }
}

/**
 * A book made from a template, as New project would make it with every default and no setup
 * screen: the setup's default answers, its target, its start and its extensions, in `fs` (a
 * memory one, so it is never in the writer's list of books).
 */
export async function templateAsBook(fs: VaultFs, o: TemplateAsBook): Promise<Vault> {
  const t = o.template
  const v = await Vault.create(fs, {
    title: t.name,
    book: templateBook(t),
    start: true,
    language: o.language,
  })
  await applyBookTemplate(v, {
    template: t,
    book: o.book,
    scene: o.scene,
    target: t.target,
    start: t.start,
    starter: o.starter,
    available: o.available ?? [],
    answers: Object.fromEntries(t.ask.map((q) => [q.id, q.default])),
  })
  return v
}

/**
 * The scenes whose text holds more than prompts and headings, by title: a template keeps none of
 * it (docs/templates/README.md, “No text”), so Save template names them and saves without it.
 */
export async function scenesWithText(v: Vault): Promise<string[]> {
  const out: string[] = []
  for (const s of v.scenes()) {
    const doc = await v.readScene(s.id)
    const script = (v.project.format ?? 'prose') !== 'prose'
    if (textParagraphs(doc.body, { script }).length) out.push(s.title)
  }
  return out
}

/** What Save template keeps of the book: everything a template can hold, and its setup. */
const EDIT_KEEP: TemplateKeep = {
  binder: true,
  synopses: true,
  sceneMeta: true,
  cast: true,
  // The setup is the template's, which a book cannot edit: no question is added to it.
  pov: false,
  setup: true,
  extensions: true,
  labels: true,
  compile: true,
  styles: true,
  structures: true,
  templates: true,
  fields: true,
  kinds: true,
  keywords: true,
  plotlines: true,
  names: true,
  details: true,
  goals: true,
}

/**
 * Save template: the files of `template` made again from the book it was opened as (`Edit
 * template`), in the book's language, under its own name, description, shelf group and icon,
 * with its setup as it was and the way its books start (`start`). A template whose outline comes
 * from its structure or its beat cards keeps it so: the chapters the book shows are the ones a new
 * book gets, not a binder of its own. `mergeTemplateLanguages` then keeps its other language.
 */
export async function editedTemplateFiles(
  v: Vault,
  template: BookTemplate,
  words: TemplateKeepWords,
  open?: World,
): Promise<{
  files: Record<string, string>
  structures: Record<string, string>
  /** Its own templates that held text, kept as prompts. */
  prompted: string[]
}> {
  const out = await bookTemplateFiles(
    v,
    {
      id: template.id,
      name: template.name,
      ...(template.description ? { description: template.description } : {}),
      ...(template.category ? { category: template.category } : {}),
      ...(template.icon ? { icon: template.icon } : {}),
    },
    EDIT_KEEP,
    words,
    template,
    open,
  )
  const head = parseFile(out.files['template.md']!)
  // Extensions it never named, still the ones its books get anyway, stay unnamed.
  const plain =
    !template.extensions &&
    JSON.stringify(extensionsOn(v.project)) ===
      JSON.stringify(defaultExtensions({ fiction: template.fiction, genre: template.genre }))
  out.files['template.md'] = serializeFile(
    {
      ...head.data,
      start: template.start === 'structure' ? undefined : template.start,
      ...(plain ? { extensions: undefined } : {}),
    },
    head.body,
    head.yaml,
  )
  const binder = out.files['binder.yaml']
  if (binder !== undefined && !template.binder?.folders.length) {
    const {
      parts: _p,
      chapters: _c,
      ...rest
    } = (parseYaml(binder) ?? {}) as Record<string, unknown>
    void _p
    void _c
    if (Object.keys(rest).length) out.files['binder.yaml'] = stringifyYaml(rest, { lineWidth: 0 })
    else delete out.files['binder.yaml']
  }
  return out
}
