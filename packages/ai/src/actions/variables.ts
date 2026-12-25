import { bookOf, langOf } from '@shiro/core'
import {
  readProse,
  sceneBeatList,
  tipsText,
  sceneInfo,
  type BookStructure,
  type EntryKind,
} from '@shiro/core'
import {
  entryText,
  findScene,
  isHidden,
  outline,
  textOf,
  visibleEntries,
  type Book,
} from '../agent/book'
import {
  projectCard,
  readersWho,
  readingGrades,
  worldPicks,
  type WorldPick,
} from '../agent/context'
import { writtenIn } from '../agent/spelling'
import { findAll } from '../agent/text'
import { sceneStructureVariable } from '../agent/structures'
import { keptFacts, knowledgeCast, knowledgeSecrets } from '../analysis/knowledge'

/**
 * Where an action runs: the scene, what is selected, and the caret. `before` and `after` are the
 * scene's text on each side of the caret (or of the selection), as the editor reports them.
 */
export interface ActionPlace {
  scene?: string
  selection?: string
  before?: string
  after?: string
  /** Analyze on a chapter or the book. */
  chapter?: string
  /** The end of the previous scene when it is not in the vault yet (Next scenes drafts). */
  previous?: string
  /** The paragraph (or paragraphs) the selection sits in, as the editor has them. */
  paragraph?: string
}

export interface VariableInput {
  book: Book
  place: ActionPlace
  form?: Record<string, unknown>
  steps?: Record<string, string>
  guide?: string
  length?: string
  /** The words the scene aims for, as the draft will ask them (`{{scene.aim}}`). */
  words?: number
  /** A World entry chosen in an `entry` form field. */
  entry?: string
  /** Variables a plugin's script provides, already resolved. */
  plugin?: Record<string, string>
  /** An analyzer's settings as the prompt reads them (docs/analysis section 11.3). */
  settings?: Record<string, string>
  /** The book structure chosen in a `structure` form field. */
  structure?: BookStructure
  /** World entries pinned to or left out of `world.mentioned`. */
  world?: { pinned?: string[]; excluded?: string[] }
  /** Told which entries `world.mentioned` picked, and why. */
  onWorld?: (picks: WorldPick[]) => void
  /** What each character knows at the start of the scope, for Knowledge's review (8.3). */
  known?: string
  /** The rule a World rules check reads a chapter against (13.6). */
  rule?: string
}

const KIND_OF: Record<string, EntryKind[]> = {
  'world.characters': ['character'],
  'world.places': ['place'],
  'world.items': ['item'],
  'world.lore': ['lore', 'group', 'event', 'idea'],
}

/** What a section's beats are in non-fiction, in the book's language. */
const KEY_POINTS = {
  en: 'This book is non-fiction: its beats are the section’s key points, the ideas it makes in the order the reader meets them, each a headline and one sentence on what the reader takes away.',
  fr: 'Ce livre est un essai ou un document : ses temps forts sont les points clés de la section, les idées qu’elle avance dans l’ordre où le lecteur les rencontre, chacune un titre et une phrase sur ce que le lecteur en retient.',
  de: 'Dieses Buch ist ein Sachbuch: Seine Beats sind die Kernpunkte des Abschnitts, die Gedanken, die er entwickelt, in der Reihenfolge, in der die Leserin oder der Leser ihnen begegnet, jeder eine Überschrift und ein Satz dazu, was davon bleibt.',
  es: 'Este libro es de no ficción: sus puntos clave son las ideas clave de la sección, en el orden en que el lector las encuentra, cada una un titular y una frase sobre lo que el lector se lleva.',
  hi: 'यह किताब नॉन-फ़िक्शन है: इसकी बीट इस खंड के मुख्य बिंदु हैं, यानी वे विचार जो यह उसी क्रम में रखता है जिसमें पाठक उनसे मिलता है, हर एक का एक शीर्षक और एक वाक्य कि पाठक उससे क्या लेकर जाता है।',
  ja: 'この本はノンフィクションです。ビートはこの節の要点、つまり読者が出会う順に示される考えで、それぞれ見出しと、読者が持ち帰るものを述べた一文から成ります。',
} as const

const join = (v: unknown) =>
  Array.isArray(v) ? v.map(String).join('; ') : typeof v === 'string' ? v : ''
const strip = (s: string) => s.replace(/^\[\[|\]\]$/g, '')

/** A getter for every variable of the plugins spec (section 5.2); unknown names give undefined. */
export function variableGetter(input: VariableInput): (name: string) => string | undefined {
  const b = input.book
  const found = input.place.scene ? findScene(b, input.place.scene) : undefined
  // A scene hidden from Shiro gives no title, details or text to any variable: only its place.
  const node = found && !isHidden(b, found.id) ? found : undefined
  const body = node ? textOf(b, node.id) : ''
  const cache = new Map<string, string | undefined>()
  const scenes = b.vault.scenes()
  const at = found ? scenes.findIndex((s) => s.id === found.id) : -1
  // Facts as of the scene the action works on (docs/analysis 7.2), else the open one.
  const here = found?.id
  // Prompts are in the book's language, as the runner picks them.
  const lang = langOf(b.vault.project.language)

  const compute = (name: string): string | undefined => {
    if (name.startsWith('form.')) return fmt(input.form?.[name.slice(5)])
    if (name.startsWith('step.')) return input.steps?.[name.slice(5)]
    if (name.startsWith('plugin.')) return input.plugin?.[name.slice(7)]
    if (name.startsWith('settings.')) return input.settings?.[name.slice(9)] ?? ''
    if (name.startsWith('facts.')) return node ? keptFacts(b, node.id, name.slice(6)) : ''
    if (name in KIND_OF) {
      const kinds = KIND_OF[name]!
      return visibleEntries(b)
        .filter((e) => kinds.includes(e.kind))
        .map((e) => entryText(b, e, false, here))
        .join('\n\n')
    }
    switch (name) {
      case 'selection':
        return input.place.selection ?? ''
      case 'before':
        return input.place.before ?? (input.place.selection ? '' : body)
      case 'after':
        return input.place.after ?? ''
      case 'scene':
        return node ? `${node.title}\n\n${body}` : ''
      case 'scene.title':
        return node?.title ?? ''
      case 'scene.synopsis':
        return node ? sceneInfo(node).synopsis : ''
      case 'scene.beats':
        return node ? join(node.meta.beats) : ''
      case 'scene.tips':
        // The plan's open tips, a question with the writer's answer (docs/templates, “The scene's
        // plan”).
        return node ? tipsText(node.meta) : ''
      case 'scene.beats.numbered':
        return node
          ? sceneBeatList(node)
              .filter((x) => x.trim())
              .map((x, i) => `${i + 1}. ${x}`)
              .join('\n')
          : ''
      case 'scene.structure':
        return node ? sceneStructureVariable(b, node) : ''
      case 'scene.aim': {
        // The scene's share of the book as the run reckons it, else the writer's own target.
        const own = node ? sceneInfo(node).target : undefined
        const w = input.words ?? (own && own > 0 ? own : 0)
        return node && w > 0 ? String(Math.round(w)) : ''
      }
      case 'scene.aim.beats': {
        // A beat is about 250 words of draft: a short scene gets few, a long one no more than 8.
        const w = Number(get('scene.aim') || 0)
        return w > 0 ? String(Math.min(8, Math.max(2, Math.round(w / 250)))) : ''
      }
      case 'previous.beats': {
        const prev = scenes
          .slice(0, Math.max(0, at))
          .reverse()
          .find((s) => !isHidden(b, s.id))
        return prev
          ? sceneBeatList(prev)
              .filter((x) => x.trim())
              .map((x, i) => `${i + 1}. ${x}`)
              .join('\n')
          : ''
      }
      case 'scene.keypoints':
        // Non-fiction plans key points, not story beats (docs/start-with-ai, "Beats").
        return bookOf(b.vault.project, b.vault.series).fiction ? '' : KEY_POINTS[lang]
      case 'structure.name':
        return input.structure?.name ?? ''
      case 'structure': {
        const s = input.structure
        return s ? s.beats.map((x) => `- ${x.name} (${x.at}%): ${x.text}`).join('\n') : ''
      }
      case 'scene.pov':
        return node ? (sceneInfo(node).pov ?? '') : ''
      case 'scene.location':
        return node ? (sceneInfo(node).location ?? '') : ''
      case 'scene.time':
        return node ? (sceneInfo(node).storyTime ?? '') : ''
      case 'scene.cast':
        return node ? sceneInfo(node).cast.map(strip).join(', ') : ''
      case 'previous': {
        if (input.place.previous !== undefined) return input.place.previous
        const prev = at > 0 ? scenes[at - 1] : undefined
        return prev ? textOf(b, prev.id) : ''
      }
      case 'next': {
        const next = at >= 0 ? scenes[at + 1] : undefined
        return next ? textOf(b, next.id) : ''
      }
      case 'chapter': {
        const chapterId =
          input.place.chapter ?? (found ? b.vault.parentOf(found.id)?.id : undefined)
        return outline(b)
          .filter((r) => r.chapterId === chapterId)
          .map((r) => `${r.title}: ${r.synopsis || '(no synopsis)'}`)
          .join('\n')
      }
      case 'outline':
        // A scene with no synopsis shows how it opens, so an imported draft can still be read.
        return outline(b)
          .map(
            (r) =>
              `${r.n}. ${r.title} (${r.chapter}): ${r.synopsis || opening(textOf(b, r.id)) || '(no synopsis)'}`,
          )
          .join('\n')
      case 'project':
        return projectCard(b)
      case 'world.mentioned': {
        // An empty scene still has its synopsis, beats and cast to name who is in it.
        const info = node ? sceneInfo(node) : null
        const where = [
          body,
          input.place.selection ?? '',
          input.guide ?? '',
          info?.synopsis ?? '',
          node ? join(node.meta.beats) : '',
          info ? info.cast.map(strip).join(', ') : '',
          info?.pov ?? '',
          info?.location ?? '',
        ].join('\n')
        const picks = worldPicks(b, where, 12, input.world)
        input.onWorld?.(picks)
        return picks.map((p) => entryText(b, p.entry, false, here)).join('\n\n')
      }
      case 'entry': {
        const e = input.entry ? b.world?.get(input.entry) : undefined
        return e ? entryText(b, e, true, here) : ''
      }
      case 'guide':
        return input.guide ?? ''
      case 'length':
        return input.length ?? ''
      case 'language':
        return writtenIn(b.vault.project)
      case 'knowledge.cast':
        return node ? knowledgeCast(b, node.id) : ''
      case 'knowledge.secrets':
        return node ? knowledgeSecrets(b, node.id) : ''
      case 'knowledge.known':
        return input.known ?? ''
      case 'world.rule':
        return input.rule ?? ''
      case 'paragraph':
        return input.place.paragraph ?? paragraphOf(body, input.place.selection ?? '')
      case 'readers':
        return readersWho(b.vault.project, lang)
      case 'reading.band':
        return readingGrades(b.vault.project, lang)
      case 'reading.target':
        return String(readProse(b.vault.project).targetGrade)
      case 'reading.floor': {
        const floor = readProse(b.vault.project).floorGrade
        return floor > 0 ? String(floor) : ''
      }
      default:
        return input.form && name in input.form ? fmt(input.form[name]) : undefined
    }
  }
  const get = (name: string): string | undefined => {
    if (!cache.has(name)) cache.set(name, compute(name))
    return cache.get(name)
  }
  return get
}

function fmt(v: unknown): string {
  if (v === undefined || v === null) return ''
  if (typeof v === 'boolean') return v ? 'yes' : 'no'
  return String(v)
}

/** The paragraphs of a scene that hold a passage, else the passage itself. */
function paragraphOf(body: string, passage: string): string {
  const hit = passage.trim() ? findAll(body, passage)[0] : undefined
  if (!hit) return passage
  const start = body.lastIndexOf('\n\n', hit.from)
  const end = body.indexOf('\n\n', hit.to)
  return body.slice(start < 0 ? 0 : start + 2, end < 0 ? body.length : end).trim()
}

/** The first words of a scene, for an outline row without a synopsis. */
function opening(body: string, words = 40): string {
  const w = body
    .replace(/[#>*_`~[\]]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  return w.length ? `opens: "${w.slice(0, words).join(' ')}${w.length > words ? '…' : ''}"` : ''
}
