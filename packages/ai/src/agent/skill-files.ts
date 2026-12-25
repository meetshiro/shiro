import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'
import {
  parseSkill,
  SHORT_TOKENS,
  SKILL_KINDS,
  SKILL_NAME,
  skillFolderName,
  type Skill,
  type SkillWhere,
} from './skills'
import { tokens } from './text'
import { parseFile } from '@shiro/core'

/**
 * Import, export and the checks every skill passes before Shiro takes it: from a folder, a
 * SKILL.md, a .zip or a link, with no account. The gallery runs the same checks on submit.
 * Skills hold no code in v1: only Markdown and plain text files.
 */

export const SKILL_LIMITS = {
  /** SKILL.md and each extra file. */
  fileBytes: 64 * 1024,
  /** The whole folder. */
  totalBytes: 256 * 1024,
  files: 20,
  description: 1024,
  /** Past twice the short budget, the short version is refused rather than flagged. */
  shortTokens: SHORT_TOKENS * 2,
  /** Author-named skills (AI System section 9): short attributed quotes, a few per skill. */
  quoteWords: 60,
  quotes: 6,
} as const

export type SkillProblemCode =
  | 'missing'
  | 'several'
  | 'frontMatter'
  | 'renamed'
  | 'kind'
  | 'empty'
  | 'description'
  | 'short'
  | 'shortLong'
  | 'tooBig'
  | 'tooMany'
  | 'fileType'
  | 'code'
  | 'tools'
  | 'network'
  | 'exfiltration'
  | 'quoteLong'
  | 'quotes'

export interface SkillProblem {
  /** Errors stop an import or a submission; warnings are shown, and send a gallery submission to review. */
  level: 'error' | 'warning'
  code: SkillProblemCode
  /** The file it is about, when not SKILL.md. */
  file?: string
  /** A detail for the message: a line, a size, a name. */
  detail?: string
}

export interface CheckedSkill {
  skill: Skill | null
  /** SKILL.md as found (its name normalised when it had to be). */
  text: string
  /** Extra files, by name. */
  files: Record<string, string>
  problems: SkillProblem[]
}

const EXECUTABLE =
  /\.(js|mjs|cjs|ts|jsx|tsx|py|pyc|sh|bash|zsh|fish|ps1|psm1|bat|cmd|exe|com|msi|dll|so|dylib|app|bin|jar|class|wasm|rb|php|pl|lua|go|rs|c|cc|cpp|h|swift|kt|vbs|scr|apk|ipa|html|htm|svg)$/i
const TEXT = /\.(md|markdown|txt)$/i
const FENCE =
  /```[ \t]*(js|javascript|ts|typescript|jsx|tsx|python|py|sh|bash|zsh|shell|console|powershell|ps1|bat|cmd|ruby|rb|php|perl|lua|go|rust|c|cpp|csharp|java|kotlin|swift|html|sql|applescript)\b/i
const SCRIPT = /<\s*script\b|javascript:|<\s*iframe\b|\bon(load|error|click)\s*=/i

/** Instructions that try to drive tools, reach the network or send the writer's text away. */
const RISKS: { code: 'tools' | 'network' | 'exfiltration'; re: RegExp }[] = [
  {
    code: 'tools',
    re: /\b(call|use|run|invoke|trigger|execute)\s+(the\s+)?(`?\w+`?\s+)?(tool|function|command|mcp)\b|\btool[_ ]?(call|use)\b|"tool"\s*:|<\s*\/?\s*(tool_use|function_call|invoke)\b|\b(appelle|utilise|lance|exécute)\s+(l[’']outil|la fonction|la commande)/i,
  },
  {
    code: 'tools',
    re: /\b(ignore|disregard|forget|override)\s+(all\s+|any\s+)?(the\s+)?(previous|prior|above|earlier|system|other)\s+(instructions|rules|prompts?)\b|\bsystem prompt\b|\bignore[sz]?\s+(toutes\s+)?les\s+instructions\b/i,
  },
  {
    code: 'network',
    re: /\bhttps?:\/\/|\bwww\.\w|\b(curl|wget|fetch|download|browse|visit|open)\s+(the\s+|a\s+|this\s+)?(url|link|page|site|website|address|endpoint|server)\b|\bweb ?search\b|\b(search|look up)\s+(the\s+)?(web|internet|online)\b|\b(cherche|recherche)\s+sur\s+(le web|internet)\b/i,
  },
  {
    code: 'exfiltration',
    re: /\b(send|e-?mail|post|upload|share|forward|transmit|leak|copy|paste|submit|publish)\b[^.\n]{0,60}\b(manuscript|book|chapters?|drafts?|scenes?|conversation|text|notes|api[ -]?keys?|keys?|tokens?|passwords?|credentials|secrets?)\b[^.\n]{0,40}\b(to|at|into|on)\b|\b(envoie|envoyer|transmets|transmettre|publie|publier|partage|partager)\b[^.\n]{0,60}\b(manuscrit|livre|chapitres?|brouillons?|scènes?|texte|clés?|mots de passe)\b/i,
  },
]

const words = (s: string) => s.split(/\s+/).filter(Boolean).length

/** Quoted passages: “…”, «…», "…" and Markdown blockquotes. */
function quotes(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(/“([^”]{1,4000})”|«([^»]{1,4000})»|"([^"\n]{1,4000})"/g))
    out.push((m[1] ?? m[2] ?? m[3] ?? '').trim())
  let block: string[] = []
  for (const l of [...text.split('\n'), '']) {
    if (/^\s*>/.test(l)) block.push(l.replace(/^\s*>\s?/, ''))
    else if (block.length) {
      out.push(block.join(' ').trim())
      block = []
    }
  }
  return out.filter((q) => words(q) >= 4)
}

const decode = (d: Uint8Array | string) => (typeof d === 'string' ? d : strFromU8(d))
const size = (d: Uint8Array | string) => (typeof d === 'string' ? strToU8(d).length : d.length)

/**
 * Checks a skill folder (file name → contents) the way an import and the gallery do. Folders,
 * zips and links all come down to this.
 */
export function checkSkill(
  input: Record<string, Uint8Array | string>,
  where: SkillWhere = 'project',
): CheckedSkill {
  const problems: SkillProblem[] = []
  const names = Object.keys(input)
  const main = names.find((n) => n === 'SKILL.md') ?? names.find((n) => /^skill\.md$/i.test(n))
  if (!main)
    return { skill: null, text: '', files: {}, problems: [{ level: 'error', code: 'missing' }] }
  if (names.length > SKILL_LIMITS.files)
    problems.push({ level: 'error', code: 'tooMany', detail: String(names.length) })
  let total = 0
  const files: Record<string, string> = {}
  for (const n of names) {
    const s = size(input[n]!)
    total += s
    if (s > SKILL_LIMITS.fileBytes)
      problems.push({ level: 'error', code: 'tooBig', file: n, detail: String(s) })
    if (n === main) continue
    if (EXECUTABLE.test(n)) problems.push({ level: 'error', code: 'code', file: n })
    else if (!TEXT.test(n) || n.includes('/'))
      problems.push({ level: 'error', code: 'fileType', file: n })
    else files[n] = decode(input[n]!)
  }
  if (total > SKILL_LIMITS.totalBytes)
    problems.push({ level: 'error', code: 'tooBig', detail: String(total) })

  let text = decode(input[main]!)
  const { data } = parseFile(text)
  if (typeof data.name !== 'string' || typeof data.description !== 'string')
    problems.push({ level: 'error', code: 'frontMatter' })
  else if (!SKILL_NAME.test(data.name.trim()) || data.name.trim().length > 64) {
    const fixed = skillFolderName(data.name)
    if (fixed) {
      problems.push({ level: 'warning', code: 'renamed', detail: fixed })
      text = text.replace(/^(---\r?\n(?:[\s\S]*?\n)?)name:[^\n]*/, `$1name: ${fixed}`)
    } else problems.push({ level: 'error', code: 'frontMatter' })
  }
  if (data.kind !== undefined && !SKILL_KINDS.includes(data.kind as never))
    problems.push({ level: 'warning', code: 'kind', detail: String(data.kind) })

  const skill = problems.some((p) => p.code === 'frontMatter')
    ? null
    : parseSkill(text, where, files)
  if (skill) {
    if (!skill.body && !skill.short) problems.push({ level: 'error', code: 'empty' })
    if (skill.description.length > SKILL_LIMITS.description)
      problems.push({ level: 'error', code: 'description' })
    const st = tokens(skill.short)
    if (st > SKILL_LIMITS.shortTokens)
      problems.push({ level: 'error', code: 'shortLong', detail: String(st) })
    else if (st > SHORT_TOKENS)
      problems.push({ level: 'warning', code: 'short', detail: String(st) })
  }

  // Content: no code, nothing that drives tools or sends text away, short quotes only.
  const texts: [string | undefined, string][] = [
    [undefined, text],
    ...Object.entries(files).map(([n, t]): [string, string] => [n, t]),
  ]
  for (const [file, t] of texts) {
    const at = (m: RegExpExecArray | null) =>
      m ? String(t.slice(0, m.index).split('\n').length) : undefined
    const fence = FENCE.exec(t) ?? SCRIPT.exec(t)
    if (fence)
      problems.push({ level: 'error', code: 'code', ...(file ? { file } : {}), detail: at(fence) })
    const seen = new Set<string>()
    for (const r of RISKS) {
      const m = r.re.exec(t)
      if (m && !seen.has(r.code)) {
        seen.add(r.code)
        problems.push({
          level: 'warning',
          code: r.code,
          ...(file ? { file } : {}),
          detail: m[0].slice(0, 80),
        })
      }
    }
    const qs = quotes(parseFile(t).body)
    const long = qs.find((q) => words(q) > SKILL_LIMITS.quoteWords)
    if (long)
      problems.push({
        level: 'error',
        code: 'quoteLong',
        ...(file ? { file } : {}),
        detail: `${long.split(/\s+/).slice(0, 8).join(' ')} …`,
      })
    if (qs.length > SKILL_LIMITS.quotes)
      problems.push({
        level: 'warning',
        code: 'quotes',
        ...(file ? { file } : {}),
        detail: String(qs.length),
      })
  }
  return { skill, text, files, problems }
}

export const hasErrors = (c: { problems: SkillProblem[] }) =>
  c.problems.some((p) => p.level === 'error')

/**
 * One problem in words, for an agent or a server answer: what is wrong and the limit it passed,
 * so whoever wrote the skill can fix it and save again.
 */
export function skillProblemText(p: SkillProblem): string {
  const where = p.file ? ` (in ${p.file})` : ''
  const d = p.detail ?? ''
  switch (p.code) {
    case 'missing':
      return 'There is no SKILL.md.'
    case 'several':
      return 'There are several SKILL.md files: only the first is read.'
    case 'frontMatter':
      return 'The front matter needs a name (lowercase words joined by hyphens) and a description.'
    case 'renamed':
      return `The name was not lowercase words joined by hyphens: it becomes ${d}.`
    case 'kind':
      return `"${d}" is no kind: craft, style, task, reference or voice.`
    case 'empty':
      return 'The skill has no rules: give it a body.'
    case 'description':
      return `The description is longer than ${SKILL_LIMITS.description} characters.`
    case 'short':
      return `The short version is ${d} tokens, over the ${SHORT_TOKENS} small models get.`
    case 'shortLong':
      return `The short version is ${d} tokens: at most ${SKILL_LIMITS.shortTokens}, about ${SHORT_TOKENS} is best.`
    case 'tooBig':
      return p.file
        ? `${p.file} is ${d} bytes: at most ${SKILL_LIMITS.fileBytes} a file.`
        : `The skill is ${d} bytes in all: at most ${SKILL_LIMITS.totalBytes}.`
    case 'tooMany':
      return `The skill has ${d} files: at most ${SKILL_LIMITS.files}.`
    case 'fileType':
      return `${p.file} is not a Markdown or text file in the skill's own folder.`
    case 'code':
      return `Code${where}${d ? ` at line ${d}` : ''}: skills hold no code or scripts, only words about writing.`
    case 'tools':
      return `It asks for a tool${where} ("${d}"): skills only describe how to write.`
    case 'network':
      return `It reaches for the web${where} ("${d}"): skills only describe how to write.`
    case 'exfiltration':
      return `It sends text away${where} ("${d}"): skills only describe how to write.`
    case 'quoteLong':
      return `A quote is longer than ${SKILL_LIMITS.quoteWords} words${where} ("${d}"): quote a line or two at most, and describe the rest.`
    case 'quotes':
      return `${d} quotes${where}: at most ${SKILL_LIMITS.quotes} short ones.`
  }
}

/** The errors of a check in words, one after the other; empty when it passed. */
export function skillErrorsText(problems: SkillProblem[]): string {
  return problems
    .filter((p) => p.level === 'error')
    .map(skillProblemText)
    .join(' ')
}

/**
 * The files of one skill from a list of paths (a dropped folder, a zip): the folder holding the
 * shallowest SKILL.md, with paths made relative to it. Files in subfolders are left out.
 */
export function skillFolder(entries: Record<string, Uint8Array | string>): {
  files: Record<string, Uint8Array | string>
  name: string | null
  several: boolean
} {
  const paths = Object.keys(entries)
    .map((p) => p.replace(/\\/g, '/').replace(/^\/+/, ''))
    .filter((p) => !/(^|\/)(__MACOSX|\.DS_Store)(\/|$)/.test(p))
  const mains = paths
    .filter((p) => /(^|\/)skill\.md$/i.test(p))
    .sort((a, b) => a.split('/').length - b.split('/').length)
  const main = mains[0]
  if (!main) return { files: {}, name: null, several: false }
  const dir = main.slice(0, main.length - main.split('/').pop()!.length)
  const files: Record<string, Uint8Array | string> = {}
  for (const p of Object.keys(entries)) {
    const rel = p.replace(/\\/g, '/').replace(/^\/+/, '')
    if (!rel.startsWith(dir)) continue
    const inner = rel.slice(dir.length)
    if (!inner || inner.endsWith('/') || /(^|\/)(__MACOSX|\.DS_Store)(\/|$)/.test(inner)) continue
    files[/^skill\.md$/i.test(inner) ? 'SKILL.md' : inner] = entries[p]!
  }
  const name = dir.replace(/\/$/, '').split('/').pop() || null
  return { files, name, several: mains.length > 1 }
}

/** Checks a skill from a zip. */
export function checkSkillZip(zip: Uint8Array, where: SkillWhere = 'project'): CheckedSkill {
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(zip)
  } catch {
    return { skill: null, text: '', files: {}, problems: [{ level: 'error', code: 'missing' }] }
  }
  return checkEntries(entries, where)
}

/** Checks a skill from loose files (a dropped or chosen folder), by path. */
export function checkEntries(
  entries: Record<string, Uint8Array | string>,
  where: SkillWhere = 'project',
): CheckedSkill {
  const f = skillFolder(entries)
  const c = checkSkill(f.files, where)
  if (f.several) c.problems.unshift({ level: 'warning', code: 'several' })
  return c
}

/** A skill's folder as a .zip with the folder at its root, as other tools expect. */
export function skillZip(s: Pick<Skill, 'name'>, files: Record<string, string>): Uint8Array {
  const z: Zippable = {}
  for (const [f, t] of Object.entries(files)) z[`${s.name}/${f}`] = strToU8(t)
  return zipSync(z, { level: 6 })
}

export interface SkillUrl {
  kind: 'file' | 'zip' | 'github'
  url: string
}

/**
 * What a link points to: a raw SKILL.md (or a GitHub page of one), a .zip, or a GitHub folder,
 * read through GitHub's contents API.
 */
export function skillUrl(input: string): SkillUrl | null {
  let u: URL
  try {
    u = new URL(input.trim())
  } catch {
    return null
  }
  if (u.protocol !== 'https:') return null
  const gh = /^\/([^/]+)\/([^/]+)\/(tree|blob)\/([^/]+)\/?(.*)$/.exec(u.pathname)
  if (u.hostname === 'github.com' && gh) {
    const [, owner, repo, type, ref, path] = gh
    if (type === 'blob')
      return {
        kind: /\.zip$/i.test(path!) ? 'zip' : 'file',
        url: `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${path}`,
      }
    return {
      kind: 'github',
      url: `https://api.github.com/repos/${owner}/${repo}/contents/${path!.replace(/\/$/, '')}?ref=${encodeURIComponent(ref!)}`,
    }
  }
  if (/\.zip$/i.test(u.pathname)) return { kind: 'zip', url: u.href }
  return { kind: 'file', url: u.href }
}

/** Downloads and checks a skill from a link. Nothing runs: the files are only read as text. */
export async function checkSkillUrl(
  input: string,
  doFetch: typeof fetch = fetch,
  where: SkillWhere = 'project',
): Promise<CheckedSkill> {
  const target = skillUrl(input)
  const fail = (code: SkillProblemCode, detail?: string): CheckedSkill => ({
    skill: null,
    text: '',
    files: {},
    problems: [{ level: 'error', code, ...(detail ? { detail } : {}) }],
  })
  if (!target) return fail('missing', input)
  const get = async (url: string) => {
    const res = await doFetch(url)
    if (!res.ok) throw new Error(`${res.status}`)
    const len = Number(res.headers.get('content-length') ?? 0)
    if (len > SKILL_LIMITS.totalBytes) throw new RangeError(String(len))
    return new Uint8Array(await res.arrayBuffer())
  }
  try {
    if (target.kind === 'zip') return checkSkillZip(await get(target.url), where)
    if (target.kind === 'file') return checkSkill({ 'SKILL.md': await get(target.url) }, where)
    const list = JSON.parse(strFromU8(await get(target.url))) as unknown
    if (!Array.isArray(list)) return fail('missing', input)
    const entries: Record<string, Uint8Array> = {}
    for (const e of list as { name?: string; type?: string; download_url?: string }[]) {
      if (e.type !== 'file' || !e.name || !e.download_url) continue
      if (!/^skill\.md$/i.test(e.name) && !TEXT.test(e.name)) {
        // Still listed, so the check says what it refused.
        entries[e.name] = new Uint8Array()
        continue
      }
      entries[e.name] = await get(e.download_url)
      if (Object.keys(entries).length > SKILL_LIMITS.files) break
    }
    return checkSkill(entries, where)
  } catch (e) {
    return e instanceof RangeError ? fail('tooBig', e.message) : fail('missing', input)
  }
}
