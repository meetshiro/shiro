// `shiro skill check`: a skill (a folder, a SKILL.md, a .zip or a link) checked as the app checks
// it before an import or a gallery submission; no account needed. Skills are always the writer's,
// kept in their library, never in a project: they are added in Settings › Skills.
import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import {
  checkEntries,
  checkSkill,
  checkSkillUrl,
  checkSkillZip,
  hasErrors,
  type CheckedSkill,
  type SkillProblem,
} from '@shiro/ai'

interface Io {
  out: (line: string) => void
  err: (line: string) => void
}

const MESSAGES: Record<SkillProblem['code'], string> = {
  missing: 'No SKILL.md found',
  several: 'More than one skill found; importing the first',
  frontMatter: 'SKILL.md needs front matter with a name and a description',
  renamed: 'The name is not a folder name; using "{detail}"',
  kind: 'Unknown kind "{detail}"; using craft',
  empty: 'The skill has no instructions',
  description: 'The description is longer than 1,024 characters',
  short: 'The short version is about {detail} tokens; Guided models get about 300',
  shortLong: 'The short version is about {detail} tokens, more than twice the limit',
  tooBig: 'Too large ({detail} bytes)',
  tooMany: 'Too many files ({detail})',
  fileType: 'Only Markdown and text files are allowed',
  code: 'Skills cannot contain code',
  tools: 'Asks the model to use tools or ignore its instructions: "{detail}"',
  network: 'Reaches for the network: "{detail}"',
  exfiltration: 'Asks to send the writer’s text somewhere: "{detail}"',
  quoteLong: 'A quote is longer than about 50 words: "{detail}"',
  quotes: 'More than a few quotes ({detail})',
}

export function problemLine(p: SkillProblem): string {
  const msg = MESSAGES[p.code].replace('{detail}', p.detail ?? '')
  return `${p.level}: ${p.file ? `${p.file}: ` : ''}${msg}`
}

/** Text files of a folder, by name, one level deep: a skill's folder. */
async function folderEntries(dir: string): Promise<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {}
  for (const e of await readdir(dir, { withFileTypes: true }))
    if (e.isFile())
      out[`${basename(dir)}/${e.name}`] = new Uint8Array(await readFile(join(dir, e.name)))
  return out
}

/** Reads a skill from a folder, a SKILL.md (with the files beside it), a .zip or a link. */
export async function readSkill(
  source: string,
  doFetch: typeof fetch = fetch,
): Promise<CheckedSkill> {
  if (/^https?:\/\//i.test(source)) return checkSkillUrl(source, doFetch)
  const path = resolve(source)
  const s = await stat(path).catch(() => null)
  if (!s) throw new Error(`Not found: ${source}`)
  if (s.isDirectory()) return checkEntries(await folderEntries(path))
  if (/\.zip$/i.test(path)) return checkSkillZip(new Uint8Array(await readFile(path)))
  if (/^skill\.md$/i.test(basename(path))) return checkEntries(await folderEntries(dirname(path)))
  return checkSkill({ 'SKILL.md': new Uint8Array(await readFile(path)) })
}

export async function skillCommand(
  action: string | undefined,
  args: string[],
  opts: { json?: boolean },
  io: Io,
  doFetch?: typeof fetch,
): Promise<number> {
  if (action !== 'check') {
    io.err('Usage: shiro skill check <folder|SKILL.md|zip|url>')
    return 2
  }
  const [source] = args
  if (!source) {
    io.err('What to check? Usage: shiro skill check <folder|SKILL.md|zip|url>')
    return 2
  }
  const c = await readSkill(source, doFetch)
  if (opts.json) io.out(JSON.stringify(c.problems, null, 2))
  else {
    for (const p of c.problems) io.out(problemLine(p))
    if (!c.problems.length) io.out(`${c.skill!.name}: no problems found`)
  }
  return hasErrors(c) ? 1 : 0
}
