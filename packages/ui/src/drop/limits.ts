import type { DropScan, PickedFile } from './scan'

/**
 * How much one drop may bring into World or Research (docs/world/README.md, "Limits"). Checked
 * before a single file is read, so a drop is taken whole or not at all, never half.
 */
export interface DropLimits {
  /** Files in one drop. */
  files: number
  /** Above this many files, the writer is asked first. */
  ask: number
  /** The largest single file: larger ones are left out, the rest is taken. */
  file: number
  /** Every file of the drop together. */
  total: number
  /** Cloud storage left to the project's owner, when known. */
  room?: number
}

const MB = 1024 * 1024
export const MAX_DROP_FILES = 500
export const ASK_ABOVE = 100

/**
 * A local project writes to the writer's disk; a cloud project keeps every file in memory until
 * it is uploaded, and counts it toward the owner's storage, so it takes less at once.
 */
export function dropLimits(cloud: boolean, room?: number): DropLimits {
  return cloud
    ? {
        files: MAX_DROP_FILES,
        ask: ASK_ABOVE,
        file: 100 * MB,
        total: 500 * MB,
        ...(room !== undefined ? { room } : {}),
      }
    : { files: MAX_DROP_FILES, ask: ASK_ABOVE, file: 250 * MB, total: 1024 * MB }
}

export type DropVerdict =
  | {
      ok: true
      take: PickedFile[]
      /** Left out for their size, one by one. */
      tooLarge: PickedFile[]
      /** Many files: ask before taking them. */
      ask: boolean
      bytes: number
    }
  | { ok: false; reason: 'tooMany'; files: number }
  | { ok: false; reason: 'tooBig' | 'noRoom'; bytes: number; limit: number }

export function judgeDrop(scan: DropScan, limits: DropLimits): DropVerdict {
  if (scan.overflow || scan.files.length > limits.files)
    return { ok: false, reason: 'tooMany', files: scan.files.length }
  const tooLarge = scan.files.filter((f) => f.size > limits.file)
  const take = scan.files.filter((f) => f.size <= limits.file)
  const bytes = take.reduce((n, f) => n + f.size, 0)
  if (bytes > limits.total) return { ok: false, reason: 'tooBig', bytes, limit: limits.total }
  if (limits.room !== undefined && bytes > limits.room)
    return { ok: false, reason: 'noRoom', bytes, limit: Math.max(0, limits.room) }
  return { ok: true, take, tooLarge, ask: take.length > limits.ask, bytes }
}

/** A size as the writer reads it: "240 MB", "1.2 GB". */
export function sizeLabel(bytes: number, locale: string): string {
  const units = ['B', 'KB', 'MB', 'GB'] as const
  let n = bytes
  let u = 0
  while (n >= 1024 && u < units.length - 1) {
    n /= 1024
    u++
  }
  const value = new Intl.NumberFormat(locale, {
    maximumFractionDigits: n < 10 && u ? 1 : 0,
  }).format(n)
  // French writes "Mo" and "Go".
  const unit = locale.startsWith('fr') ? units[u]!.replace('B', 'o') : units[u]
  return `${value}\u00a0${unit}`
}
