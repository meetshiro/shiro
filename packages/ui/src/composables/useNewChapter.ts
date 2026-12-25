import {
  createChapterFromTemplate,
  createDefaultChapter,
  startPart,
  type AvailableTemplate,
  type ChapterFromTemplate,
  type ChapterTemplate,
  type StartedPart,
} from '@shiro/core'
import { useI18n } from 'vue-i18n'
import { useNoticesStore } from '../stores/notices'
import { useTemplateQuestionsStore } from '../stores/templateQuestions'
import { useTemplatesStore } from '../stores/templates'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * A chapter the writer makes by hand (docs/templates/README.md, “Chapter templates”), the same from
 * Write, the Board, a part's page and the outline's menus: from the chapter template they picked
 * (one from More templates taken into the book first, with the scene and note templates it names),
 * else from the defaults, the part's then the book's (`createDefaultChapter`), else plain, with a
 * first scene made as New scene makes one. A new part with nothing to take in gets its first
 * chapter the same way. What the
 * template named that the book has no place for is said in a notice. A chapter template the
 * writer picks that asks opens its questions first (docs/templates/README.md,
 * “Questions when an item is made”), and Cancel makes nothing; a default asks nothing. Chapters an
 * import, a process or Shiro's AI tools make do not come here.
 */
export function useNewChapter() {
  const { t } = useI18n()
  const workspace = useWorkspaceStore()
  const templates = useTemplatesStore()
  const notices = useNoticesStore()
  const questions = useTemplateQuestionsStore()

  function report(made: ChapterFromTemplate) {
    const left = [...made.skipped.fields, ...made.skipped.plotlines]
    if (left.length) notices.say(t('templates.chapter.skipped', { names: left.join(', ') }))
    if (made.skipped.templates.length)
      notices.say(t('templates.chapter.missing', { names: made.skipped.templates.join(', ') }))
  }

  /**
   * A new chapter in `parentId` (a part, or the manuscript), at `index` there or at its end.
   * `firstScene: false` leaves a plain chapter empty (the Board's new column).
   */
  async function newChapter(
    parentId: string,
    o: {
      index?: number
      template?: AvailableTemplate<ChapterTemplate> | null
      firstScene?: boolean
    } = {},
  ): Promise<ChapterFromTemplate | null> {
    const v = workspace.vault
    if (!v) return null
    const world = workspace.world ?? undefined
    const place = o.index !== undefined ? { index: o.index } : {}
    const scene = o.firstScene === false ? { firstScene: false } : {}
    const answers = o.template ? await questions.ask(o.template) : {}
    if (!answers) return null
    const picked = o.template
    // From a template, one change in the book's history, its copy into the book included
    // (docs/templates/README.md, “History”).
    const made = picked
      ? await templates.action(picked, async () =>
          createChapterFromTemplate(
            v,
            await templates.take(picked),
            { parentId, ...place },
            { world, ...scene, answers, library: templates.items },
          ),
        )
      : await createDefaultChapter(v, parentId, { world, ...place, ...scene })
    report(made)
    workspace.touch()
    return made
  }

  /**
   * A new part where the writer is (`from`: the scene, chapter or part they are at), taking in
   * what follows it (`startPart`); with nothing to take, its first chapter is made as New chapter
   * makes one.
   */
  async function newPart(from?: string): Promise<StartedPart | null> {
    const v = workspace.vault
    if (!v) return null
    const started = await startPart(v, from, { world: workspace.world ?? undefined })
    if (started.made) report(started.made)
    workspace.touch()
    return started
  }

  return { newChapter, newPart }
}
