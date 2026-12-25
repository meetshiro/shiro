import {
  MemoryFs,
  Vault,
  parseItemTemplate,
  type AvailableTemplate,
  type ItemTemplate,
  type TemplateWhere,
} from '@shiro/core'

// Templates as the templates store holds them, and a book to put them in, for the tests of
// Settings › Book › Templates and of the defaults Add from a template offers.

/** A template as the store holds it, read from its file. */
export function tpl(
  id: string,
  text: string,
  where: TemplateWhere = 'own',
  fr?: string,
): AvailableTemplate<ItemTemplate> {
  const t = parseItemTemplate(text, id, 'en').template!
  return { ...t, sources: { en: text, ...(fr ? { fr } : {}) }, where }
}
export const scene = (id: string, name: string, more = '', where: TemplateWhere = 'own') =>
  tpl(id, `---\ntemplate: scene\nname: '${name}'\n${more}---\n\n> What happens?\n`, where)
export const entry = (id: string, name: string, kind: string, where: TemplateWhere = 'own') =>
  tpl(id, `---\ntemplate: entry\nname: '${name}'\nkind: ${kind}\n---\n`, where)
export const note = (id: string, name: string, where: TemplateWhere = 'own') =>
  tpl(id, `---\ntemplate: note\nname: '${name}'\n---\n\n> Why?\n`, where)

/** A message's key and values, as the dialogs and the page would show them. */
export const t = (key: string, v?: Record<string, unknown>) =>
  v ? `${key} ${JSON.stringify(v)}` : key

export async function book(genre?: string) {
  const fs = new MemoryFs()
  return Vault.create(fs, {
    title: 'Sugar Rush',
    type: 'novel',
    language: 'en',
    ...(genre ? { book: { genre } } : {}),
  })
}
