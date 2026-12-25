import {
  editedTemplateFiles,
  MemoryFs,
  scenesWithText,
  templateAsBook,
  type BookTemplate,
  type TemplateKeepWords,
  type VaultFs,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, shallowRef } from 'vue'
import { usePluginsStore } from './plugins'
import { useTemplatesStore } from './templates'
import { useWorkspaceStore } from './workspace'

/**
 * Edit template (docs/templates/README.md, “Edit template”): a book template of the writer's opened
 * as a book made from it, in memory (`workspace.holdTemporary`), never in their list of books, on
 * the web as on desktop. The shell shows the banner while it is open; Save template writes the book
 * back to the template's plugin (`my.templates.<id>`), its other language kept; Close lets the book
 * go.
 */

/** The id the temporary book opens under: no project of the writer's has one like it. */
export const TEMPLATE_EDIT_PREFIX = 'template-edit-'

/** What Save template did, for the banner to say. */
export interface TemplateSaved {
  name: string
  /** The scenes whose text a template does not keep, by title. */
  text: string[]
  /** Its own templates that held text, now kept as prompts, by name. */
  prompted: string[]
}

/** Every file of a vault, for whether anything changed since it was opened or saved. */
async function fingerprint(fs: VaultFs, dir = ''): Promise<string> {
  const parts: string[] = []
  if (dir && !(await fs.exists(dir))) return ''
  for (const e of await fs.list(dir)) {
    const path = dir ? `${dir}/${e.name}` : e.name
    // The history is how the book changed, not what it is.
    if (path === '.shiro/history') continue
    if (e.kind === 'file') parts.push(`${path}\n${await fs.read(path)}`)
    else parts.push(await fingerprint(fs, path))
  }
  return parts.join('\u0000')
}

export const useTemplateEditStore = defineStore('templateEdit', () => {
  const workspace = useWorkspaceStore()
  const plugins = usePluginsStore()
  const templates = useTemplatesStore()
  /** The template being edited, as it is installed now, and the book it is open as. */
  const editing = shallowRef<{
    template: BookTemplate
    projectId: string
    language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
    fs: VaultFs
    /** The book's files when it was opened or last saved. */
    mark: string
  } | null>(null)
  /** Whether the open book is the template being edited. */
  const active = computed(() => !!editing.value && workspace.currentId === editing.value.projectId)

  const find = (id: string, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
    templates.forNewProject(language).projects.find((x) => x.id === id) ?? null

  /**
   * Opens a book template of the writer's as a book made from it, with its setup's default
   * answers and no setup screen, and returns the id to open it under; null when it is not one.
   */
  async function start(
    id: string,
    language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
    starter: { chapter: string; scene: string },
  ): Promise<string | null> {
    const t = find(id, language)
    if (!t || !t.plugin?.id.startsWith('my.templates.')) return null
    stop()
    const structures = templates.structuresForNewProject(language)
    const fs = new MemoryFs()
    await templateAsBook(fs, {
      template: t,
      language,
      book: structures.books.find((s) => s.id === t.structure) ?? null,
      scene: structures.scenes.find((s) => s.id === t.sceneStructure) ?? null,
      available: templates.forNewProject(language).items,
      starter,
    })
    const projectId = `${TEMPLATE_EDIT_PREFIX}${t.id}`
    workspace.holdTemporary({ id: projectId, fs, title: t.name })
    editing.value = { template: t, projectId, language, fs, mark: await fingerprint(fs) }
    return projectId
  }

  /** Whether the book changed since it was opened or saved. */
  async function changed(): Promise<boolean> {
    const e = editing.value
    return !!e && (await fingerprint(e.fs)) !== e.mark
  }

  /**
   * Save template: the book back into the template's plugin, its setup as it was, its other
   * language kept, its version up. The text of a scene is never saved: it is named instead.
   */
  async function save(words: TemplateKeepWords): Promise<TemplateSaved | null> {
    const e = editing.value
    const v = workspace.vault
    if (!e || !v || workspace.currentId !== e.projectId) return null
    const text = await scenesWithText(v)
    const t = find(e.template.id, e.language) ?? e.template
    const { files, structures, prompted } = await editedTemplateFiles(
      v,
      t,
      words,
      workspace.world ?? undefined,
    )
    await plugins.saveProjectTemplate(
      { id: t.id, name: t.name, description: t.description },
      files,
      structures,
      { language: e.language, madeFrom: true },
    )
    editing.value = {
      ...e,
      template: find(t.id, e.language) ?? t,
      mark: await fingerprint(e.fs),
    }
    return { name: t.name, text, prompted }
  }

  /** The template's name and description changed in place (Name and look): saved from now on. */
  function refresh() {
    const e = editing.value
    if (e) editing.value = { ...e, template: find(e.template.id, e.language) ?? e.template }
  }

  /** Close without saving: the book is let go, and nothing of it stays. */
  function stop() {
    if (editing.value) workspace.letGo()
    editing.value = null
  }

  return { editing, active, start, changed, save, refresh, stop }
})
