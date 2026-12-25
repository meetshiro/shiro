import { watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../backend/types'
import { useNoticesStore } from '../stores/notices'
import { useWorkspaceStore } from '../stores/workspace'

/** How long the notice of an agent's export stays: long enough to reach for its download. */
const EXPORTED_MS = 20_000
/** The file can reach this device a moment after Shiro Cloud said it was made. */
const FILE_WAIT_MS = 8000

const MIMES: Record<string, string> = {
  epub: 'application/epub+zip',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  zip: 'application/zip',
  html: 'text/html',
  md: 'text/markdown',
  txt: 'text/plain',
}

/**
 * An outside agent exported the open cloud book (Shiro Cloud says so, `cloud.state.exported`): the
 * writer sees it, "Claude exported The Light at Heron Point.epub", with the file to download, so
 * an export asked for in the agent's chat is never done out of their sight.
 */
export function useAgentExports() {
  const backend = useBackend()
  const cloud = backend.cloud
  if (!cloud) return
  const { t } = useI18n()
  const notices = useNoticesStore()
  const workspace = useWorkspaceStore()

  async function bytesOf(path: string): Promise<Uint8Array | null> {
    const end = Date.now() + FILE_WAIT_MS
    for (;;) {
      const fs = workspace.vault?.fs
      const data = await fs?.readBytes(path).catch(() => null)
      if (data?.length) return data
      if (Date.now() >= end) return null
      await new Promise((r) => setTimeout(r, 400))
    }
  }

  async function download(name: string, path: string) {
    const data = await bytesOf(path)
    if (!data) return
    if (backend.saveFile) {
      await backend.saveFile(name, data)
      return
    }
    const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([data as BlobPart], { type: MIMES[ext] ?? 'application/octet-stream' }),
    )
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  watch(
    () => cloud.state.exported,
    (x) => {
      if (!x || x.id !== workspace.currentId) return
      notices.say({
        key: `agent-export:${x.path}`,
        text: t('agentNews.exported', { by: x.by, file: x.name }),
        colour: 'indigo',
        ms: EXPORTED_MS,
        action: { label: t('agentNews.download'), run: () => void download(x.name, x.path) },
      })
    },
  )
}
