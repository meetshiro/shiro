/**
 * Plain words from a note's Markdown, for a card in the drawer and for naming a quick note: no
 * heading marks, emphasis, link syntax or front matter, blank lines folded.
 */
export function plainOf(markdown: string): string {
  return markdown
    .replace(/^---\n[\s\S]*?\n---\n?/, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, (_, p: string) => p.split('/').pop() ?? p)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/(\*\*|__|\*|_|~~|`)(\S(?:.*?\S)?)\1/g, '$2')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

/** The first lines of a note, as its row shows them; a first line that is its title is left out. */
export function excerptOf(markdown: string, max = 240, title = ''): string {
  let text = plainOf(markdown)
  const [first, ...rest] = text.split('\n')
  const same = (x: string) =>
    x
      .trim()
      .replace(/[.…:]+$/, '')
      .toLowerCase()
  if (title && first !== undefined && same(first) === same(title)) text = rest.join('\n').trim()
  return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text
}

/** A title from a note's first line, cut at a word near `max` characters; empty for no text. */
export function titleFrom(text: string, max = 60): string {
  const line = plainOf(text).split('\n')[0]?.trim() ?? ''
  if (line.length <= max) return line
  const cut = line.slice(0, max).replace(/\s+\S*$/, '')
  return `${cut || line.slice(0, max)}…`
}
