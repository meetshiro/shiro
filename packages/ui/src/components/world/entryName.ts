import type { EntryTemplate, World } from '@shiro/core'

/**
 * What an entry made from a template is called when the writer gave it no name: what it is, the
 * template's name, an archetype's by its base ("Romance lead", not "Lead: grumpy"), made unique
 * in the World ("Detective 2") (docs/templates/README.md, “Scene, entry and note templates”).
 */
export function templateEntryName(
  world: World | null,
  t: EntryTemplate,
  all: readonly EntryTemplate[],
): string {
  const base = (t.base && all.find((x) => x.id === t.base)?.name) || t.name
  const has = (n: string) => !!world?.find(n)
  if (!has(base)) return base
  let i = 2
  while (has(`${base} ${i}`)) i++
  return `${base} ${i}`
}
