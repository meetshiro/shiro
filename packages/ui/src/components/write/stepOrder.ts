import { bookPages, type BinderNode, type Vault } from '@shiro/core'

/**
 * What the stepper under one scene, and Write's next/previous scene keys, walk through, in the
 * order the whole book reads: the pages before the story the writer writes (a dedication, a
 * foreword: on, and not one Shiro makes), then the story's scenes. Before all of them comes the
 * book's title page, with the cover above it when there is one: the whole book opens there.
 */
export function stepOrder(v: Vault): BinderNode[] {
  const front = bookPages(v)
    .front.filter((p) => !p.made && !p.off)
    .flatMap((p) => (p.node.kind === 'folder' ? v.scenes(p.node) : [p.node]))
  return [...front, ...v.scenes()]
}
