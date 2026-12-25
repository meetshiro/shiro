import { actionsFromFiles } from './actions/builtin'
import type { Action, ActionProblem } from './actions/format'
import { parseSkill, type Skill } from './agent/skills'

/**
 * A plugin's skills and actions (plugins spec sections 4 and 5), read from its files. The
 * manifest is the SDK's; only what this needs of it is named here.
 */
export interface PluginLayersInput {
  manifest: {
    id: string
    name: string
    skills?: string[]
    actions?: string[]
    contributes?: { variables?: { id: string }[]; trackers?: string[] }
  }
  files: Record<string, string>
}

export interface PluginContent {
  skills: Skill[]
  actions: Action[]
  problems: { file: string; problems: ActionProblem[] }[]
}

/**
 * Reads a plugin's skills and actions. A skill is named after the plugin and carries its name;
 * gallery and file plugins are someone else's text, read as data.
 */
export function pluginContent(
  p: PluginLayersInput,
  opts: { untrusted?: boolean; builtin?: boolean } = {},
): PluginContent {
  const problems: PluginContent['problems'] = []
  const skills: Skill[] = []
  for (const dir of p.manifest.skills ?? []) {
    const root = dir.replace(/\/$/, '')
    const prefix = root === '.' ? '' : `${root}/`
    const text = p.files[`${prefix}SKILL.md`]
    if (text === undefined) {
      problems.push({
        file: `${prefix}SKILL.md`,
        problems: [{ level: 'error', message: 'Missing' }],
      })
      continue
    }
    const extra = Object.fromEntries(
      Object.entries(p.files)
        .filter(
          ([f]) =>
            f.startsWith(prefix) &&
            f !== `${prefix}SKILL.md` &&
            !f.slice(prefix.length).includes('/'),
        )
        .filter(([f]) => /\.(md|txt)$/i.test(f))
        .map(([f, v]) => [f.slice(prefix.length), v]),
    )
    const s = parseSkill(text, 'plugin', { 'SKILL.md': text, ...extra })
    if (!s) {
      problems.push({
        file: `${prefix}SKILL.md`,
        problems: [{ level: 'error', message: 'A skill needs a name and a description' }],
      })
      continue
    }
    // Named `<plugin id>/<skill name>`, so two plugins' skills never clash (plugins spec 4).
    skills.push({
      ...s,
      name: `${p.manifest.id}/${s.name}`,
      plugin: { id: p.manifest.id, name: p.manifest.name },
    })
  }
  const a = actionsFromFiles(
    p.files,
    {
      plugin: p.manifest.id,
      ...(opts.builtin ? { builtin: true } : {}),
      ...(opts.untrusted ? { untrusted: true } : {}),
      pluginVariables: (p.manifest.contributes?.variables ?? []).map((v) => v.id),
    },
    // Trackers (docs/analysis 20.1) are actions with a `run` block: they read like the rest.
    [...(p.manifest.actions ?? []), ...(p.manifest.contributes?.trackers ?? [])],
  )
  return { skills, actions: a.actions, problems: [...problems, ...a.problems] }
}

/**
 * A bare skill folder read as a plugin with one skill (plugins spec section 4): what a SKILL.md
 * made before plugins becomes, so nothing written before breaks.
 */
export function skillAsPlugin(files: Record<string, string>, author = 'Anonymous') {
  const s = files['SKILL.md'] ? parseSkill(files['SKILL.md'], 'plugin', files) : null
  if (!s) return null
  return {
    manifest: {
      id: `skill.${s.name}`,
      name: s.title ?? s.name,
      ...(s.titleFr ? { nameFr: s.titleFr } : {}),
      version: '1.0.0',
      description: s.description,
      ...(s.descriptionFr ? { descriptionFr: s.descriptionFr } : {}),
      author: author || 'Anonymous',
      repository: 'https://meetshiro.com/plugins',
      ai: true,
      skills: ['.'],
      permissions: [] as never[],
      contributes: {},
    },
    files,
  }
}

/**
 * What a plugin's actions may do by their kind (plugins spec section 5.7), shown at install
 * beside its permissions: Write and Rewrite read, use the writer's models and suggest; Analyze
 * reads, uses models and comments or suggests; Chat reads and uses models.
 */
export function impliedPermissions(actions: { kind: string; output: { to?: string } }[]): string[] {
  const out = new Set<string>()
  for (const a of actions) {
    out.add('read')
    out.add('ai')
    if (a.kind === 'write' || a.kind === 'rewrite') out.add('suggest')
    if (a.kind === 'analyze') out.add(a.output.to === 'comments' ? 'comment' : 'suggest')
  }
  return [...out]
}
