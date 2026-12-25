import type { ActionKind } from './actions/format'
import type { ModelPick } from './catalogue'
import { CLOUD_DEFAULTS, type CloudTask } from './cloud'
import type { Category } from './routing'

/**
 * Everything Shiro asks a model for is an action (decided on 2026-11-12): the action
 * files the writer sees in menus, and Shiro's own built-in actions, the chat, Translate, titles and
 * the rest, which have no prompt file. An action runs on its own model when the writer set it
 * apart, else on its category's chain. There is no layer in between.
 */
export interface ModelUse {
  /** The action's key: `shiro/<id>` for a built-in, the action file's key otherwise. */
  key: string
  category: Category
  /** What kind of work it is: how it is shown, and what the AI history calls it. */
  kind: ActionKind
  /** The kind of model it wants from each payer when Shiro builds its chain. */
  size: ModelPick
  /** A long or demanding write: a small model on this computer gives way to the next one. */
  strong?: boolean
  /** It reads pictures: only models that see images run it. */
  sees?: boolean
  /** The writer did not ask for it this time: it never opens the keychain. */
  quiet?: boolean
  /** Shiro's own first pick when it builds the chain. */
  cloud?: string
  /**
   * The Cloud default it starts on when that is not its meter's: the opening and picture names
   * have their own. Read when the chain is built (`cloudPick`), so it follows the lineup Shiro
   * Cloud publishes.
   */
  own?: 'open' | 'picture' | 'max'
}

const use = (
  id: string,
  category: Category,
  kind: ActionKind,
  size: ModelPick,
  more: Partial<ModelUse> = {},
): ModelUse => ({ key: `shiro/${id}`, category, kind, size, ...more })
const quietly = { quiet: true }

/**
 * Shiro's built-in actions, by id: every AI call that is not an action file. Settings lists them
 * in their category with the other actions; each can be set apart on a model of its own.
 */
export const BUILT_IN = {
  // When you write
  'chat-edits': use('chat-edits', 'write', 'write', 'everyday'),
  translate: use('translate', 'write', 'write', 'everyday'),
  blurbs: use('blurbs', 'write', 'write', 'everyday'),
  submission: use('submission', 'write', 'write', 'everyday'),
  agents: use('agents', 'write', 'write', 'everyday', quietly),
  // When you ask
  chat: use('chat', 'ask', 'chat', 'everyday'),
  'describe-action': use('describe-action', 'ask', 'chat', 'everyday'),
  'world-scan': use('world-scan', 'ask', 'analyze', 'everyday'),
  continuity: use('continuity', 'ask', 'analyze', 'everyday'),
  'entry-start': use('entry-start', 'ask', 'analyze', 'everyday'),
  'suggested-scenes': use('suggested-scenes', 'ask', 'analyze', 'everyday'),
  // The first draft engine: a brief before each scene, the story ledger after it.
  'draft-notes': use('draft-notes', 'ask', 'analyze', 'everyday'),
  'board-ideas': use('board-ideas', 'ask', 'analyze', 'everyday'),
  outline: use('outline', 'ask', 'analyze', 'everyday'),
  // Start with AI's steps: reading the writer's material, characters, the synopsis.
  start: use('start', 'ask', 'analyze', 'everyday'),
  names: use('names', 'ask', 'chat', 'everyday'),
  'cover-ideas': use('cover-ideas', 'ask', 'chat', 'everyday'),
  relationships: use('relationships', 'ask', 'analyze', 'everyday'),
  letter: use('letter', 'ask', 'analyze', 'everyday'),
  // The manuscript report: each chapter read on the everyday model, the letter on the strongest.
  manuscript: use('manuscript', 'ask', 'analyze', 'everyday'),
  'pass-checks': use('pass-checks', 'ask', 'analyze', 'everyday'),
  'manuscript-letter': use('manuscript-letter', 'ask', 'analyze', 'everyday', {
    strong: true,
    own: 'max',
  }),
  'learn-voice': use('learn-voice', 'ask', 'analyze', 'everyday'),
  threads: use('threads', 'ask', 'chat', 'everyday'),
  // Behind the scenes
  reading: use('reading', 'behind', 'analyze', 'fast', quietly),
  trackers: use('trackers', 'behind', 'analyze', 'fast', quietly),
  suggestions: use('suggestions', 'behind', 'chat', 'fast', quietly),
  opening: use('opening', 'behind', 'chat', 'fast', { ...quietly, own: 'open' }),
  titles: use('titles', 'behind', 'chat', 'fast', quietly),
  'picture-names': use('picture-names', 'behind', 'analyze', 'fast', {
    ...quietly,
    sees: true,
    own: 'picture',
  }),
  helpers: use('helpers', 'behind', 'analyze', 'fast', quietly),
} satisfies Record<string, ModelUse>

export type BuiltInId = keyof typeof BUILT_IN
export const BUILT_IN_IDS = Object.keys(BUILT_IN) as BuiltInId[]

/** Built-ins the writer can switch off: the row has a switch. */
export const SWITCHABLE: ReadonlySet<BuiltInId> = new Set(['suggestions', 'opening'])

/** The category of a kind of work, for an action file or a plugin's call. */
export function categoryOfKind(kind: ActionKind, prefer?: 'fast' | 'strong'): Category {
  if (prefer === 'fast') return 'behind'
  return kind === 'write' || kind === 'rewrite' ? 'write' : 'ask'
}

/**
 * An action file's use (docs/ai section 7): its category from its kind, `prefer: fast` behind the
 * scenes where it runs, `prefer: strong` (and a whole scene) never on a small local model.
 */
export function useOfAction(
  a: { key: string; kind: ActionKind; model?: { prefer?: 'fast' | 'strong' } },
  opts: { strong?: boolean } = {},
): ModelUse {
  const prefer = a.model?.prefer
  const fast = prefer === 'fast'
  const strong = !fast && (prefer === 'strong' || !!opts.strong)
  return {
    key: a.key,
    category: categoryOfKind(a.kind, prefer),
    kind: a.kind,
    size: fast ? 'fast' : 'everyday',
    ...(fast ? { quiet: true } : {}),
    ...(strong ? { strong: true } : {}),
  }
}

/** What Shiro Cloud meters a call as: a word of its protocol, not a setting. */
export function meterOf(u: ModelUse): CloudTask {
  if (u.quiet || u.size === 'fast') return 'background'
  if (u.kind === 'write' && u.strong) return 'long'
  return u.kind
}

/** The model Shiro would pick for a use on its own, the first step of the chain it builds. */
export function cloudPick(u: ModelUse): string {
  return u.cloud ?? CLOUD_DEFAULTS[u.own ?? (meterOf(u) as Exclude<CloudTask, 'embeddings'>)]
}
