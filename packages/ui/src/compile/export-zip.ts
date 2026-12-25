import { zipSync } from 'fflate'

/**
 * Exported files as one zip (Export all). Deflated, never stored: an EPUB or DOCX is itself a
 * zip, and stored first it puts its own headers at the start of the archive, which the Finder's
 * Archive Utility then refuses as "an unsupported format". Level 1 keeps a long export quick;
 * PDFs and EPUBs barely shrink anyway.
 */
export function exportZip(files: readonly { name: string; data: Uint8Array }[]): Uint8Array {
  return zipSync(Object.fromEntries(files.map((f) => [f.name, [f.data, { level: 1 }]])))
}

/**
 * A name for the next file of the zip that no earlier one has: a clash takes the edition's name
 * before the extension (`Book (Paperback).pdf`), then a number if that is taken too, since two
 * entries of the same name would leave only the last in the zip.
 */
export function uniqueName(name: string, taken: ReadonlySet<string>, edition: string): string {
  if (!taken.has(name)) return name
  const dot = name.lastIndexOf('.')
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
  let out = `${base} (${edition})${ext}`
  for (let k = 2; taken.has(out); k++) out = `${base} (${edition} ${k})${ext}`
  return out
}
