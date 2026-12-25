// How strong a writer's password is, the same on the server (which refuses a weak one) and in
// the app (which shows the meter as it is typed). Not zxcvbn, which weighs close to a megabyte:
// the length, the kinds of characters, and what makes a password easy to guess (a common one,
// the email's name, repeats, runs like 1234 or qwerty) taken out before counting.

/** Shorter than this is never enough, whatever it holds. */
export const PASSWORD_MIN = 10
/** Longer than this is refused, so hashing stays cheap. */
export const PASSWORD_MAX = 256

/** 0 very weak, 1 weak, 2 fair, 3 good, 4 strong. A password is accepted from 2 up. */
export type PasswordScore = 0 | 1 | 2 | 3 | 4

/** Why a password is refused, when it is. */
export type PasswordProblem = 'short' | 'long' | 'common' | 'email' | 'guessable'

export interface PasswordStrength {
  score: PasswordScore
  /** Long enough, not common, not the email, and at least fair. */
  ok: boolean
  problem: PasswordProblem | null
}

/**
 * The passwords tried first by anyone guessing, in English and French, with the words they are
 * made of: a password that is one of these, give or take digits and symbols around it, is common.
 */
export const COMMON_PASSWORD_WORDS = new Set(
  (
    'password passw0rd motdepasse azerty azertyuiop qwerty qwertyuiop qwertz letmein welcome ' +
    'bienvenue admin administrator iloveyou jetaime monkey dragon master shadow sunshine ' +
    'princess football baseball soleil chocolat doudou loulou marseille nicoleta superman ' +
    'batman starwars trustno1 whatever freedom abcdef abcabc 123abc secret secret123 changeme ' +
    'shiro shirocloud meetshiro writer ecrivain novel roman livre book author auteur ' +
    'hello bonjour salut pokemon minecraft fortnite liverpool chelsea arsenal barcelona ' +
    'charlie michael jennifer jordan hunter killer pepper ginger summer winter autumn spring ' +
    'loveyou lovely love amour'
  ).split(' '),
)

/** Keyboard rows and the alphabet, for runs like "qwer", "asdf" or "cdef". */
const RUNS = [
  'abcdefghijklmnopqrstuvwxyz',
  '01234567890',
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
  'azertyuiop',
  'qsdfghjklm',
  'wxcvbn',
]

/** Each character that only follows a run of 3 or more (either way) adds almost nothing. */
function withoutRuns(s: string): string {
  const out: string[] = []
  let run = 0
  for (let i = 0; i < s.length; i++) {
    const a = s[i - 1]
    const b = s[i]!
    const step =
      a !== undefined &&
      (a === b ||
        RUNS.some((r) => {
          const x = r.indexOf(a)
          const y = r.indexOf(b)
          return x >= 0 && y >= 0 && Math.abs(x - y) === 1
        }))
    run = step ? run + 1 : 0
    // The first two of a run count; from the third on they are what anyone would try.
    if (run < 2) out.push(b)
  }
  return out.join('')
}

/** The size of the alphabet a guesser has to try for these characters. */
function pool(s: string): number {
  let n = 0
  if (/[a-z]/.test(s)) n += 26
  if (/[A-Z]/.test(s)) n += 26
  if (/[0-9]/.test(s)) n += 10
  if (/[ -/:-@[-`{-~]/.test(s)) n += 33
  // Accents and other scripts.
  if (/[^\p{ASCII}]/u.test(s)) n += 60
  return Math.max(n, 10)
}

/** The guessable core: lower case, digits and symbols around it dropped, leetspeak undone. */
function core(s: string): string {
  return s
    .toLowerCase()
    .replace(/^[^a-z]+|[^a-z]+$/g, '')
    .replace(/[@4]/g, 'a')
    .replace(/3/g, 'e')
    .replace(/[1!|]/g, 'i')
    .replace(/0/g, 'o')
    .replace(/[$5]/g, 's')
    .replace(/7/g, 't')
}

export function passwordStrength(password: string, email = ''): PasswordStrength {
  const pw = password
  const fail = (problem: PasswordProblem, score: PasswordScore = 0): PasswordStrength => ({
    score,
    ok: false,
    problem,
  })
  if (pw.length > PASSWORD_MAX) return fail('long', 4)
  const lower = pw.toLowerCase()
  const bare = core(pw)
  if (
    COMMON_PASSWORD_WORDS.has(lower) ||
    COMMON_PASSWORD_WORDS.has(bare) ||
    (bare.length >= 3 && /^(.+)\1+$/.test(bare))
  )
    return fail('common')
  // The name before the @, which a guesser who knows the address tries first.
  const name = email.trim().toLowerCase().split('@')[0] ?? ''
  const mentions = name.length >= 3 && (lower.includes(name) || bare.includes(name))
  let rest = withoutRuns(pw)
  if (mentions) rest = rest.toLowerCase().split(name).join('')
  for (const w of COMMON_PASSWORD_WORDS)
    if (w.length >= 4) rest = rest.toLowerCase().split(w).join('')
  // Bits a guesser has to go through: what is left, each character from the alphabet it uses.
  const bits = rest.length * Math.log2(pool(pw))
  const score: PasswordScore = bits < 28 ? 0 : bits < 36 ? 1 : bits < 50 ? 2 : bits < 64 ? 3 : 4
  if (pw.length < PASSWORD_MIN) return fail('short', Math.min(score, 1) as PasswordScore)
  if (mentions && score < 2) return fail('email', score)
  if (score < 2) return fail('guessable', score)
  return { score, ok: true, problem: null }
}
