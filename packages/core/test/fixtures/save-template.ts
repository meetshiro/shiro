import { expect } from 'vitest'
import {
  applyBookTemplate,
  bookOf,
  EDITIONS_FILE,
  builtinTemplates,
  MemoryFs,
  notebookRoot,
  parseBookTemplate,
  setupOf,
  templateBook,
  templateStructures,
  tipsOf,
  Vault,
  World,
  type BinderNode,
  type BookTemplate,
  type ItemTemplate,
  type TemplateKeep,
} from '../../src'

// Save project as template and back (docs/templates/README.md, “Save project as template”): a book
// made from a template, the book its saved template makes, and what the two are set up with, to
// compare.

// A scene's tips as one text, to look for a template's question in (docs/templates/README.md, “The
// scene's plan”).
export const tipText = (meta: Record<string, unknown>): string =>
  tipsOf(meta)
    .map((t) => t.text)
    .join('\n')

export const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
export const words = {
  role: {
    lead: 'Lead {n}',
    supporting: 'Supporting {n}',
    mentioned: 'Mentioned {n}',
    new: 'New {n}',
  },
  pov: { question: 'Points of view', one: 'One', turns: 'The leads in turn' },
}
export const nothing: TemplateKeep = {
  binder: false,
  extensions: false,
  labels: false,
  compile: false,
  structures: false,
}
export const everything: TemplateKeep = {
  binder: true,
  synopses: false,
  cast: true,
  pov: true,
  extensions: true,
  labels: true,
  compile: true,
  styles: true,
  structures: true,
  setup: true,
  templates: true,
  fields: true,
  kinds: true,
  keywords: true,
  plotlines: true,
  names: true,
  details: true,
  goals: true,
}
export const library = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  builtinTemplates(lang).filter((x) => x.kind !== 'book') as ItemTemplate[]
export const romance = () => builtinTemplates('en').find((t) => t.id === 'romance') as BookTemplate

/** A book made from a template, as New project makes it, with these answers. */
export async function bookFrom(
  t: BookTemplate,
  answers: Record<string, string> = {},
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
) {
  const v = await Vault.create(new MemoryFs(), {
    title: 'High Water',
    book: templateBook(t),
    language,
  })
  const { book, scene } = templateStructures(t, language)
  await applyBookTemplate(v, {
    template: t,
    book,
    scene,
    target: t.target,
    start: t.start,
    starter,
    available: library(language),
    answers,
  })
  return v
}

/** A book from a saved template's files, which must read with no problem. */
export async function bookFromSaved(
  files: Record<string, string>,
  answers: Record<string, string> = {},
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
) {
  const r = parseBookTemplate(files, 'saved', language)
  expect(r.problems).toEqual([])
  return bookFrom(r.template!, answers, language)
}

/** Every file under a folder, by path, with its text. */
export async function filesUnder(v: Vault, dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  if (!(await v.fs.exists(dir))) return out
  for (const e of await v.fs.list(dir)) {
    const path = `${dir}/${e.name}`
    if (e.kind === 'file') out[path] = await v.fs.read(path)
    else Object.assign(out, await filesUnder(v, path))
  }
  return out
}

/** What a book is set up with, never its text: what a round trip compares. */
export async function setUp(v: Vault) {
  const p = v.project
  const world = await World.open(v.fs, notebookRoot(p))
  const tree = (n: BinderNode): unknown => ({
    title: n.title,
    ...(n.kind === 'folder' && typeof n.meta.template === 'string'
      ? { template: n.meta.template }
      : {}),
    ...(n.kind === 'folder' && typeof n.meta.chapter_template === 'string'
      ? { chapterTemplate: n.meta.chapter_template }
      : {}),
    children: n.children.map(tree),
  })
  return {
    book: bookOf(p),
    structure: p.structure,
    sceneStructure: p.scene_structure,
    labels: p.labels,
    statuses: p.statuses,
    keywords: p.keywords,
    fields: p.fields,
    plotlines: p.plotlines,
    extensions: p.extensions,
    names: p.names,
    details: p.details,
    goals: p.goals,
    defaults: p.template_defaults,
    setup: setupOf(p),
    povTurns: p.pov_turns,
    templates: await filesUnder(v, 'Templates'),
    compile: await filesUnder(v, '.shiro/compile'),
    editions: (await v.fs.exists(EDITIONS_FILE)) ? await v.fs.read(EDITIONS_FILE) : null,
    styles: await filesUnder(v, '.shiro/styles'),
    publish: p.publish,
    kinds: await filesUnder(v, '.shiro/kinds'),
    binder: v.manuscript.children.map(tree),
    notes: v.notes.children.map((n) => ({
      title: n.title,
      slot: n.meta.slot,
      template: n.meta.template,
    })),
    cast: p.cast,
    world: world
      .list()
      .map((e) => ({ name: e.name, kind: e.kind, slot: e.data.slot }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  }
}
