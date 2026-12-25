import { planMarkdown, planText } from './folder'
import { planOdt, planRtf } from './documents'
import { isNovelcrafter, planNovelcrafter, sourceFromZip } from './novelcrafter'
import type { ImportPlan, ImportSource } from './plan'
import { isScrivener, planScrivener } from './scrivener'
import { isShiro, planShiro } from './shiro'
import { planFdx, planFountain } from './script'
import { planWord, type WordOptions } from './word'

export * from './carnet'
export * from './codex'
export * from './decode'
export * from './documents'
export * from './folder'
export * from './fromapps'
export * from './into'
export * from './novelcrafter'
export * from './plan'
export * from './rtf'
export * from './script'
export * from './scrivener'
export * from './shiro'
export * from './templatefiles'
export * from './word'
export * from './zip'

/**
 * Reads any supported source: a Shiro project (folder or .zip), a .scriv package, a Novelcrafter
 * export (folder or .zip), a .docx, a Markdown folder or a text file. `project` picks one of the
 * Shiro projects a source holds; `series` offers a series whose folder it holds whole.
 */
export async function planImport(
  source: ImportSource,
  opts: WordOptions & { project?: string; series?: boolean } = {},
): Promise<ImportPlan> {
  if (isShiro(source)) return planShiro(source, opts)
  if (isScrivener(source)) return planScrivener(source)
  if (isNovelcrafter(source)) return planNovelcrafter(source)
  const single = source.files.length === 1 ? source.files[0]! : null
  if (single && /\.zip$/i.test(single))
    return planImport(sourceFromZip(source.name, await source.read(single)), opts)
  if (single && /\.docx$/i.test(single))
    return planWord(source.name, await source.read(single), opts)
  if (single && /\.(fountain|spmd)$/i.test(single))
    return planFountain(source.name, await source.read(single))
  if (single && /\.fdx$/i.test(single)) return planFdx(source.name, await source.read(single))
  if (single && /\.(txt|text)$/i.test(single))
    return planText(source.name, await source.read(single), opts.marker)
  if (single && /\.rtf$/i.test(single)) return planRtf(source.name, await source.read(single), opts)
  if (single && /\.odt$/i.test(single)) return planOdt(source.name, await source.read(single), opts)
  return planMarkdown(source)
}
