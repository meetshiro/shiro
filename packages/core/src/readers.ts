/**
 * Readers who stay (docs/reader-delivery, step 4): a pen name's reader list, kept on Shiro Cloud
 * with each reader's consent, its export, the writer's mailing list tool, and readers' questions.
 * Shiro never sends a newsletter: it hands confirmed readers to the writer's own tool.
 */

/** Where a reader came from. */
export type ReaderSource = 'page' | 'copy' | 'beta' | 'review'
export const READER_SOURCES: readonly ReaderSource[] = ['page', 'copy', 'beta', 'review']

/** Groups every writer has; they can add their own. */
export const READER_GROUPS = ['beta', 'review'] as const

export interface PenReader {
  id: string
  penName: string
  email: string
  name: string
  source: ReaderSource
  /** Said yes to news, and confirmed it. */
  news: boolean
  /** The exact words the reader agreed to, in their language, and when. */
  consentText: string | null
  consentAt: string | null
  confirmedAt: string | null
  groups: string[]
  createdAt: string
}

export interface ReaderQuestion {
  id: string
  penName: string
  email: string
  text: string
  /** The copy or page it was asked from. */
  from: string
  at: string
  /** A reply an agent drafted (the readers tool's answer), for the writer to send or rewrite. */
  draft?: string
  draftAt?: string
}
export const READER_QUESTION_MAX = 2000

/** The writer's mailing list tool, per pen name. */
export type MailingProvider = 'mailerlite' | 'kit' | 'brevo' | 'mailchimp'
export const MAILING_PROVIDERS: readonly MailingProvider[] = [
  'mailerlite',
  'kit',
  'brevo',
  'mailchimp',
]
/** What each tool calls the place a reader is added to. */
export const MAILING_TARGET: Record<MailingProvider, 'group' | 'tag' | 'list' | 'audience'> = {
  mailerlite: 'group',
  kit: 'tag',
  brevo: 'list',
  mailchimp: 'audience',
}

export interface MailingConnection {
  penName: string
  provider: MailingProvider
  /** The group, tag, list or audience id. */
  target: string
  /** The key's last four characters; the key itself never comes back. */
  keyHint: string
  connectedAt: string
}
export interface MailingConnectionNew {
  provider: MailingProvider
  target: string
  key: string
}

/** The words of the sign-up box: never ticked, kept with the reader as they read them. */
export function signupText(name: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): string {
  if (lang === 'fr')
    return `Envoyez-moi des nouvelles de ${name}. Je peux me désabonner à tout moment.`
  if (lang === 'de')
    return `Ich möchte Neuigkeiten von ${name} erhalten. Ich kann mich jederzeit abmelden.`
  if (lang === 'es')
    return `Quiero recibir novedades de ${name}. Puedo darme de baja en cualquier momento.`
  return `Send me news from ${name}. I can unsubscribe at any time.`
}

const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
/** Strings that a spreadsheet would run as a formula are kept as text. */
const safe = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v)

/** The reader list as CSV, for the writer's own records or another tool. */
export function readersCsv(list: PenReader[]): string {
  const head = [
    'email',
    'name',
    'source',
    'news',
    'consent',
    'consent_at',
    'confirmed_at',
    'groups',
  ]
  const rows = list.map((r) =>
    [
      r.email,
      r.name,
      r.source,
      r.news ? 'yes' : 'no',
      r.consentText ?? '',
      r.consentAt ?? '',
      r.confirmedAt ?? '',
      r.groups.join(' '),
    ].map((v) => cell(safe(v))),
  )
  return [head, ...rows].map((r) => r.join(',')).join('\r\n') + '\r\n'
}
