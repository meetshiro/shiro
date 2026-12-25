import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { bookLocale, wordsIn } from '../../i18n/messages'
import { useTemplateEditStore } from '../../stores/templateEdit'

/**
 * Edit template on a book template of the writer's (docs/templates/README.md, “Edit template”):
 * opens it as a book made from it, in the interface's language, on Write. An item template keeps
 * the Edit template dialog.
 */
export function useEditAsBook() {
  const { t, locale } = useI18n()
  const router = useRouter()
  const edit = useTemplateEditStore()
  return async (id: string): Promise<boolean> => {
    const language = bookLocale(locale.value)
    const inText = await wordsIn(t, language)
    const projectId = await edit.start(id, language, {
      chapter: inText('write.firstChapter'),
      scene: inText('write.firstScene'),
    })
    if (!projectId) return false
    await router.push({ name: 'lens', params: { projectId, lens: 'write' } })
    return true
  }
}
