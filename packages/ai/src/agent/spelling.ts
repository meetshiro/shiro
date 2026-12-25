import { spellingOf, type ProjectFile, type Spelling } from '@shiro/core'

/**
 * The language and spelling Shiro writes a book in, as the model reads it. English variants name
 * their spelling with words that differ, so new text follows it as the spellchecker does. French
 * regions share a spelling: France's and Quebec's name the words and the spacing that differ.
 */
export const WRITTEN_IN: Record<Spelling, string> = {
  'en-US': 'American English, with American spelling (color, realize, center, traveled)',
  'en-GB': 'British English, with British spelling (colour, realise, centre, travelled)',
  'en-CA': 'Canadian English, with Canadian spelling (colour, realize, centre, travelled)',
  'en-AU': 'Australian English, with Australian spelling (colour, realise, centre, travelled)',
  'fr-FR':
    'French, as written in France (petit-déjeuner for breakfast, déjeuner for lunch and dîner for dinner, week-end), with a narrow no-break space before ; ! and ?',
  'fr-CA':
    'Canadian French, as written in Quebec (déjeuner for breakfast, dîner for lunch and souper for dinner, fin de semaine, courriel, magasiner), with no space before ; ! and ?',
  'fr-BE': 'Belgian French',
  'fr-CH': 'Swiss French',
  'de-DE':
    'German, as written in Germany, with the reformed spelling (dass, Fluss), German quotation marks „…“ and ‚…‘, and no space before ; : ! and ?',
  'de-AT':
    'Austrian German (Jänner, Paradeiser, heuer, Matura), with the reformed spelling and German quotation marks „…“',
  'de-CH':
    'Swiss Standard German: ss in place of ß everywhere (Strasse, gross), Swiss words where they differ (Velo, parkieren), and the guillemets «…» Swiss text uses',
  'es-ES':
    'Spanish, as written in Spain (ordenador, coche, móvil, vosotros where the characters would use it), with « » or “ ” quotation marks and opening ¿ and ¡',
  'es-MX':
    'Mexican Spanish (computadora, carro, celular, ustedes, never vosotros), with “ ” quotation marks and opening ¿ and ¡',
  'es-AR':
    'Rioplatense Spanish as written in Argentina (voseo in dialogue: vos tenés, vos sabés; computadora, auto, celular), with “ ” quotation marks and opening ¿ and ¡',
  'hi-IN':
    'Hindi in Devanagari script, as written in India (standard Hindi spelling with the nukta where the word takes it, English loanwords in Devanagari where Hindi speakers use them), with the danda । ending sentences and “ ” quotation marks',
  'ja-JP':
    'Japanese, as written in Japan (kanji with hiragana and katakana, desu/masu or plain style kept consistent through the text), with 「」 for dialogue and 『』 for quotes inside it, full-width punctuation 。、！？ and no spaces between words',
}

/** What the book is written in: its language and its spelling. */
export function writtenIn(p: Pick<ProjectFile, 'language' | 'spelling'>): string {
  return WRITTEN_IN[spellingOf(p)]
}
