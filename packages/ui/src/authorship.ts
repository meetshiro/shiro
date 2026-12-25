import { readProvenance, type AiUseReport, type ProvenanceLine } from '@shiro/ai'
import {
  activeMs,
  addTally,
  carryRuns,
  emptyTally,
  fillFromLog,
  makeSigningKey,
  readAuthorLog,
  readAuthorship,
  REPORT_FORMAT,
  signReport,
  tallyWords,
  textSha256,
  verifyChain,
  writingSessions,
  type AuthorKind,
  type AuthorTally,
  type LoggedPassage,
  type LogLine,
  type ProcessReport,
  carryPeople,
  peopleWords,
  type ReportScene,
  type SignedReport,
  type Vault,
} from '@shiro/core'
import { markdownPlainText } from '@shiro/editor'

// The authorship record in the interface: the colour of each origin, the book's totals read from
// the record against the text as it is, and the signed process report.

/** Each origin's colour, from the design tokens. */
export const KIND_COLOR: Record<AuthorKind, string> = {
  typed: 'var(--label-moss)',
  pasted: 'var(--label-ochre)',
  edited: 'var(--label-plum)',
  assisted: 'var(--label-indigo)',
  generated: 'var(--ai)',
  unrecorded: 'var(--line-strong)',
}

/** Clipboard sources Shiro can name; others are shown as the app's own name. */
export const KNOWN_SOURCES = ['plain', 'gdocs', 'word', 'libreoffice', 'cocoa', 'editor', 'web']

export const percentOf = (n: number, of: number) => (of ? Math.round((100 * n) / of) : 0)

/** Shares that add up to 100, for bars and legends. */
export function shares(t: AuthorTally): Record<AuthorKind, number> {
  const total = Object.values(t).reduce((a, b) => a + b, 0)
  const out = {} as Record<AuthorKind, number>
  for (const k of Object.keys(t) as AuthorKind[]) out[k] = total ? (100 * t[k]) / total : 0
  return out
}

export interface SceneAuthorship extends ReportScene {
  lines: LogLine[]
}

export interface BookAuthorship {
  words: number
  tally: AuthorTally
  scenes: SceneAuthorship[]
  sessions: number
  activeMinutes: number
  first: string | null
  last: string | null
  changes: number
  /** Every scene's log checks out against its hashes. */
  intact: boolean
  /** Cloud books: words by each member, by id (empty for a local book). */
  people: Record<string, number>
}

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Log passages as plain text, by their Markdown: the log only grows, so each is read once. */
const plainCache = new Map<string, string>()

/**
 * The AI log's passages by scene, newest first, as plain text: Shiro's and outside agents' words
 * that reached a scene without the editor (see `fillFromLog`).
 */
export function loggedPassages(lines: readonly ProvenanceLine[]): Map<string, LoggedPassage[]> {
  const out = new Map<string, LoggedPassage[]>()
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!
    let text = plainCache.get(l.text)
    if (text === undefined) {
      try {
        text = markdownPlainText(l.text)
      } catch {
        text = ''
      }
      if (plainCache.size > 5000) plainCache.clear()
      plainCache.set(l.text, text)
    }
    if (!text.trim()) continue
    const list = out.get(l.scene) ?? []
    list.push({ at: l.at, o: l.origin, text, src: l.model, ...(l.change ? { agent: true } : {}) })
    out.set(l.scene, list)
  }
  return out
}

/** The vault's AI log, by scene; empty if it cannot be read. */
export async function vaultPassages(vault: Vault): Promise<Map<string, LoggedPassage[]>> {
  return loggedPassages(await readProvenance(vault).catch(() => []))
}

/** How each scene's text arrived, from its record carried to the text as it is now. */
export async function bookAuthorship(vault: Vault): Promise<BookAuthorship> {
  const scenes: SceneAuthorship[] = []
  let tally = emptyTally()
  const people: Record<string, number> = {}
  const logged = await vaultPassages(vault)
  for (const s of vault.scenes()) {
    const text = markdownPlainText((await vault.readScene(s.id)).body)
    const rec = await readAuthorship(vault.fs, s.id)
    const lines = rec ? await readAuthorLog(vault.fs, s.id) : []
    // Shiro's and agents' words that came in without the editor are told from the log.
    const filled = fillFromLog(
      text,
      rec ? carryRuns(rec.text, text, rec.runs) : [],
      rec?.events ?? {},
      logged.get(s.id) ?? [],
    )
    const t = tallyWords(text, filled.runs, filled.events)
    tally = addTally(tally, t)
    if (rec?.people)
      for (const [by, n] of Object.entries(
        peopleWords(text, carryPeople(rec.text, text, rec.people)),
      ))
        people[by] = (people[by] ?? 0) + n
    scenes.push({
      id: s.id,
      title: s.title,
      words: Object.values(t).reduce((a, b) => a + b, 0),
      tally: t,
      status: !rec ? 'none' : flat(rec.text) === flat(text) ? 'current' : 'changed',
      textSha256: await textSha256(text),
      log: {
        lines: lines.length,
        head: rec?.head ?? null,
        intact: (await verifyChain(lines)).ok && (lines.at(-1)?.h ?? null) === (rec?.head ?? null),
        ...(rec ? { started: rec.started, updated: rec.updated } : {}),
      },
      lines,
    })
  }
  const all = scenes.flatMap((s) => s.lines).sort((a, b) => a.t - b.t)
  const times = all.map((l) => l.t)
  return {
    words: scenes.reduce((n, s) => n + s.words, 0),
    tally,
    scenes,
    sessions: writingSessions(all).length,
    activeMinutes: Math.round(activeMs(times) / 60000),
    first: times.length ? new Date(times[0]!).toISOString() : null,
    last: times.length ? new Date(times.at(-1)!).toISOString() : null,
    changes: all.length,
    intact: scenes.every((s) => s.log.intact),
    people,
  }
}

export function processReport(
  book: { title: string; author: string; language: string },
  a: BookAuthorship,
  ai: AiUseReport | null,
  now = new Date(),
  /** Cloud books: a member's name, as the project knows them. */
  nameOf: (id: string) => string | null = () => null,
): ProcessReport {
  const people = Object.entries(a.people)
    .filter(([, words]) => words > 0)
    .map(([id, words]) => ({ id, name: nameOf(id) ?? '', words }))
    .sort((x, y) => y.words - x.words || x.id.localeCompare(y.id))
  return {
    format: REPORT_FORMAT,
    made: now.toISOString(),
    app: 'Shiro',
    book,
    words: a.words,
    tally: a.tally,
    process: {
      sessions: a.sessions,
      activeMinutes: a.activeMinutes,
      first: a.first,
      last: a.last,
      changes: a.changes,
    },
    ai: { aiUse: ai?.aiUse ?? 'none', models: ai?.models.map((m) => m.name) ?? [] },
    scenes: a.scenes.map(({ lines: _lines, ...s }) => {
      void _lines
      return s
    }),
    ...(people.length ? { people } : {}),
  }
}

// ---------------------------------------------------------------- the device's key

const KEY = 'shiro.authorship.key'
let keys: Promise<CryptoKeyPair> | null = null

/**
 * This device's signing key, made once and kept in the app's storage. Without storage the key
 * lasts for the session, and reports signed with it show a different fingerprint next time.
 */
export function deviceKeys(): Promise<CryptoKeyPair> {
  keys ??= (async () => {
    const algo = { name: 'ECDSA', namedCurve: 'P-256' } as const
    try {
      const saved = globalThis.localStorage?.getItem(KEY)
      if (saved) {
        const { privateKey, publicKey } = JSON.parse(saved) as Record<string, JsonWebKey>
        return {
          privateKey: await crypto.subtle.importKey('jwk', privateKey!, algo, true, ['sign']),
          publicKey: await crypto.subtle.importKey('jwk', publicKey!, algo, true, ['verify']),
        }
      }
    } catch {
      // A damaged key is replaced below.
    }
    const pair = await makeSigningKey()
    try {
      globalThis.localStorage?.setItem(
        KEY,
        JSON.stringify({
          privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey),
          publicKey: await crypto.subtle.exportKey('jwk', pair.publicKey),
        }),
      )
    } catch {
      // Storage can be unavailable; the key then lasts for the session.
    }
    return pair
  })()
  return keys
}

export async function signedReport(report: ProcessReport): Promise<SignedReport> {
  return signReport(report, await deviceKeys())
}
