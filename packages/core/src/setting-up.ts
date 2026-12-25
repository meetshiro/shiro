import type { VaultFs } from './vault/fs'
import type { Vault } from './vault/vault'

/**
 * A book being set up (docs/start-with-ai, "On disk"): made as soon as the work started, so the
 * writer can stop at any step and come back to it from Home. `ai` is With AI, `template` the setup
 * screen of a book template. It goes once the book is made (`template`) or its draft starts (`ai`).
 */
export interface SettingUp {
  by: 'ai' | 'template'
  /** The step to open on again. */
  step: string
  /** What Home says of the step ("The leads"), in the app's language when it was saved. */
  label?: string
  /** With AI: the workflow it follows (`idea-to-draft`). */
  workflow?: string
  /**
   * With AI from New project: the kind of book (fiction or not, its genre) is Shiro's to set, as
   * the book was made before Reading. `unread` until Reading says, while the Notebook lens (World
   * or Research) waits; `read` after, and a Reading again may change it. A book without it is one
   * the writer set up: its kind stays theirs.
   */
  kind?: 'unread' | 'read'
  /**
   * With AI begun in a book that was there before (From an idea, on its Board or its chat): Not
   * now ends the setting up and leaves the book as it was, and Make keeps what the book had.
   */
  existing?: boolean
  /** A book template: its id, and the answers and length the setup screen holds. */
  template?: string
  answers?: Record<string, string>
  target?: number | null
}

const PROJECT = '.shiro/project.json'
/** What With AI's steps wait with, until the book is made. */
export const SETTING_UP_FILE = '.shiro/setting-up.json'

const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined)

/** The book's setting up, or null when it is not being set up. */
export function settingUpOf(p: Record<string, unknown>): SettingUp | null {
  const s = p.setting_up as Record<string, unknown> | undefined
  if (!s || typeof s !== 'object') return null
  const by = s.by === 'ai' || s.by === 'template' ? s.by : null
  const step = str(s.step)
  if (!by || !step) return null
  const answers =
    s.answers && typeof s.answers === 'object'
      ? Object.fromEntries(
          Object.entries(s.answers as Record<string, unknown>).filter(
            (e): e is [string, string] => typeof e[1] === 'string',
          ),
        )
      : undefined
  return {
    by,
    step,
    ...(str(s.label) ? { label: str(s.label) } : {}),
    ...(str(s.workflow) ? { workflow: str(s.workflow) } : {}),
    ...(s.kind === 'unread' || s.kind === 'read' ? { kind: s.kind } : {}),
    ...(s.existing === true ? { existing: true } : {}),
    ...(str(s.template) ? { template: str(s.template) } : {}),
    ...(answers ? { answers } : {}),
    ...(typeof s.target === 'number' && s.target > 0 ? { target: s.target } : {}),
  }
}

/** Sets the open book's setting up, or (null) says it is set up. */
export async function setSettingUp(v: Vault, s: SettingUp | null): Promise<void> {
  await v.saveProject({ setting_up: s ?? undefined })
}

/**
 * Sets the setting up of a book that is not open (New project, while its setup screen is open):
 * read, changed and written back, keeping everything else in its project file.
 */
export async function saveSettingUp(fs: VaultFs, s: SettingUp | null): Promise<void> {
  const p = JSON.parse(await fs.read(PROJECT)) as Record<string, unknown>
  if (s) p.setting_up = s
  else delete p.setting_up
  await fs.write(PROJECT, `${JSON.stringify(p, null, 2)}\n`)
}

/**
 * What With AI's steps left waiting, or null when there is no file. A file there that cannot be
 * read (a cloud read that failed, a file half written) throws: taken for "nothing there", the
 * start would begin again from empty and write over the writer's notes and answers.
 */
export async function readSetup<T>(fs: VaultFs): Promise<T | null> {
  if (!(await fs.exists(SETTING_UP_FILE))) return null
  return JSON.parse(await fs.read(SETTING_UP_FILE)) as T
}

/** Keeps what With AI's steps wait with; null removes the file. */
export async function writeSetup(fs: VaultFs, data: unknown): Promise<void> {
  if (data === null) {
    if (await fs.exists(SETTING_UP_FILE)) await fs.remove(SETTING_UP_FILE)
    return
  }
  await fs.write(SETTING_UP_FILE, `${JSON.stringify(data, null, 2)}\n`)
}
