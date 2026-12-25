import type { CardFace } from '../../stores/board'

/**
 * What each card face shows (docs/board, "Card faces"). All details is the card as the project
 * sets it in the Display menu; the others keep to what one kind of work needs, so a card never
 * carries everything at once. What the writer took off cards (Synopsis, Place, Keywords, Reading
 * level) stays off in every face.
 */
export type CardPart =
  | 'synopsis'
  | 'place'
  | 'storyTime'
  | 'step'
  | 'keywords'
  | 'fields'
  | 'beats'
  | 'tension'
  | 'shift'
  | 'pips'
  | 'aim'
  | 'cast'
  | 'draft'
  | 'sees'
  | 'tasks'
  | 'alts'
  | 'grade'
  | 'comments'
  | 'status'
  | 'words'
  | 'edited'
  | 'split'

const ALL: CardPart[] = [
  'synopsis',
  'place',
  'keywords',
  'fields',
  'beats',
  'tension',
  'shift',
  'pips',
  'aim',
  'cast',
  'draft',
  'sees',
  'tasks',
  'alts',
  'grade',
  'comments',
  'status',
  'words',
  'split',
]

export const FACE_PARTS: Record<CardFace, ReadonlySet<CardPart>> = {
  all: new Set(ALL),
  draft: new Set(['synopsis', 'aim', 'cast', 'draft', 'status', 'words', 'split']),
  plot: new Set(['synopsis', 'tension', 'shift', 'beats', 'keywords', 'cast']),
  revise: new Set([
    'pips',
    'comments',
    'tasks',
    'alts',
    'grade',
    'edited',
    'status',
    'words',
    'split',
  ]),
  continuity: new Set(['storyTime', 'step', 'place', 'cast']),
}

/**
 * Whether the tension and value shift show on a face: in All details only when their field is on
 * cards, in Plot always.
 */
export const storyOnFace = (face: CardFace, onCards: boolean) =>
  face === 'plot' || (face === 'all' && onCards)
