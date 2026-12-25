import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../stores/workspace'
import type { ForYouItem } from './forYou'

/** The line an item of For you reads as: in the Inbox's list, and as a system notice. */
export function useForYouLine() {
  const { t } = useI18n()
  const workspace = useWorkspaceStore()

  const docTitle = (id: string | null) => {
    void workspace.version
    return (id && workspace.vault?.node(id)?.title) || t('forYou.theBook')
  }

  function line(x: ForYouItem): string {
    const by = x.by || t('forYou.someone')
    const doc = docTitle(x.doc)
    switch (x.kind) {
      case 'mention':
        return t('forYou.line.mention', { by, doc })
      case 'note':
        return t('forYou.line.note', { doc })
      case 'reply':
        return t('forYou.line.reply', { by, doc })
      case 'proposal':
        return x.doc
          ? t('forYou.line.proposal', { by, doc })
          : t('forYou.line.proposalBook', { by })
      case 'readers':
        return t('forYou.line.readers', { by, doc, n: x.n ?? 1 }, x.n ?? 1)
      case 'take':
        return t('forYou.line.take', { by, doc, name: x.text })
    }
  }

  return { line, docTitle }
}
