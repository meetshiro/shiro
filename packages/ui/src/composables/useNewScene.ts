import {
  sceneDefaults,
  sceneFromTemplate,
  type AvailableTemplate,
  type BinderNode,
  type TextTemplate,
} from '@shiro/core'
import { useI18n } from 'vue-i18n'
import { useNoticesStore } from '../stores/notices'
import { useTemplateQuestionsStore } from '../stores/templateQuestions'
import { useTemplatesStore } from '../stores/templates'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * A scene the writer makes by hand (docs/templates/README.md, “Defaults”), the same from Write, the
 * Board, a chapter's or part's page, the chapter menu and a blank tab: from the template they
 * picked (one from More templates taken into the book first), else from the defaults, the nearest
 * folder's then the book's (`sceneDefaults`), else plain. What the template sets goes in as the
 * scene is made, over the Fields defaults; what it named that the book has no place for is
 * said in a notice. A template the writer picks that asks opens its questions first
 * (docs/templates/README.md, “Questions when an item is made”), and Cancel makes nothing; a default
 * asks nothing and takes its questions' defaults. Scenes Shiro, an import, the Inbox, a process or
 * a plugin makes do not come here: those say what they make.
 */
export function useNewScene() {
  const { t } = useI18n()
  const workspace = useWorkspaceStore()
  const templates = useTemplatesStore()
  const notices = useNoticesStore()
  const questions = useTemplateQuestionsStore()

  async function newScene(
    folderId: string,
    o: { index?: number; title?: string; template?: AvailableTemplate<TextTemplate> | null } = {},
  ): Promise<BinderNode | null> {
    const v = workspace.vault
    if (!v) return null
    const world = workspace.world ?? undefined
    const title = o.title ? { title: o.title } : {}
    // Picked, it asks first: nothing is made, nor taken into the book, until the writer confirms.
    const answers = o.template ? await questions.ask(o.template) : {}
    if (!answers) return null
    const picked = o.template
    const make = async () => {
      const made = picked
        ? await sceneFromTemplate(
            v,
            await templates.take(picked),
            { parentId: folderId, ...title },
            { world, answers, library: templates.items },
          )
        : await sceneDefaults(v, folderId, { world, ...title })
      const node = await v.createScene(folderId, made.title, o.index, made.body, made.meta)
      return { made, node }
    }
    // From a template, one change in the book's history (docs/templates/README.md, “History”).
    const { made, node } = picked ? await templates.action(picked, make) : await make()
    const left = [...made.skipped.fields, ...made.skipped.plotlines]
    if (left.length) notices.say(t('templates.skipped', { names: left.join(', ') }))
    return node
  }

  return { newScene }
}
