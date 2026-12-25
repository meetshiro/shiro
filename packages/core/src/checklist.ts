// The welcome checklist's rules (docs/onboarding/checklist.md), shared by the app, which shows the
// list and ticks it, and Cloud, which gives the Practice Deck once it is done (docs/decks.md).
// Pure: no store, no network.

/** A line of the welcome checklist. */
export type LineId =
  | 'sample'
  | 'start'
  | 'imported'
  | 'board'
  | 'words'
  | 'command'
  | 'version'
  | 'goal'
  | 'nook'
  | 'ask'
  | 'inbox'

/** Days after the account is made that the checklist shows. */
export const CHECKLIST_DAYS = 14

/**
 * The lines for a writer, in order: seven either way. A first book: a sample to look around, then
 * their own book. A book behind them: their manuscript brought in and seen on the Board. AI on: an
 * AI command in a scene (/continue) and a question to Shiro. AI off, so no line needs AI: a version
 * of a scene kept, and an idea caught in the Inbox, in the same two places. AI in the chat only
 * (`chat`): no AI command in a scene, so a version kept, and the question to Shiro.
 */
export function checklistLines(o: { first: boolean; ai: boolean; chat?: boolean }): LineId[] {
  return [
    ...(o.first ? (['sample', 'start'] as const) : (['imported', 'board'] as const)),
    'words',
    o.ai && !o.chat ? 'command' : 'version',
    'goal',
    'nook',
    o.ai ? 'ask' : 'inbox',
  ]
}

/**
 * AI switched off after an AI line was done: the line in its place counts it, so turning AI off
 * never takes a done step away. Never the other way: with AI on, a version kept is not an AI
 * command, nor an Inbox note a question to Shiro.
 */
const STANDS_IN: Partial<Record<LineId, LineId>> = { version: 'command', inbox: 'ask' }

/** Whether a line is done, from the lines checked so far. */
export function lineDone(id: LineId, checked: readonly string[]): boolean {
  // Starting a book of their own ticks the import line too: the move is not the only way in.
  if (id === 'imported') return checked.includes('imported') || checked.includes('start')
  const was = STANDS_IN[id]
  return checked.includes(id) || (!!was && checked.includes(was))
}

/**
 * Whether the checklist is done, read from what the account keeps of the first run (`level`,
 * `ai`, and the lines done as `checked`, "start,goal"). An account that never answered the first
 * run has no checklist, so it is never done.
 */
export function checklistComplete(
  raw: Record<string, string | number | boolean> | null | undefined,
): boolean {
  if (!raw || typeof raw.at !== 'string') return false
  const checked = typeof raw.checked === 'string' ? raw.checked.split(',') : []
  const lines = checklistLines({
    first: raw.level === 'first',
    ai: raw.ai !== false,
    chat: raw.aiChat === true,
  })
  return lines.every((l) => lineDone(l, checked))
}
