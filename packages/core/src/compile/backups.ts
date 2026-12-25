/**
 * The rules automatic backups follow, shared by the `shiro backup` command and kept in step with
 * the desktop shell's Rust (apps/desktop/src-tauri/src/backup.rs): both check themselves against
 * test/fixtures/backups.json. A backup folder holds one folder per project, marked with
 * MARKER, and each copy is named "<Title> <YYYY-MM-DD HH.MM.SS>.zip" in local time.
 */

/** Copies kept per project by default. */
export const BACKUP_KEEP = 20
/** Beyond the newest copies, the last copy of each of this many earlier days is kept. */
export const BACKUP_DAILY = 30
/** The file in each project's backup folder that says which project it holds. */
export const BACKUP_MARKER = '.shiro-backup.json'

/** What a project's backup folder says it holds. */
export interface BackupMarker {
  project: string
  title: string
  /** Where the project was when it was last backed up. */
  vault: string
}

const two = (n: number) => String(n).padStart(2, '0')

/** A time as it goes in a file name: sortable, readable, and legal on every system. */
export function backupStamp(d: Date): string {
  return (
    `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ` +
    `${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`
  )
}

/** The stamp at the end of a backup's file name, if it is one of Shiro's. */
export function parseBackupStamp(name: string): string | null {
  if (!name.endsWith('.zip')) return null
  const s = name.slice(0, -4).slice(-19)
  return /^\d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2}$/.test(s) ? s : null
}

/**
 * Which copies rotation removes, from stamps newest first: all but the `keep` newest, except the
 * newest copy of each of the `daily` days before them. The newest copy is always kept.
 */
export function backupsToRemove(stamps: string[], keep: number, daily: number): number[] {
  const n = Math.max(1, keep)
  const days = new Set(stamps.slice(0, n).map((s) => s.slice(0, 10)))
  let keptDays = 0
  const out: number[] = []
  stamps.forEach((s, i) => {
    if (i < n) return
    const day = s.slice(0, 10)
    if (keptDays < daily && !days.has(day)) {
      days.add(day)
      keptDays++
    } else out.push(i)
  })
  return out
}

/** A project title made safe as a folder or file name, as the desktop app makes it. */
export function safeFolderName(title: string): string {
  const safe = title
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f-\u009f]/g, ' ')
    .trim()
    .replace(/^\.+/, '')
  return safe || 'Untitled'
}

/**
 * True for files a backup leaves out: Shiro's cache, the search index (rebuilt from the text) and
 * temp files, and the system's litter.
 */
export function backupSkips(rel: string): boolean {
  const name = rel.slice(rel.lastIndexOf('/') + 1)
  return (
    rel === '.shiro/cache' ||
    rel.startsWith('.shiro/cache/') ||
    rel === '.shiro/index' ||
    rel.startsWith('.shiro/index/') ||
    name.endsWith('.shiro-tmp') ||
    name === '.DS_Store' ||
    name === 'Thumbs.db'
  )
}

/** Files that are already compressed are stored as they are; text is deflated. */
export function backupStored(rel: string): boolean {
  const ext = rel.slice(rel.lastIndexOf('.') + 1).toLowerCase()
  return STORED.has(ext)
}
const STORED = new Set(
  'jpg jpeg png gif webp avif heic mp3 m4a aac ogg opus mp4 mov webm zip epub docx pdf gz woff2'.split(
    ' ',
  ),
)
