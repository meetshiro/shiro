import type { VaultFs } from '../vault/fs'
import { freeFilePath } from '../vault/trash'
import { isTextIn } from './doc'
// The cloud project's file system routes these paths (doc.ts, AI spec section 8).
export { PrivateRoutedFs } from './doc'

/**
 * What a cloud project keeps per writer (AI spec section 8): conversations, comment threads,
 * Next scenes drafts and Shiro's private comments. These paths live in the writer's own document
 * on Shiro Cloud, never in the project's shared one.
 */
export const PRIVATE_PATHS = ['.shiro/conversations', '.shiro/drafts', '.shiro/private']

export const isPrivatePath = (path: string) =>
  PRIVATE_PATHS.some((p) => path === p || path.startsWith(`${p}/`))

/** The name of a writer's private document for a project. */
export const privateDocName = (project: string, user: string) => `${project}/private/${user}`

/**
 * The name of a writer's personal inbox on Shiro Cloud (core/src/inbox.ts): captures not yet
 * filed into a project. It holds the same `Inbox/` folder a project does.
 */
export const inboxDocName = (user: string) => `inbox/${user}`

/** The user id in a personal inbox's document name, or null for any other document. */
export function parseInboxDoc(name: string): string | null {
  const m = /^inbox\/([^/]+)$/.exec(name)
  return m ? m[1]! : null
}

/** The project id and user id in a private document's name, or null for a project's own. */
export function parsePrivateDoc(name: string): { project: string; user: string } | null {
  const m = /^([^/]+)\/private\/([^/]+)$/.exec(name)
  return m ? { project: m[1]!, user: m[2]! } : null
}

/**
 * Moves private files written before conversations became private out of the shared document,
 * into this writer's. Returns how many moved.
 */
export async function movePrivateFiles(shared: VaultFs, mine: VaultFs): Promise<number> {
  let moved = 0
  const walk = async (dir: string) => {
    for (const e of await shared.list(dir)) {
      const p = `${dir}/${e.name}`
      if (e.kind === 'dir') {
        await walk(p)
        continue
      }
      // A file stays shared: the writer's document keeps no files across a reload.
      if (!isTextIn(shared, p)) continue
      const text = await shared.read(p)
      if (!(await mine.exists(p))) await mine.write(p, text)
      else if ((await mine.read(p)) !== text) await mine.write(await freeFilePath(mine, p), text)
      // Only once the writer's copy reads back the same.
      await shared.remove(p)
      moved++
    }
  }
  for (const root of PRIVATE_PATHS) if (await shared.exists(root)) await walk(root)
  return moved
}
