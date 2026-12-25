import { bookVariables, templateText } from '@shiro/core'
import { useI18n } from 'vue-i18n'
import { useTemplatesStore } from '../stores/templates'
import { useWorkspaceStore } from '../stores/workspace'
import { useDeskTabs } from './useDeskTabs'
import { useNewScene } from './useNewScene'

/**
 * A new scene or note, opened in a new tab (or in the blank tab it was made from). The new tab's
 * picker names it after what was typed; unnamed, its title is selected to be named.
 */
export function useNewDoc() {
  const { t } = useI18n()
  const workspace = useWorkspaceStore()
  const tabs = useDeskTabs()
  const templates = useTemplatesStore()
  const { newScene: makeScene } = useNewScene()

  /** A scene after the one last written in, else at the end of the first chapter. */
  async function newScene(name = '') {
    const v = workspace.vault
    if (!v) return
    const last = tabs.lastOf('write') ?? workspace.lastScene
    const anchor = last && v.node(last)?.kind === 'scene' ? last : null
    const parent = anchor ? v.parentOf(anchor) : undefined
    let parentId: string
    let index: number | undefined
    if (parent && anchor) {
      parentId = parent.id
      index = parent.children.findIndex((c) => c.id === anchor) + 1
    } else {
      const first = v.outline().chapters[0]
      parentId =
        first?.id ??
        (await v.createFolder(v.manuscript.id, v.chapterTitle(1), undefined, { auto: true })).id
    }
    // The folder's or the book's default scene template, as everywhere a scene is made by hand.
    const node = await makeScene(parentId, { index, ...(name ? { title: name } : {}) })
    if (!node) return
    workspace.touch()
    // A scene Shiro numbered is written first: Write puts the caret in its text as it opens. One to
    // be named, or unnamed, has its title selected (docs/specs/2026-11-22-scene-names.md).
    const naming = v.sceneNaming(node)
    await showNewDoc(node.id, !name && (!naming || naming === 'title'))
  }

  async function newNote(name = '') {
    const v = workspace.vault
    if (!v) return
    // The book's default note template (docs/templates/README.md, “Defaults”), else a plain note. A
    // default asks nothing: its questions take their defaults (4.2).
    const template = templates.defaultNote()
    const title = name || template?.name || t('notes.untitled')
    const body = template
      ? templateText(
          template,
          await bookVariables(v, { title, world: workspace.world ?? undefined }),
          { library: templates.items },
        )
      : ''
    const node = await v.createScene(v.notes.id, title, undefined, body)
    workspace.touch()
    await showNewDoc(node.id, !name)
  }

  async function showNewDoc(id: string, select: boolean) {
    await tabs.open(id, { newTab: true })
    if (!select) return
    // Write reads the new scene before its title shows: wait for it, then select it.
    const name = workspace.vault?.node(id)?.title
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    for (let i = 0; i < 60; i++) {
      const field = document.querySelector<HTMLInputElement>('.scene-title')
      // A name Shiro gave shows as the field's placeholder, the field empty.
      if (field && (field.value === name || (!field.value && field.placeholder === name))) {
        field.focus()
        field.select()
        // Write just opened (from a blank tab) puts the caret in the text a frame later: keep the
        // title, unless the writer has moved on.
        for (let j = 0; j < 10; j++) {
          await frame()
          const now = document.activeElement
          if (!field.isConnected) return
          if (now === field) continue
          if (now && now !== document.body && !now.closest('.ProseMirror')) return
          field.focus()
          field.select()
        }
        return
      }
      await frame()
    }
  }

  return { newScene, newNote }
}
