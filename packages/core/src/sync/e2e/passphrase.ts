import {
  COMMON_PASSWORD_WORDS,
  passwordStrength,
  type PasswordScore,
  type PasswordStrength,
} from '../../password'
import { E2E_PASSPHRASE_MIN } from './keys'

/**
 * How strong an encryption passphrase is (docs/sync/e2e.md, Keys).
 *
 * It is held to more than an account password. Shiro Cloud limits the tries at a password; it
 * cannot limit the tries at this: it keeps the account key wrapped by the passphrase, and
 * whoever holds that wrap (Shiro Cloud, a copy of its database or of a backup, a stolen session)
 * guesses on their own machines. Argon2id makes each try cost 64 MiB and a fraction of a second
 * (keys.ts), which slows such a guesser and does not stop one: a first name and a year is about
 * a million tries. The account meter (password.ts) counts characters, so it calls those strong.
 *
 * This counts what a guesser tries: words, then what people put around them. A run of letters
 * that reads like words counts as words from a list, however long; a year counts as a year; a
 * word said twice counts once. Letters and digits that follow no pattern count in full. The
 * bar is five unrelated words, or as much from a password manager.
 */

/** The least a passphrase must hold by this count: five words out of a list of 7,776. */
export const E2E_PASSPHRASE_BITS = 60

/** One word from a list of 7,776 (log2). */
const WORD = 12.9
/** A short word: there are about a thousand of three letters, a hundred of two, a few of one. */
const SHORT_WORD = [0, 3, 6.6, 10]
const LETTER = Math.log2(26)
const LETTER_EITHER_CASE = Math.log2(52)
const DIGIT = Math.log2(10)
/** A word anyone tries first, or a name from the writer's own address. */
const KNOWN = 4

const VOWEL = /[aeiouyàâäáãåæéèêëíìîïóòôöõœúùûüýÿ]/i
const CONSONANTS = /[^aeiouyàâäáãåæéèêëíìîïóòôöõœúùûüýÿ]{5,}/i
/** What goes between and after words more often than not. */
const USUAL_MARKS = new Set(".,-_!?'’@#&+*/:;")

/** A run of letters. `loose`: it touches a digit, as the letters of a made-up password do. */
function lettersBits(w: string, names: string[], loose: boolean): number {
  const lower = w.toLowerCase()
  if (COMMON_PASSWORD_WORDS.has(lower) || names.some((n) => lower.includes(n))) return KNOWN
  const oneCase =
    w === lower || w === w.toUpperCase() || w.slice(1) === lower.slice(1) /* Capitalized */
  const capital = w === lower ? 0 : 1
  // Reads like words: vowels, and no run of consonants no word has.
  const wordlike = oneCase && VOWEL.test(w) && !CONSONANTS.test(w)
  if (w.length <= 3)
    return (wordlike && !loose ? SHORT_WORD[w.length]! : w.length * LETTER) + capital
  if (!wordlike) return w.length * (oneCase ? LETTER : LETTER_EITHER_CASE)
  // Words written without a space between them: one for each eight letters.
  return Math.min(WORD * Math.ceil(w.length / 8), w.length * LETTER) + capital
}

/** A run of digits. */
function digitsBits(d: string): number {
  if (/^(19|20)\d\d$/.test(d)) return 7
  const steps = [...d].slice(1).map((c, i) => c.charCodeAt(0) - d.charCodeAt(i))
  // 7777, 1234, 9876.
  if (d.length >= 3 && steps.every((s) => s === steps[0]) && Math.abs(steps[0]!) <= 1) return 4
  // A date or a phone number is long and holds little.
  return Math.min(d.length * DIGIT, 20)
}

/** What a guesser has to go through for this passphrase, in bits: an estimate, kept low. */
export function passphraseBits(passphrase: string, email = ''): number {
  const names = (email.trim().toLowerCase().split('@')[0] ?? '')
    .split(/[^\p{L}]+/u)
    .filter((n) => n.length >= 3)
  const seen = new Set<string>()
  let bits = 0
  // Letters (a capital inside starts a new word: MyDogRex), digits, and every other character.
  const parts = /\p{Lu}*\p{Ll}+|\p{L}+|\p{N}+|[^\p{L}\p{N}]/gu
  const text = passphrase.normalize('NFC')
  for (const m of text.matchAll(parts)) {
    const t = m[0]
    const key = t.toLowerCase()
    // Said again: one more guess, not a new word.
    if (seen.has(key)) {
      bits += /\s/.test(t) ? 0 : 0.5
      continue
    }
    seen.add(key)
    if (/^\p{L}/u.test(t)) {
      const around = (text[m.index - 1] ?? '') + (text[m.index + t.length] ?? '')
      bits += lettersBits(t, names, /\p{N}/u.test(around))
    } else if (/^\p{N}/u.test(t)) bits += digitsBits(t)
    else if (!/\s/.test(t)) bits += USUAL_MARKS.has(t) ? 2 : 5
  }
  return bits
}

/**
 * The strength of an encryption passphrase, in the account meter's shape so the same bars show
 * it. `ok` from twelve characters and five unrelated words up (E2E_PASSPHRASE_BITS), for one the
 * account meter also calls good: that one knows the runs of a keyboard.
 */
export function passphraseStrength(passphrase: string, email = ''): PasswordStrength {
  const account = passwordStrength(passphrase, email)
  const bits = passphraseBits(passphrase, email)
  const mine: PasswordScore = bits < 28 ? 0 : bits < 44 ? 1 : bits < 60 ? 2 : bits < 78 ? 3 : 4
  const score = Math.min(mine, account.score) as PasswordScore
  const fail = (problem: PasswordStrength['problem'], s = score): PasswordStrength => ({
    score: s,
    ok: false,
    problem,
  })
  if (account.problem === 'long') return fail('long', 4)
  // One of the first anyone tries, however it is dressed.
  if (account.problem === 'common') return fail('common', 0)
  if (passphrase.length < E2E_PASSPHRASE_MIN) return fail('short', Math.min(score, 1) as 0 | 1)
  if (score < 3) return fail('guessable')
  return { score, ok: true, problem: null }
}
