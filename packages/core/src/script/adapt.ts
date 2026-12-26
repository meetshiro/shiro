// Prose to script (docs/script, "Adapt"): a novel's scenes adapted into a linked script project.
// The first adaptation makes a screenplay (or a stage play) beside the novel; each script scene
// keeps `from:` the scene it came from and a print of that scene's text, so the script can say
// when its source has changed since. A chapter or the whole book goes through a step outline
// first: headings and a line each, often fewer scenes than the prose, which the writer edits
// before each scene is written in order. How close to the prose is the writer's choice.
import type { BookFormat } from '../book'
import type { BinderNode, ProjectFile, Vault } from '../vault/vault'

/** How close an adaptation keeps to the prose. */
export type Closeness = 'faithful' | 'balanced' | 'free'
export const CLOSENESS: readonly Closeness[] = ['faithful', 'balanced', 'free']

/** The novel's side of the link: the script project it is adapted into. */
export interface AdaptationLink {
  /** The script project's id (its project.json `id`). */
  project: string
  title: string
  format: 'screenplay' | 'stage-play'
  /** The closeness chosen last, kept for the next run. */
  closeness?: Closeness
}

/** The script's side: the book it is adapted from. */
export interface AdaptedFromLink {
  project: string
  title: string
}

export const adaptationOf = (p: ProjectFile): AdaptationLink | null => {
  const a = (p as { adaptation?: unknown }).adaptation as Partial<AdaptationLink> | undefined
  return a && typeof a.project === 'string' && typeof a.title === 'string'
    ? {
        project: a.project,
        title: a.title,
        format: a.format === 'stage-play' ? 'stage-play' : 'screenplay',
        ...(CLOSENESS.includes(a.closeness as Closeness) ? { closeness: a.closeness } : {}),
      }
    : null
}

export const adaptedFromOf = (p: ProjectFile): AdaptedFromLink | null => {
  const a = (p as { adaptedFrom?: unknown }).adaptedFrom as Partial<AdaptedFromLink> | undefined
  return a && typeof a.project === 'string' && typeof a.title === 'string'
    ? { project: a.project, title: a.title }
    : null
}

/** The script project's name: the book's, with what it is. */
export function scriptProjectTitle(
  title: string,
  format: 'screenplay' | 'stage-play',
  lang: string,
) {
  const words: Record<string, [string, string]> = {
    fr: ['scénario', 'pièce'],
    de: ['Drehbuch', 'Theaterstück'],
    es: ['guion', 'obra de teatro'],
    hi: ['पटकथा', 'नाटक'],
    ja: ['脚本', '戯曲'],
  }
  const [film, play] = words[lang] ?? ['screenplay', 'stage play']
  const what = format === 'screenplay' ? film : play
  return `${title} (${what})`
}

// ---------------------------------------------------------------- the link on each scene

/** A short print of a text: changed when the words change, not when only spaces do. */
export function sourcePrint(text: string): string {
  const s = text.replace(/\s+/g, ' ').trim()
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** What a script scene's front matter holds of its source. */
export function fromMeta(project: string, scene: string, text: string): Record<string, string> {
  return { from: `${project}/${scene}`, from_print: sourcePrint(text) }
}

/** A script scene's source: the book and the scene, and the print of its text then. */
export function readFrom(
  meta: Record<string, unknown>,
): { project: string; scene: string; print: string } | null {
  if (typeof meta.from !== 'string') return null
  const cut = meta.from.indexOf('/')
  if (cut <= 0) return null
  return {
    project: meta.from.slice(0, cut),
    scene: meta.from.slice(cut + 1),
    print: typeof meta.from_print === 'string' ? meta.from_print : '',
  }
}

/** Whether a source's text changed since its script scene was written. */
export const adaptSourceChanged = (meta: Record<string, unknown>, text: string): boolean => {
  const f = readFrom(meta)
  return !!f && !!f.print && f.print !== sourcePrint(text)
}

/** A book's scenes and the script scenes adapted from each, by the source's id. */
export function adaptedFrom(script: Vault, book: string): Map<string, BinderNode[]> {
  const out = new Map<string, BinderNode[]>()
  for (const n of script.scenes()) {
    const f = readFrom(n.meta)
    if (!f || f.project !== book) continue
    out.set(f.scene, [...(out.get(f.scene) ?? []), n])
  }
  return out
}

// ---------------------------------------------------------------- the brief

const CLOSE: Record<Closeness, string> = {
  faithful:
    'Faithful: keep every line of dialogue word for word, in the order the prose has it. Keep each scene of the prose as one script scene. Turn narration into action lines in the present tense, only what a camera or an audience can see and hear. Leave out thoughts unless the prose says them aloud.',
  balanced:
    'Balanced: keep the scenes and what happens in them. Keep the best lines of dialogue, trim the rest, and turn what the narration tells into something seen or said. Merge or drop a scene only when it adds nothing on screen.',
  free: 'Free: tell the same story as a film or a play would. Merge, reorder or invent scenes, show what the prose tells, give lines to characters who only thought them. Keep the characters, the turns and the ending.',
}

const FOUNTAIN_RULES = `Write Fountain, plain text:
- A scene heading on its own line after a blank line: INT. or EXT., the place, a dash, the time (INT. FERRY CABIN - NIGHT). In French the same: INT. CABINE - NUIT.
- Action in the present tense, in short paragraphs.
- A character's name in capitals on its own line, their speech on the lines right under it, with no blank line between. A parenthetical in brackets on its own line between them, only when needed.
- Two people speaking at once: ^ after the second name.
- A transition in capitals ending in TO: on its own line (CUT TO:), rarely.
- No Markdown headings, no bold, no notes about the adaptation inside the text.`

const STAGE_RULES = `Write Fountain for the stage, plain text:
- Acts and scenes as headings on their own line: ACT ONE, SCENE 2 (in French ACTE I, SCÈNE 2).
- Stage directions as their own paragraphs, short, in the present tense.
- A character's name in capitals on its own line, their speech on the lines right under it. A direction for the actor in brackets on its own line.
- No Markdown headings, no notes about the adaptation inside the text.`

/** What the model is told: how close, how a script is written, and what to give back. */
export function adaptBrief(o: {
  closeness: Closeness
  format: 'screenplay' | 'stage-play'
  scope: 'scene' | 'chapter' | 'book'
  lang: string
}): string {
  const steps =
    o.scope === 'scene'
      ? 'Adapt this one scene. Give back the script scene alone, from its heading.'
      : `First a step outline: the script's scenes in order, each a heading and one line of what happens, often fewer scenes than the prose, each naming the prose scenes it comes from. The writer edits it; then each script scene is written in order, from its heading.`
  return [
    `Adapt prose into a ${o.format === 'screenplay' ? 'screenplay' : 'stage play'}.`,
    CLOSE[o.closeness],
    o.format === 'screenplay' ? FOUNTAIN_RULES : STAGE_RULES,
    o.lang === 'fr'
      ? 'The book is in French: write the script in French (headings INT./EXT. and JOUR/NUIT).'
      : o.lang === 'de'
        ? 'The book is in German: write the script in German (headings INNEN/AUSSEN and TAG/NACHT).'
        : o.lang === 'es'
          ? 'The book is in Spanish: write the script in Spanish (headings INT./EXT. and DÍA/NOCHE).'
          : o.lang === 'hi'
            ? 'The book is in Hindi: write the script in Hindi (headings keep INT./EXT., with the place in Hindi and दिन/रात).'
            : o.lang === 'ja'
              ? 'The book is in Japanese: write the script in Japanese (headings keep INT./EXT., with the place in Japanese and 昼/夜).'
              : '',
    steps,
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** One step of a step outline: a heading, what happens, and the prose scenes it comes from. */
export interface OutlineStep {
  heading: string
  summary: string
  from: string[]
}

/** The format a book's adaptation takes. */
export const adaptationFormat = (f: BookFormat | undefined): 'screenplay' | 'stage-play' =>
  f === 'stage-play' ? 'stage-play' : 'screenplay'
