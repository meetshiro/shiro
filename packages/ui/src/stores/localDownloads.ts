import { onScopeDispose, ref, shallowRef } from 'vue'
import type { Download, LocalModels } from '../backend/types'

function same(a: Download, b: Download) {
  return (
    a.file === b.file &&
    a.state === b.state &&
    a.waiting === b.waiting &&
    a.done === b.done &&
    a.total === b.total &&
    a.error === b.error &&
    a.url === b.url &&
    a.sha256 === b.sha256
  )
}

/** Keep the menus up to date even if Settings closes before the transfer finishes. */
export function localDownloads(local: LocalModels | undefined, refresh: () => Promise<void>) {
  const downloads = shallowRef<Download[]>([])
  const error = ref('')
  let timer: ReturnType<typeof setTimeout> | undefined
  const started = new Set<string>()
  let generation = 0
  let disposed = false
  onScopeDispose(() => {
    disposed = true
    clearTimeout(timer)
  })

  // Only progress crosses the bridge each second. Scan the directory once when a
  // transfer leaves the list, including one completed before its first progress poll.
  async function poll() {
    if (!local || disposed) return
    clearTimeout(timer)
    const id = ++generation
    try {
      const list = (await local.downloads()).filter((d) => /\.gguf$/i.test(d.file))
      if (id !== generation || disposed) return
      const gone = (file: string) => !list.some((d) => d.file === file)
      if ([...started].some(gone) || downloads.value.some((d) => gone(d.file))) await refresh()
      if (id !== generation || disposed) return
      started.clear()
      // A stalled connection or a long prefix check can return the same snapshot
      // for minutes. Leave the model list and its component tree untouched.
      const previous = downloads.value
      if (list.length !== previous.length || list.some((d, i) => !same(d, previous[i]!)))
        downloads.value = list
      error.value = ''
    } catch (e) {
      if (id !== generation || disposed) return
      error.value = String(e instanceof Error ? e.message : e)
    }
    if (
      started.size ||
      downloads.value.some((d) => d.state === 'running' || d.state === 'checking')
    )
      timer = setTimeout(() => void poll(), 1000)
  }

  async function download(url: string, file: string, sha256?: string) {
    if (!local) return
    await local.download(url, file, sha256)
    started.add(file)
    await poll()
  }
  return { downloads, downloadError: error, refreshDownloads: poll, download }
}
