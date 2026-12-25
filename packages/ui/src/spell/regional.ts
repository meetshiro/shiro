import type { Spelling } from '@shiro/core'

/**
 * A word a region's spelling accepts beyond its language's dictionary, with a word the dictionary
 * knows that it inflects like (`gosser` like `chanter`: gosse, gossait, gossé). No model: the
 * word alone (an interjection, an adverb).
 */
export type RegionalWord = readonly [word: string, like?: string]

/**
 * Quebec French words the French dictionary (Grammalecte) leaves out, so a fr-CA project accepts
 * them and a project from France still underlines them. Mostly the spoken language of dialogue,
 * as Usito and the OQLF record it. The many Quebec words Grammalecte already has (courriel,
 * magasiner, dépanneur, tuque, achaler, pogner, niaiseux) are not repeated here.
 */
const QUEBEC: RegionalWord[] = [
  // Feminine nouns, plural in -s.
  ...[
    'baboune',
    'bébitte',
    'bibitte',
    'bobette',
    'broue',
    'bécosse',
    'cenne',
    'gougoune',
    'guédille',
    'matante',
    'minoune',
    'piasse',
    'pinotte',
    'sloche',
    'toune',
  ].map((w) => [w, 'lune'] as const),
  ['bébelle', 'poubelle'],
  ['trâlée', 'année'],
  // Masculine nouns, plural in -s.
  ...['cossin', 'flo', 'gnochon', 'mononcle', 'niaisage', 'placotage', 'plasteur'].map(
    (w) => [w, 'jardin'] as const,
  ),
  ['cégépien', 'gardien'],
  // Adjectives and nouns in -eux, -euse.
  ...['chialeux', 'placoteux', 'senteux', 'téteux'].map((w) => [w, 'heureux'] as const),
  ...['kétaine', 'platte', 'smatte'].map((w) => [w, 'calme'] as const),
  ['mautadit', 'petit'],
  // Verbs, conjugated like chanter or nager.
  ...[
    'bardasser',
    'bâdrer',
    'câlisser',
    'frencher',
    'garrocher',
    'gosser',
    'ostiner',
    'tataouiner',
  ].map((w) => [w, 'chanter'] as const),
  ['varger', 'nager'],
  // Adverbs, pronouns and interjections of dialogue.
  ...[
    'astheure',
    'asteure',
    'ayoye',
    'bonyeu',
    'câlice',
    'câlisse',
    'cibole',
    'coudonc',
    'envoye',
    'esti',
    'estie',
    'faque',
    'icitte',
    'mautadine',
    'moé',
    'mosusse',
    'osti',
    'ostie',
    'ouache',
    'pantoute',
    'sacrament',
    'simonaque',
    'tabarnac',
    'tabarnak',
    'tabarnaque',
    'tabarnouche',
    'tabarouette',
    'toé',
    'torieu',
    'torrieu',
    'tsé',
    'viarge',
  ].map((w) => [w] as const),
]

const REGIONAL: Partial<Record<Spelling, readonly RegionalWord[]>> = { 'fr-CA': QUEBEC }

/** The words a spelling accepts beyond its dictionary: none for most. */
export function regionalWords(s: Spelling): readonly RegionalWord[] {
  return REGIONAL[s] ?? []
}
