import { vaultsZip, type ProjectSummary, type ZipFolder } from '@shiro/core'
import type { Backend } from '../backend/types'

const safe = (s: string) => s.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Book'

/**
 * Projects as one zip, each the Markdown vault Shiro reads (`.shiro` included), so Import brings
 * any of them back whole. A series' books sit inside the series' folder with its shared World and
 * Research, as on disk, so a book of a series keeps its World. `step` hears how many are read.
 */
export async function projectsZip(
  backend: Pick<Backend, 'fs' | 'groups'>,
  list: readonly Pick<ProjectSummary, 'id' | 'title' | 'series'>[],
  step?: (done: number) => void,
): Promise<Uint8Array> {
  const used = new Set<string>()
  const unique = (name: string) => {
    let out = safe(name)
    for (let k = 2; used.has(out); k++) out = `${safe(name)} (${k})`
    used.add(out)
    return out
  }
  const folders: ZipFolder[] = []
  /** Each series' folder in the zip, by the series' id, written once for all its books. */
  const seriesAt = new Map<string, string>()
  for (const [i, p] of list.entries()) {
    const fs = await backend.fs(p.id)
    const series = p.series
      ? (await backend.groups?.(p.id))?.find((g) => g.file.level === 'series')
      : undefined
    if (series) {
      let at = seriesAt.get(series.file.id)
      if (!at) {
        at = unique(series.file.name)
        seriesAt.set(series.file.id, at)
        // Its shared World, Research and settings, without the books: those selected follow.
        folders.push({ fs: series.fs, folder: at, skip: series.members.map((m) => m.folder) })
      }
      const own = series.members.find((m) => m.id === p.id)?.folder ?? safe(p.title)
      folders.push({ fs, folder: `${at}/${own}` })
    } else folders.push({ fs, folder: unique(p.title) })
    step?.(i + 1)
  }
  return vaultsZip(folders)
}
