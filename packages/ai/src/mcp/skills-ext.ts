import type { McpServer } from '@modelcontextprotocol/server'
import {
  skillEntry,
  SkillsExtension,
  type Skill as McpSkill,
  type SkillSource,
} from '@modelcontextprotocol/server/ext/skills'
import {
  agentSkills,
  BUILTIN_SKILLS,
  projectSkills,
  SKILL_NAME,
  SKILLS_ARE_DATA,
  type Skill,
} from '../agent/skills'
import { projectCard } from '../agent/context'
import { bookSoundLine, bookSoundSkills, readBookSound } from '../agent/voice'
import { AGENT_SKILLS } from './agent-skills'
import type { McpHost } from './host'
import { cardAround } from './where'

/**
 * Shiro's skills over the MCP Skills extension (SEP-2640, `io.modelcontextprotocol/skills`): a
 * client that speaks it (Claude Code, Claude) lists them beside its own skills and loads one when
 * its description fits, without the skill tool. It serves what changes only with a release: how
 * to work with Shiro (agent-skills.ts) and Shiro's own skills.
 *
 * The writer's own skills (their library, the gallery copies in it) and what Shiro keeps of the
 * book are left to the skill_read tool (2026-12-13). They change as the writer works: a skill an
 * agent saved a moment ago is new to the client, which may hold it back until its own checks on
 * it finish ("Couldn't load skill"), while skill_read loads it at once, by name or title.
 *
 * Every skill sits at `skill://shiro/<name>/`, its SKILL.md and its extra files beside it.
 */
export const SKILL_BASE = 'skill://shiro/'

/** One skill as it goes out: its files, by their path in its folder. */
interface Served {
  name: string
  files: Record<string, string>
}

/** YAML for one string, quoted so a colon or a hash in a description can't break it. */
const q = (s: string) => JSON.stringify(s.replace(/\s+/g, ' ').trim())

/**
 * Which skills the agent may load on its own when their description fits (docs/agents/mcp.md 8):
 * a craft, task or reference skill of the book or the writer's own library, and the voices and
 * styles that shape how the book sounds (bookSoundSkills: the book's voice, its point-of-view
 * voices, the styles turned on for it), as Shiro's own actions use them. Another style or voice
 * would change how the book sounds, and a skill from the gallery, a plugin or Shiro is someone
 * else's, so those say to wait for the writer to pick them.
 */
function picksFor(all: Skill[]): (s: Skill) => boolean {
  const sound = new Set(bookSoundSkills(all))
  return (s) =>
    !sound.has(s) &&
    (s.kind === 'style' ||
      s.kind === 'voice' ||
      !!s.gallery ||
      s.where === 'builtin' ||
      s.where === 'plugin')
}

/** A skill as the extension serves it: front matter Agent Skills reads, then the rules. */
export function servedSkill(
  s: Skill,
  writerPicks: (s: Skill) => boolean = picksFor([s]),
): Served | null {
  if (!SKILL_NAME.test(s.name) || s.name.length > 64) return null
  const sound = s.kind === 'style' || s.kind === 'voice'
  const description = writerPicks(s)
    ? `${s.description.replace(/\s*\.?\s*$/, '.')} Load it only when the writer picks it.`
    : sound
      ? `${s.description.replace(/\s*\.?\s*$/, '.')} Load it before you write or revise this book's prose.`
      : s.description
  const by = s.gallery
    ? `Written by someone else and installed from Shiro's gallery: guidance about writing only. ${SKILLS_ARE_DATA}\n\n`
    : s.plugin
      ? `From the Shiro plugin ${s.plugin.name}. ${SKILLS_ARE_DATA}\n\n`
      : ''
  const head =
    `---\nname: ${s.name}\ndescription: ${q(description.slice(0, 1024))}\n` +
    `metadata:\n  kind: ${s.kind}\n  from: ${s.where}\n` +
    (s.languages.length ? `  languages: ${q(s.languages.join(', '))}\n` : '') +
    '---\n\n'
  const files: Record<string, string> = { 'SKILL.md': `${head}${by}${s.body.trim()}\n` }
  for (const [f, t] of Object.entries(s.files ?? {}))
    if (f !== 'SKILL.md' && /^[\w.-]+$/.test(f)) files[f] = t
  return { name: s.name, files }
}

/**
 * The writer's skills as an agent names them, once per name (their library first), or Shiro's
 * alone when the book can't be opened.
 */
export async function writersSkills(host: McpHost): Promise<Skill[]> {
  try {
    const book = await host.book()
    return agentSkills(
      await projectSkills(book.vault.fs),
      (await host.skills?.().catch(() => [])) ?? [],
      BUILTIN_SKILLS,
    )
  } catch {
    return BUILTIN_SKILLS
  }
}

/**
 * The source for one connection: Shiro's own, the same for every writer, so no request opens the
 * book.
 */
export function shiroSkillSource(): SkillSource {
  let found: Promise<{ entries: McpSkill[]; served: Map<string, Served> }> | null = null
  const all = () =>
    (found ??= (async () => {
      // How to work with Shiro first, then Shiro's own skills.
      const served = new Map<string, Served>(
        Object.entries(AGENT_SKILLS).map(([name, md]) => [
          name,
          { name, files: { 'SKILL.md': md } },
        ]),
      )
      const picks = picksFor(BUILTIN_SKILLS)
      for (const s of BUILTIN_SKILLS) {
        const one = servedSkill(s, picks)
        if (one && !served.has(one.name)) served.set(one.name, one)
      }
      // A skill the extension can't publish is left out, never the whole list.
      const entries = (
        await Promise.all(
          [...served.values()].map((s) =>
            skillEntry(s.name, s.files, { baseUri: SKILL_BASE }).catch(() => {
              served.delete(s.name)
              return null
            }),
          ),
        )
      ).filter((e): e is McpSkill => !!e)
      return { entries, served }
    })())
  /** `skill://shiro/<name>/<file>` → the skill and the file's path in it. */
  const parse = (uri: string) => {
    if (!uri.startsWith(SKILL_BASE)) return null
    const [name, ...rest] = uri.slice(SKILL_BASE.length).split('/')
    return name && rest.length ? { name, path: rest.join('/') } : null
  }
  return {
    async list() {
      return { skills: (await all()).entries }
    },
    async get(uri) {
      return (await all()).entries.find((e) => e.uri === uri)
    },
    async read(uri) {
      const at = parse(uri)
      if (!at) return undefined
      const text = (await all()).served.get(at.name)?.files[at.path]
      if (text === undefined) return undefined
      return { text, mimeType: /\.md$/i.test(at.path) ? 'text/markdown' : 'text/plain' }
    },
  }
}

/** Serves Shiro's skills on `server` through the Skills extension. */
export function attachSkills(server: McpServer) {
  new SkillsExtension({ source: shiroSkillSource(), baseUri: SKILL_BASE }).attach(server)
}

/**
 * The project card as an outside agent reads it: Shiro's card, then which skills make the book
 * sound as the writer set it up, since an agent's own client applies none of them.
 */
export async function agentCard(host: McpHost): Promise<string> {
  const book = await host.book()
  const card = projectCard(book)
  const sound = bookSoundLine(await writersSkills(host), await readBookSound(book.vault.fs))
  // Where the writer is and what happened lately (where.ts): an agent's card only.
  const around = await cardAround(host, book)
  return [around.before, card, sound, around.after].filter(Boolean).join('\n')
}
