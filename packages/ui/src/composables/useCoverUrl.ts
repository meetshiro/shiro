import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * The open book's cover as an image URL, read from its file; null while there is none or it
 * can't be read. A replaced cover keeps its path (`assets/cover.jpg`), so `version` reads it again.
 */
export function useCoverUrl(path: Ref<string | null>): Ref<string | null> {
  const workspace = useWorkspaceStore()
  const url = ref<string | null>(null)
  const release = () => {
    if (url.value) URL.revokeObjectURL(url.value)
    url.value = null
  }
  watch(
    () => [path.value, workspace.vault, workspace.version] as const,
    async ([p, v]) => {
      if (!p || !v) return release()
      try {
        const data = await v.fs.readBytes(p)
        if (p !== path.value) return
        release()
        url.value = URL.createObjectURL(
          new Blob([new Uint8Array(data)], {
            type: /\.png$/i.test(p)
              ? 'image/png'
              : /\.webp$/i.test(p)
                ? 'image/webp'
                : 'image/jpeg',
          }),
        )
      } catch {
        release()
      }
    },
    { immediate: true },
  )
  onBeforeUnmount(release)
  return url
}
