import { Document, isMap, parseDocument } from 'yaml'

/** A Markdown file split into its YAML front matter and its body. */
export interface ParsedFile {
  data: Record<string, unknown>
  body: string
  /** The parsed YAML, kept so that saving preserves key order, comments and unknown keys. */
  yaml: Document | null
}

const FENCE = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

export function parseFile(text: string): ParsedFile {
  // A byte order mark (Windows editors write one) would hide the front matter, and its id with it.
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  const m = FENCE.exec(text)
  if (!m) return { data: {}, body: text, yaml: null }
  const yaml = parseDocument(m[1]!)
  const js = yaml.errors.length ? null : yaml.toJS()
  if (!js || typeof js !== 'object' || Array.isArray(js)) {
    // Not front matter we understand: keep the whole file as the body so nothing is lost.
    return { data: {}, body: text, yaml: null }
  }
  return {
    data: js as Record<string, unknown>,
    body: text.slice(m[0].length).replace(/^\r?\n/, ''),
    yaml,
  }
}

/**
 * Writes front matter and body back to text. Keys in `data` are updated in place in the original
 * YAML, so unknown keys, their order and comments survive. A key set to `undefined` is removed.
 */
export function serializeFile(
  data: Record<string, unknown>,
  body: string,
  yaml: Document | null = null,
): string {
  const doc = yaml ? (yaml.clone() as Document) : new Document({})
  if (!isMap(doc.contents)) doc.contents = doc.createNode({}) as typeof doc.contents
  const current = (doc.toJS() ?? {}) as Record<string, unknown>
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) doc.delete(k)
    else if (JSON.stringify(current[k]) !== JSON.stringify(v)) doc.set(k, v)
  }
  const keys = isMap(doc.contents) ? doc.contents.items.length : 0
  const text = body.endsWith('\n') || body === '' ? body : `${body}\n`
  if (!keys) return text
  const fm = doc.toString({ lineWidth: 0 }).trimEnd()
  return `---\n${fm}\n---\n\n${text}`
}
