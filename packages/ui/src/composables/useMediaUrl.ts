import type { VaultFs } from '@shiro/core'
import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'

const TYPES: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  apng: 'image/apng',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
  aac: 'audio/aac',
  opus: 'audio/ogg',
  pdf: 'application/pdf',
}

export function mimeOf(path: string): string {
  return TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream'
}

const xml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`).slice(0, 80)

/**
 * A picture that names a file the device cannot read (gone from Shiro Cloud, or not downloaded
 * yet), shown where the file would be: never a blank tile or a broken image.
 */
export function missingFileUrl(path: string, note: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200"><rect x="1" y="1" width="318" height="198" rx="8" fill="rgb(138,138,138)" fill-opacity="0.08" stroke="rgb(138,138,138)" stroke-opacity="0.5" stroke-dasharray="6 5"/><text x="160" y="96" text-anchor="middle" font-family="system-ui, sans-serif" font-size="15" fill="rgb(111,111,111)">${xml(name)}</text><text x="160" y="122" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" fill="rgb(138,138,138)">${xml(note)}</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/**
 * Object URLs for media files in a vault, read through the file system so desktop and web work the
 * same way. URLs are revoked when the component goes away.
 */
export function useMediaUrls(fs: () => VaultFs | null | undefined, paths: Ref<string[]>) {
  const urls = ref<Record<string, string>>({})
  const made: string[] = []
  const { t } = useI18n()
  watch(
    paths,
    async (list) => {
      const f = fs()
      if (!f) return
      for (const p of list) {
        if (urls.value[p]) continue
        try {
          const bytes = await f.readBytes(p)
          const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeOf(p) }))
          made.push(url)
          urls.value = { ...urls.value, [p]: url }
        } catch {
          // A file the device cannot read shows by its name.
          urls.value = { ...urls.value, [p]: missingFileUrl(p, t('missingFile')) }
        }
      }
    },
    { immediate: true },
  )
  onBeforeUnmount(() => made.forEach((u) => URL.revokeObjectURL(u)))
  return urls
}

/** Reads a file the writer picked or dropped. */
export async function fileBytes(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer())
}
