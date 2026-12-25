import {
  COMMENTS_FILE,
  PRIVATE_COMMENTS_FILE,
  readComments,
  writeComments,
  type Comment,
} from '@shiro/core'
import { isHidden, type Book } from './book'

/**
 * Comments as Shiro reads and writes them (AI spec section 5.5): the project's shared file and
 * the writer's private one, where Shiro's comments wait until the writer shares them.
 */
export async function readAllComments(b: Book): Promise<Comment[]> {
  const fs = b.vault.fs
  const read = async (f: string) => ((await fs.exists(f)) ? await fs.read(f) : null)
  return [
    ...readComments(await read(COMMENTS_FILE)),
    ...readComments(await read(PRIVATE_COMMENTS_FILE)).filter(
      (c) => c.source === 'shiro' && !c.shared,
    ),
  ]
}

/** Writes each comment back to the file it belongs in. */
export async function writeAllComments(b: Book, list: Comment[]) {
  const fs = b.vault.fs
  const mine = (c: Comment) => c.source === 'shiro' && !c.shared
  await fs.write(COMMENTS_FILE, writeComments(list.filter((c) => !mine(c))))
  const priv = list.filter(mine)
  if (priv.length || (await fs.exists(PRIVATE_COMMENTS_FILE)))
    await fs.write(PRIVATE_COMMENTS_FILE, writeComments(priv))
  b.hooks?.commentsChanged?.()
}

/**
 * What a comment is on, by name: a scene, or a page of a Carnet, which a comment names by its id
 * or, before the page has one, by its file (`path:`).
 */
export function docTitle(b: Book, doc: string): string {
  return b.vault.node(doc)?.title ?? b.world?.get(doc)?.name ?? doc
}

/**
 * One thread as text for the model: the quote, the comment and its replies. The quote is the
 * document's own text, so it is left out when the writer hid the document from Shiro.
 */
export function threadText(b: Book, c: Comment): string {
  const scene = docTitle(b, c.doc)
  const quote = c.quote && !isHidden(b, c.doc) ? c.quote : ''
  return [
    `Comment on "${scene}"${quote ? `, on the passage: "${quote}"` : ''} (comment id ${c.id})`,
    `${c.author}: ${c.text}`,
    ...(c.replies ?? []).map((r) => `${r.author}: ${r.text}`),
    ...(c.resolved ? ['(resolved)'] : []),
  ].join('\n')
}
