import { shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../backend/types'
import { useAppStoreStore } from '../stores/appStore'
import { useNoticesStore } from '../stores/notices'
import { useWorkspaceStore } from '../stores/workspace'
import { dropLimits, judgeDrop, sizeLabel, MAX_DROP_FILES } from './limits'
import { MAX_DEPTH, type DropScan, type PickedFile } from './scan'

/** How long a drop of a few files may take before its notice says it is under way. */
const PROGRESS_DELAY_MS = 400

/** The question a large drop asks before it is taken; DropConfirm.vue shows it. */
export const dropQuestion = shallowRef<{
  title: string
  message: string
  action: string
  answer: (yes: boolean) => void
} | null>(null)

/** What a drop left out, counted for the note that ends it. */
export interface LeftOut {
  scan: DropScan
  tooLarge?: PickedFile[]
  /** Files that could not be read once their turn came. */
  unreadable?: number
  /** Text files too long for an entry's notes: attached instead. */
  longText?: number
}

/**
 * Files from the computer coming into World or Research: the limits checked before anything is
 * read, a question first when there are many, a notice counting them in with Cancel, and the
 * sentences that say what was left out and why.
 */
export function useFileDrops() {
  const backend = useBackend()
  const workspace = useWorkspaceStore()
  const notices = useNoticesStore()
  const shop = useAppStoreStore()
  const { t, locale } = useI18n()
  const size = (n: number) => sizeLabel(n, locale.value)

  /** Cloud storage left to the writer for this project; unknown for a project shared with them. */
  async function room(): Promise<number | undefined> {
    const p = workspace.current
    const cloud = backend.cloud
    if (p?.storage !== 'cloud' || !cloud) return undefined
    if ((cloud.role(p.id) ?? 'owner') !== 'owner') return undefined
    await cloud.refresh().catch(() => undefined)
    const s = cloud.state.account?.storage
    return s ? s.limit - s.used : undefined
  }

  /**
   * The files of a drop that may come in, or null when none may (the notice says why). `where`
   * names the place, for the question asked before many files.
   */
  async function admit(
    scan: DropScan,
    where: string,
  ): Promise<{ take: PickedFile[]; tooLarge: PickedFile[] } | null> {
    const cloud = workspace.current?.storage === 'cloud'
    const limits = dropLimits(cloud, cloud ? await room() : undefined)
    const v = judgeDrop(scan, limits)
    if (!v.ok) {
      const text =
        v.reason === 'tooMany'
          ? t('world.drop.tooMany', { n: v.files, max: MAX_DROP_FILES })
          : v.reason === 'tooBig'
            ? t('world.drop.tooBig', { size: size(v.bytes), max: size(v.limit) })
            : t(shop.offersPlans ? 'world.drop.noRoom' : 'world.drop.noRoomStore', {
                size: size(v.bytes),
                room: size(v.limit),
              })
      notices.say({ text, colour: 'vermilion', ms: 10000 })
      return null
    }
    if (v.ask) {
      const n = v.take.length
      const yes = await new Promise<boolean>((answer) => {
        dropQuestion.value = {
          title: t('world.drop.askTitle', { n }, n),
          message: t('world.drop.askText', { n, where, size: size(v.bytes) }, n),
          action: t('world.drop.askAction', { n }, n),
          answer,
        }
      })
      dropQuestion.value = null
      if (!yes) return null
    }
    return { take: v.take, tooLarge: v.tooLarge }
  }

  /**
   * Runs the work of a drop. Unless it is over at once (a small file in a local project), a notice
   * says it has started and counts the files in; with more than one it offers Cancel, which stops
   * after the file being added; what came in stays, with Undo.
   */
  async function progress<T>(
    where: string,
    total: number,
    work: (step: () => void, signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const stop = new AbortController()
    let done = 0
    let id: number | null = null
    const show = () =>
      t('world.drop.adding', { at: Math.min(done + 1, total), total, where }, total)
    const open = () => {
      id = notices.say({
        text: show(),
        sticky: true,
        key: 'drop-progress',
        action: total > 1 ? { label: t('world.drop.cancel'), run: () => stop.abort() } : undefined,
      })
    }
    // Many files: at once. A few: once they take long enough to be noticed, so nothing flashes.
    let wait: ReturnType<typeof setTimeout> | undefined
    if (total > 3) open()
    else wait = setTimeout(open, PROGRESS_DELAY_MS)
    try {
      return await work(() => {
        done++
        if (id !== null) notices.update(id, show())
      }, stop.signal)
    } finally {
      clearTimeout(wait)
      if (id !== null) notices.dismiss(id)
    }
  }

  /** The sentences that say what a drop left out, each reason its own; '' when nothing was. */
  function leftOut(o: LeftOut): string {
    const count = (r: string) => o.scan.skipped.filter((s) => s.reason === r)
    const out: string[] = []
    const say = (key: string, n: number, more: Record<string, unknown> = {}) => {
      if (n) out.push(t(key, { n, ...more }, n))
    }
    say('world.drop.skipped', count('hidden').length)
    const big = o.tooLarge ?? []
    if (big.length) {
      const cloud = workspace.current?.storage === 'cloud'
      say('world.drop.tooLarge', big.length, { size: size(dropLimits(cloud).file) })
    }
    say('world.drop.placeholder', count('placeholder').length)
    say('world.drop.link', count('link').length)
    const packages = count('package')
    if (packages.length) {
      const name = packages[0]!.path.slice(packages[0]!.path.lastIndexOf('/') + 1)
      say('world.drop.package', packages.length, { name })
      if (packages.some((p) => /\.scrivx?$/i.test(p.path))) out.push(t('world.drop.scrivener'))
    }
    say('world.drop.deep', count('deep').length, { max: MAX_DEPTH })
    say('world.drop.unreadable', o.unreadable ?? 0)
    say('world.drop.longText', o.longText ?? 0)
    return out.join(' ')
  }

  return { admit, progress, leftOut, size }
}
