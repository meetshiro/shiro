import type { ProjectSummary, SettingUp } from '@shiro/core'

/**
 * The books this device is setting up (docs/start-with-ai, "Coming back"), for Home's line on a
 * cloud book: Shiro Cloud lists a book without its project file. Any device that opens the book
 * reads its setting up there, and goes back to the step.
 */
const KEY = 'shiro.settingUp'

type Line = NonNullable<ProjectSummary['settingUp']>

function all(): Record<string, Line> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as Record<string, Line>) : {}
  } catch {
    return {}
  }
}

/**
 * Remembers where a book's setting up stands, or (null) that it is set up. An encrypted book's
 * (`sealed`) keeps its step alone: the step's title is Shiro's words from the book, never kept in
 * the clear on the device.
 */
export function rememberSettingUp(id: string, s: SettingUp | null, sealed = false) {
  try {
    const map = all()
    if (s) map[id] = { by: s.by, step: s.step, ...(s.label && !sealed ? { label: s.label } : {}) }
    else delete map[id]
    localStorage.setItem(KEY, JSON.stringify(map))
  } catch {
    // Storage refused: Home shows the book as any other, and it still opens on its step.
  }
}

/** Where this device last left a book's setting up. */
export const rememberedSettingUp = (id: string): Line | undefined => all()[id]
