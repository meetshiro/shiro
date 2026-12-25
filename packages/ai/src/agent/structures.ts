import {
  builtinStructures,
  sceneSlots,
  structureBeatsOf,
  type AvailableStructure,
  type BinderNode,
  type BookStructure,
  type SceneStructure,
  type Structure,
} from '@shiro/core'
import { HIDDEN_TITLE, isHidden, type Book } from './book'
import type { Skill } from './skills'

/**
 * Structures (docs/structures) as Shiro reads them: every structure is also a craft skill, so the
 * writer can ask about any of them, and a structure the writer edited changes what Shiro says.
 * The book's own structures are in its context.
 */

/** Old skill names that now load a structure, so anything that lists them keeps working. */
export const STRUCTURE_SKILL_ALIASES: Record<string, string> = {
  'save-the-cat-beats': 'save-the-cat',
  'three-act-structure': 'three-act',
}

/** The skill a name means, following the aliases. */
export function findSkill<T extends { name: string }>(skills: T[], name: string): T | undefined {
  return (
    skills.find((s) => s.name === name) ??
    skills.find((s) => s.name === STRUCTURE_SKILL_ALIASES[name])
  )
}

/** A skill's name for a structure: its id, or `<plugin id>/<id>` for a plugin's. */
export function structureSkillName(s: AvailableStructure): string {
  return s.plugin ? `${s.plugin.id}/${s.id}` : s.id
}

const credit = (s: Structure) => (s.by ? ` (${s.by})` : '')
/** Japanese brackets, with no space. */
const creditJa = (s: Structure) => (s.by ? `（${s.by}）` : '')

function bookBody(s: BookStructure): string {
  const lines = [
    `${s.name}${credit(s)}: ${s.beats.length} beats in ${s.parts.length} ${s.parts.length === 1 ? 'part' : 'parts'} (${s.parts.map((p) => `${p.name} to ${p.to}%`).join(', ')}).`,
    '',
    'Each beat starts at its share of the book:',
    ...s.beats.map(
      (b) => `- ${b.name} (${b.at}%${b.plotline ? `, ${b.plotline}` : ''}): ${b.text || '—'}`,
    ),
    '',
    'A structure is an indication, never a rule. When checking a book, name the scene that carries each beat, or say it is missing. Never force a beat onto a scene that does not carry it.',
  ]
  return lines.join('\n')
}

function sceneBody(s: SceneStructure): string {
  return [
    `${s.name}${credit(s)}: a scene's beats in ${s.slots.length} slots, in order.`,
    '',
    ...s.slots.map((x) => `- ${x.name}: ${x.text || '—'}`),
    '',
    "Propose one beat per slot, in this order. A scene structure guides; it never overrides the writer's scene.",
  ].join('\n')
}

/**
 * A structure as a craft skill; `fr`, `de`, `es`, `hi` and `ja` are its French, German, Spanish,
 * Hindi and Japanese versions, for the titles in those languages.
 */
export function structureSkill(
  s: AvailableStructure,
  fr?: Structure,
  de?: Structure,
  es?: Structure,
  hi?: Structure,
  ja?: Structure,
): Skill {
  const book = s.kind === 'book'
  return {
    name: structureSkillName(s),
    title: s.name,
    ...(fr && fr.name !== s.name ? { titleFr: fr.name } : {}),
    description: book
      ? `Use to plan a book with, or check it against, ${s.name}${credit(s)}: ${s.beats.length} beats.`
      : `Use to plan or check a scene's beats as ${s.name}: ${s.slots.map((x) => x.name).join(', ')}.`,
    ...(fr
      ? {
          descriptionFr: book
            ? `Pour bâtir un livre avec ${fr.name}${credit(fr)}, ou le vérifier.`
            : `Pour bâtir ou vérifier les temps forts d'une scène : ${(fr as SceneStructure).slots?.map((x) => x.name).join(', ') ?? ''}.`,
        }
      : {}),
    ...(de && de.name !== s.name ? { titleDe: de.name } : {}),
    ...(de
      ? {
          descriptionDe: book
            ? `Um ein Buch mit ${de.name}${credit(de)} aufzubauen oder es daran zu prüfen.`
            : `Um die Beats einer Szene aufzubauen oder zu prüfen: ${(de as SceneStructure).slots?.map((x) => x.name).join(', ') ?? ''}.`,
        }
      : {}),
    ...(es && es.name !== s.name ? { titleEs: es.name } : {}),
    ...(es
      ? {
          descriptionEs: book
            ? `Para construir un libro con ${es.name}${credit(es)}, o comprobarlo.`
            : `Para construir o comprobar los puntos clave de una escena: ${(es as SceneStructure).slots?.map((x) => x.name).join(', ') ?? ''}.`,
        }
      : {}),
    ...(hi && hi.name !== s.name ? { titleHi: hi.name } : {}),
    ...(hi
      ? {
          descriptionHi: book
            ? `${hi.name}${credit(hi)} के आधार पर किताब की योजना बनाने या उसे जाँचने के लिए।`
            : `किसी दृश्य की बीट बनाने या जाँचने के लिए: ${(hi as SceneStructure).slots?.map((x) => x.name).join(', ') ?? ''}।`,
        }
      : {}),
    ...(ja && ja.name !== s.name ? { titleJa: ja.name } : {}),
    ...(ja
      ? {
          descriptionJa: book
            ? `${ja.name}${creditJa(ja)}で作品を組み立てる、または照らし合わせて確認するときに使います。`
            : `シーンのビートを組み立てる・確認するときに使います：${(ja as SceneStructure).slots?.map((x) => x.name).join('、') ?? ''}。`,
        }
      : {}),
    kind: 'craft',
    languages: ['en', 'fr', 'de', 'es', 'hi', 'ja'],
    short: book
      ? `${s.name}: ${s.beats.map((b) => `${b.name} (${b.at}%)`).join(', ')}. Name the scene that carries each beat, or say it is missing.`
      : `${s.name}: ${s.slots.map((x) => x.name).join(', ')}. One beat per slot, in order.`,
    body: book ? bookBody(s) : sceneBody(s),
    ...(s.plugin ? { plugin: s.plugin } : {}),
    where: s.where === 'builtin' ? 'builtin' : s.where === 'plugin' ? 'plugin' : 'project',
  }
}

/** Every structure as a skill, once per name, the first of each kept. */
export function structureSkills(
  list: AvailableStructure[],
  fr: Structure[] = [],
  de: Structure[] = [],
  es: Structure[] = [],
  hi: Structure[] = [],
  ja: Structure[] = [],
): Skill[] {
  const seen = new Set<string>()
  const out: Skill[] = []
  for (const s of list) {
    const name = structureSkillName(s)
    if (seen.has(name)) continue
    seen.add(name)
    out.push(
      structureSkill(
        s,
        fr.find((x) => x.id === s.id && x.kind === s.kind),
        de.find((x) => x.id === s.id && x.kind === s.kind),
        es.find((x) => x.id === s.id && x.kind === s.kind),
        hi.find((x) => x.id === s.id && x.kind === s.kind),
        ja.find((x) => x.id === s.id && x.kind === s.kind),
      ),
    )
  }
  return out
}

/** Shiro's own structures as skills, with their French, German, Spanish, Hindi and Japanese titles. */
export const BUILTIN_STRUCTURE_SKILLS: Skill[] = structureSkills(
  builtinStructures('en'),
  builtinStructures('fr'),
  builtinStructures('de'),
  builtinStructures('es'),
  builtinStructures('hi'),
  builtinStructures('ja'),
)

// ---------------------------------------------------------------- the book's structures in context

/** The scene structure a scene uses: its own, else the book's default. */
export function sceneStructureOf(b: Book, node: Pick<BinderNode, 'meta'>): SceneStructure | null {
  const id =
    (typeof node.meta.scene_structure === 'string' && node.meta.scene_structure) ||
    (typeof b.vault.project.scene_structure === 'string' && b.vault.project.scene_structure) ||
    ''
  return (id && b.structures?.scenes.find((s) => s.id === id)) || null
}

/** A line on the book's structure and where its beats are, for the project card. */
export function structureCard(b: Book): string {
  const s = b.structures?.book
  if (!s) return ''
  const carried = new Map<string, string>()
  for (const n of b.vault.scenes())
    for (const beat of structureBeatsOf(n))
      if (!carried.has(beat)) carried.set(beat, isHidden(b, n.id) ? HIDDEN_TITLE : n.title)
  const placed = s.beats.filter((x) => carried.has(x.name))
  const open = s.beats.filter((x) => !carried.has(x.name))
  return [
    `Book structure: ${s.name}${credit(s)}, an indication the writer chose, never a rule.`,
    placed.length
      ? `Beats placed: ${placed.map((x) => `${x.name} (${carried.get(x.name)})`).join(', ')}.`
      : '',
    open.length ? `Not placed yet: ${open.map((x) => `${x.name} (${x.at}%)`).join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

/** Lines about one scene's structures: the book beat it carries and its scene structure's slots. */
export function sceneStructureLines(b: Book, node: Pick<BinderNode, 'meta'>): string[] {
  const out: string[] = []
  const beats = structureBeatsOf(node)
  const s = b.structures?.book
  if (s && beats.length)
    out.push(`Carries the beat${beats.length > 1 ? 's' : ''} ${beats.join(', ')} of ${s.name}.`)
  const sc = sceneStructureOf(b, node)
  if (sc)
    out.push(
      `Scene structure ${sc.name}: ${sceneSlots(node, sc)
        .map((x) => `${x.name ?? 'Beat'}: ${x.value || '(empty)'}`)
        .join('; ')}`,
    )
  return out
}

/** The `{{scene.structure}}` variable: the slots a scene's beats fill, with their questions. */
export function sceneStructureVariable(b: Book, node: Pick<BinderNode, 'meta'>): string {
  const sc = sceneStructureOf(b, node)
  if (!sc) return ''
  return [
    `${sc.name}, one beat per slot in this order:`,
    ...sc.slots.map((x, i) => `${i + 1}. ${x.name}: ${x.text}`),
  ].join('\n')
}
