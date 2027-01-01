import type { AccountAiSetups } from '../aisetups'
import type { PenName, PenNameLink, PenNamePhoto } from '../pennames'
import type { Shelf } from '../shelf'
import type { AuthorPage, AuthorPageNew } from '../authorpage'
import type { ExportStyle } from '../compile/styles'
import type { ProjectType } from '../project'
import type { ReviewChapter, ReviewComment } from '../review'
import type { CopyFileKind } from '../copies'
import type { MailingConnection, MailingConnectionNew, PenReader, ReaderQuestion } from '../readers'
import type { CompileFinished, Webhook, WebhookNew } from './webhooks'
import type { ChapterRoles, MemberRole, ProjectRole } from './roles'
import type { BlobRef } from './doc'
import type { FileResolution } from './restore-images'
import type { CollectionFiles } from '../focus'
import type { BookUnfinished, EmbedRoute, LibraryKind, LibraryResult, Skipped } from '../library'
import {
  PLAN_PRICES,
  type CreditPack,
  type Currency,
  type GiftMonths,
  type GiftPlan,
  type ItemTier,
} from './pricing'
import { clientHeaders } from './client'
import type { WelcomeDeck } from './welcome'
import type {
  AppStoreClaim,
  AppStoreClaimed,
  AppStoreOffer,
  AppStoreSubscription,
  BillingSource,
} from './app-store'
import {
  packCheckpoint,
  type E2ECheckpoint,
  type E2ECheckpointNew,
  type E2EKeyWraps,
  type E2ERefsAnswer,
} from './e2e/protocol'

export * from './pricing'
export * from './app-store'

/**
 * Shiro Cloud's account and project API (spec section 12), shared by every client and the
 * closed server so they cannot drift apart. Sign-in works the same everywhere, including the
 * desktop app without deep links: the client asks for a sign-in, the writer finishes it in any
 * browser (magic link, Google or Apple), and the client collects its session by polling.
 */
export const API_VERSION = 'v1'
export const DEFAULT_API = 'https://api.meetshiro.com'
export const DEFAULT_SYNC = 'wss://sync.meetshiro.com'

/**
 * The free account, then the Shiro Cloud plans in order: Core, Plus (id `cloud`), Pro and Max
 * (PLAN_NAMES). `cloud-pro` was `cloud-plus` before the plans were renamed.
 */
export type Plan = 'free' | 'cloud-core' | 'cloud' | 'cloud-pro' | 'cloud-max'

/**
 * Where a new cloud book came from, sent when it is made so Shiro admin can tell a book the
 * writer started or brought from the sample books every web account gets on its first run.
 */
export const PROJECT_ORIGINS = ['sample', 'import', 'template', 'blank'] as const
export type ProjectOrigin = (typeof PROJECT_ORIGINS)[number]

/**
 * The wording of Help improve Shiro the app shows, sent when the writer turns it on. 1: prompts
 * and results of AI requests. 2 (2026-11-23): also the writer's cloud books (manuscript, World,
 * notes) and their chats, never an encrypted book's.
 */
export const IMPROVE_TERMS = 2

export interface Account {
  id: string
  email: string
  name: string
  /** Marketing email, confirmed by double opt-in; product email is separate. */
  newsletter: 'off' | 'pending' | 'on'
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  plan: Plan
  storage: { used: number; limit: number }
  /**
   * The writer's picture, shown in place of their initials (Settings › Profile). Its bytes are
   * read with `penNamePhoto(hash)`. Left out when there is none, and by older servers.
   */
  photo?: PenNamePhoto
  /** The writer's Send to Kindle address (name@kindle.com), for one-click Send to Kindle. */
  kindle?: string | null
  /**
   * The account may use the free monthly allowance of hosted AI (`FREE_ALLOWANCE`): its plan has
   * no hosted AI of its own and Shiro Cloud has not ruled it out. Older servers leave it out.
   */
  freeAi?: boolean
  /**
   * Why an account whose plan has no hosted AI of its own has no free allowance: its address waits
   * to be confirmed, a limit held it back for now (asked again after a day), or Shiro Cloud gives
   * none to it. Left out when it may have one, and by older servers.
   */
  freeAiWhy?: 'unconfirmed' | 'held' | 'off'
  /** Admins review gallery submissions and open Shiro admin. */
  admin?: boolean
  /** Two-step sign-in is on: new sign-ins ask for a code from the writer's authenticator app. */
  twoStep?: boolean
  /** Support was asked to turn two-step sign-in off: it goes off at this time unless kept. */
  twoStepResetAt?: string
  /** How many passkeys the account holds. Left out when it has none, and by older servers. */
  passkeys?: number
  /** The account has a password to sign in with, beside the email's link and code. */
  password?: boolean
  /**
   * The account was created with a password and its address is not confirmed yet: the code Shiro
   * emailed has not been typed in an app signed in to it (`confirmEmail`). The writer's own
   * books work meanwhile, and so does buying (plans, credits, Extras, courses, gifts); the rest
   * waits (sharing and inviting, publishing, hosted AI, agents, plugins, two-step sign-in).
   * Absent once confirmed, and for every other account.
   */
  unconfirmed?: boolean
  /**
   * With `unconfirmed`: someone else proved the address this account was created with (they
   * signed in by email, or with Google or Apple) and has an account of their own on it. This
   * one keeps everything it holds and needs an address: its own (`changeEmail`), or that same
   * one, confirmed with the code sent there, which brings the two accounts together when the
   * other is empty. `email` still says the address it was created with.
   */
  addressTaken?: boolean
  /**
   * With `unconfirmed`: the account has gone two weeks without confirming its address. The app
   * asks for it first thing, each time it opens, and still lets the writer get to their books
   * to export them. (An account that holds nothing and is no longer used is erased instead.)
   */
  mustConfirm?: boolean
  /**
   * Help improve Shiro: the writer lets Shiro's team read the prompts and results of their AI
   * requests, kept 90 days. Off unless they turn it on; turning it off deletes what was kept.
   */
  improve?: boolean
  /**
   * The writer agreed to Help improve Shiro's current wording (IMPROVE_TERMS), which also lets
   * Shiro's team read their cloud books and their chats. Absent for a writer who agreed only to
   * the first wording: the app asks them again.
   */
  improveBooks?: boolean
  /**
   * The keyboard shortcuts the writer changed, by command id (null is a command left without
   * keys), shared by every device they sign in on. Absent until they first change one.
   */
  shortcuts?: Record<string, string | null>
  /** Write's editor settings (font, size, spacing, checks), shared by the writer's devices. */
  editor?: Record<string, string | number | boolean>
  /**
   * How the writer counts their writing (docs/goals): daily or weekly, writing days, sessions a
   * week, a minimum, forgiving a slip, breaks. Absent until the writer has a rhythm.
   */
  rhythm?: Record<string, string | number | boolean>
  /** The writer's AI Setups (docs/ai/setups.md), shared by their devices. Absent until they change one. */
  aiSetups?: AccountAiSetups
  /** The writer's pen names (docs/pen-names), shared by their devices. Absent until they make one. */
  penNames?: PenName[]
  /**
   * Home's shelf: the books pinned to the top and the cloth colours picked, by project id, shared
   * by the writer's devices. Absent until they pin a book or pick a colour, and from older servers.
   */
  shelf?: Shelf
  /**
   * The answers of the first run (name, language, AI on or off, writing level), so a writer who
   * answered before signing up, or signs in on another device, is not asked again.
   */
  onboarding?: Record<string, string | number | boolean>
  /**
   * The id of the newest What's new entry this writer has been shown (packages/ui whatsNew), so
   * the pile comes up once per release across their devices. Absent until it first comes up.
   */
  whatsNewSeen?: string | null
  /**
   * The app has shown the writer their free AI is ready (packages/ui CreditCard.vue), on one of
   * their devices: the card comes up once per account. Absent until then, and from older servers.
   */
  freeAiSaid?: boolean
  /**
   * The allowance period (its `Billing.periodStart`) whose refill the app last told the writer
   * about (packages/ui CreditCard.vue, "Your credits are back"): once a month per account, on one
   * of their devices. Absent until then, and from older servers.
   */
  refillSaid?: string
  /**
   * The one email when the month's credits are back after running out (You › Notifications): on
   * unless the writer turned it off, here or from the email's own link.
   */
  creditsMail?: 'on' | 'off'
  createdAt: string
}

export type PaidPlan = Exclude<Plan, 'free'>
export type BillingInterval = 'month' | 'year'

export interface PlanTerms {
  /** US cents before tax; other currencies are in PLAN_PRICES. */
  month: number
  year: number
  /** Hosted AI credits a month. */
  allowance: number
  /**
   * Whether the plan includes hosted AI: the allowance and credit packs. Without it, a writer's own key and local models still work.
   */
  hostedAi: boolean
  /** Storage in bytes (decimal: 1 GB is 1e9). */
  storage: number
}

/**
 * Cloud plans (spec section 2). Prices are in US cents before tax; Stripe Tax adds VAT or sales
 * tax at checkout. The monthly AI allowance is about 40% of the yearly price per month (Pro has
 * twice Plus's, Max about five times), and one credit is $0.001 of provider cost at list prices.
 * `cloud-core` has everything else a paid plan gets
 * (history, storage, co-authors, review links, webhooks, agent limits) and no hosted AI; it is
 * not cheaper than $9, since a Stripe dispute costs about $15.
 *
 * Storage: a full quota must cost Shiro under 5% of what the plan brings in. Files are on R2 at
 * $0.015 per GB a month; the cheapest case is the yearly price in US dollars, less Stripe's fees
 * for an international card with Stripe Tax (about 5.9% and 30 cents). Core 20 GB is 4.6% of
 * that, Plus 45 GB 4.8%, Pro 95 GB 4.9% and Max 240 GB 4.8%. Check again when prices change.
 */
const GB = 1e9
const terms = (p: PaidPlan, allowance: number, hostedAi: boolean, gb: number): PlanTerms => ({
  month: PLAN_PRICES[p].month.usd,
  year: PLAN_PRICES[p].year.usd,
  allowance,
  hostedAi,
  storage: gb * GB,
})
export const PLANS: Record<PaidPlan, PlanTerms> = {
  'cloud-core': terms('cloud-core', 0, false, 20),
  cloud: terms('cloud', 6000, true, 45),
  'cloud-pro': terms('cloud-pro', 12000, true, 95),
  'cloud-max': terms('cloud-max', 32000, true, 240),
}

/** A free account's storage, in bytes. */
export const FREE_STORAGE = 100e6

/**
 * Hosted AI every account gets a month without a plan that includes it (a free account, and
 * Core), in credits: $0.50 of provider cost, a taste of Shiro Cloud's models. It renews on the
 * account's day each month, never adds up, and pays for text only, Max included: no images or clips.
 * Shiro Cloud decides who gets it (`Account.freeAi`).
 */
export const FREE_ALLOWANCE = 500

/** The storage a plan holds, in bytes. An unknown plan gets the free account's. */
export const planStorage = (plan: Plan | string | null | undefined): number =>
  !!plan && plan in PLANS ? PLANS[plan as PaidPlan].storage : FREE_STORAGE

/** Whether a plan is one of Shiro Cloud's paid plans (Core included), not a free account. */
export const isPaidPlan = (plan: Plan | string | null | undefined): plan is PaidPlan =>
  !!plan && plan in PLANS

/** Whether a plan includes Shiro Cloud's hosted AI. */
export const hasHostedAi = (plan: Plan | string | null | undefined): boolean =>
  !!plan && plan in PLANS && PLANS[plan as PaidPlan].hostedAi

/** Dollars of provider cost per credit. */
export const CREDIT_USD = 0.001

export interface Billing {
  plan: Plan
  interval: BillingInterval | null
  status: 'none' | 'active' | 'past_due' | 'canceled'
  /**
   * Who bills the plan, and so where it is managed. Null without a plan. Older servers leave it
   * out: they only know Stripe and gifts (`gift`).
   */
  source?: BillingSource | null
  /**
   * The account's App Store subscription, while Apple has one running for it: the plan itself, or
   * one waiting behind another plan. Null or left out when there is none.
   */
  apple?: AppStoreSubscription | null
  /**
   * This month's allowance and what is used of it, in credits. On a plan without hosted AI
   * (free, Core) it is the free allowance (`FREE_ALLOWANCE`), or 0 when the account has none.
   */
  allowance: number
  used: number
  /** Prepaid credits left. */
  credits: number
  /**
   * Retired with the lighter model past the allowance (2026-12-05): Shiro Cloud sends none, at
   * zero, for apps from before, which read it. Nothing reads it now.
   * @deprecated
   */
  fairUse?: { limit: number; used: number }
  /** When the allowance renews, ISO. */
  renewsAt: string | null
  /** When this allowance period began, ISO (older servers leave it out). */
  periodStart?: string | null
  /**
   * Credits of the allowance used in the period before this one: 0 when none were, null when this
   * is the allowance's first period (a new account, or a plan just started). Older servers leave
   * it out. The app says the credits are back only to a writer who used some last month.
   */
  lastUsed?: number | null
  /**
   * This period's credits of the allowance, by the task they ran for (an AI history task, else
   * the call's kind), largest first: they add up to `used`. Extra credits are not in it. Older
   * servers leave it out.
   */
  spent?: { task: string; credits: number }[]
  /**
   * The currency the writer pays in, once they paid anything: Stripe keeps one currency per
   * customer, so plans, packs and gifts all use it after the first payment.
   */
  currency: Currency | null
  /**
   * A gift subscription the writer redeemed: it ends on `endsAt` (ISO), unless they already
   * picked a plan to follow it (`next`), whose billing starts that day.
   */
  gift: { endsAt: string; next: PaidPlan | null } | null
  /**
   * When the paid period ends, ISO: the plan's next renewal (a year away on a yearly plan), or its
   * last day once cancelled. Older servers leave it out; `renewsAt` is the monthly credit refill.
   */
  periodEnd?: string | null
  /** The plan is cancelled and ends on this day, ISO, unless the writer keeps it. */
  cancelAt?: string | null
  /**
   * A renewal failed: Stripe (or Apple) tries again, and the plan stays whole until this day, ISO.
   * Only while `status` is `past_due`.
   */
  graceUntil?: string | null
  /**
   * When the writer last ran into the end of the month's AI (a stop they saw): in this period, in
   * the one before, or neither. Older servers leave it out.
   */
  wall?: 'this' | 'last' | null
}

/**
 * The account's welcome offer (`welcome.ts`): open for 96 hours after the account was made, then
 * gone for good. `GET /v1/me/welcome` answers null once it has closed unpaid, on an account that
 * holds a plan of its own, and on a server that sells no plans.
 */
export interface WelcomeOffer {
  /** When the offer closes, ISO, to the minute. */
  endsAt: string
  /** Still on sale: before `endsAt` and not yet taken. */
  open: boolean
  /** The plans offered now, from the account's AI setting: Core alone, or Plus, Pro and Max. */
  plans: PaidPlan[]
  /** The offer's own page (signed, opens without signing in), for the browser. */
  url: string
  /**
   * Taken: the plan bought and the page after paying. No deck comes with a year paid now
   * (`decks` 0); a year paid before carries the decks it came with and those it gave (`chosen`).
   */
  claim: {
    plan: PaidPlan
    decks: 0 | 1 | 2
    chosen: WelcomeDeck[]
    url: string
  } | null
}

/** One payment or refund on the account, for Plan and usage's Purchases. */
export interface Purchase {
  id: string
  /** plan, renewal, credits, gift, item or refund. */
  kind: string
  /** Minor units of `currency`; negative for money given back. */
  amount: number
  currency: string
  /** When it was paid, ISO. */
  at: string
  /** Stripe's receipt or invoice page, opened through Shiro (`/v1/billing/receipt/:id`). */
  receipt: boolean
}

/** What a writer fills in to give Shiro Cloud: the plan, how long, and the card's words. */
export interface GiftNew {
  plan: GiftPlan
  months: GiftMonths
  currency: Currency
  /** Who the card is for: the name is printed, the email (optional) gets the card on `sendAt`. */
  to: { name: string; email?: string }
  /** The giver's name as the card signs it. */
  from: string
  /** Up to 300 characters, printed on the card. */
  message?: string
  /** When to email the card to the recipient, ISO; empty sends it once paid. */
  sendAt?: string
  /** The card's language. */
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
}

/** A gift the writer bought. The code shows only once it is paid. */
export interface Gift {
  id: string
  plan: GiftPlan
  months: GiftMonths
  currency: Currency
  /** What was paid, in minor units before tax. */
  amount: number
  to: { name: string; email: string | null }
  from: string
  message: string
  sendAt: string | null
  /** pending until paid; paid, then sent once emailed; redeemed; void after a refund. */
  status: 'pending' | 'paid' | 'sent' | 'redeemed' | 'void'
  code: string | null
  /** The printable card, a page on Shiro Cloud. */
  card: string | null
  createdAt: string
  redeemedAt: string | null
}

/**
 * How Shiro Cloud's AI proxy answers past the allowance (HTTP 402, `error.code`): `plan` without a
 * Cloud plan, `credits` when the call may continue on credits once the writer agrees (resend with
 * `x-shiro-credits: yes`), `paused` for background work that waits for the allowance to renew.
 */
/**
 * Why Shiro Cloud stopped a call (a 402): `plan` it needs a plan (or the free credits are used),
 * `credits` the month is used and credits were not allowed, `paused` background work waits for
 * the renewal. Past the credits there is no lighter model: the writer adds credits, moves to a
 * bigger plan or uses their own key.
 */
export type AiStop = 'plan' | 'credits' | 'paused'

/**
 * Which "no" a stop on the free allowance is, beside its code (`error.reason` of the 402; an
 * older server sends none, and the app then tells them apart by the billing count as before):
 * `none` the account has no free allowance, `unconfirmed` its address waits to be confirmed,
 * `model` what was asked comes with a plan, `day` today's budget of free credits is spent for
 * everyone and they are back tomorrow, `used` this month's are used, `short` too few are left
 * for this request.
 */
export type AiStopReason = 'none' | 'unconfirmed' | 'model' | 'day' | 'used' | 'short'
export const AI_STOP_REASONS: readonly AiStopReason[] = [
  'none',
  'unconfirmed',
  'model',
  'day',
  'used',
  'short',
]

/** Review links (spec 6.23): who may comment, and what the writer sees of a link. */
export type ReviewAccess = 'comment' | 'view'

/**
 * The pen name a review link was made under, as the reader page shows it (docs/pen-names): the
 * bio already chosen for the book's language and the book's own bio.
 */
export interface ReviewPenName {
  id: string
  name: string
  bio?: string
  newsletter?: { url: string; text?: string }
  links: PenNameLink[]
  /** SHA-256 of the photo, sent like the chapters' images. */
  photo?: string
}

/** The About the author footer of the reader page. */
export interface ReviewAbout {
  bio?: string
  newsletter?: { url: string; text?: string }
  links: PenNameLink[]
  photo?: string
}

/**
 * What a copy is for (docs/reader-delivery): `review`, chapters to comment on; `beta`, a beta
 * read with readers invited by name; `copy`, the finished book to give (step 3).
 */
export type ReviewKind = 'review' | 'beta' | 'copy'
export const REVIEW_KINDS: readonly ReviewKind[] = ['review', 'beta', 'copy']
/** What readers get: every chapter, chapters up to one, or chapters released in parts. */
export type ReviewGets = 'whole' | 'upto' | 'parts'
export const REVIEW_GETS: readonly ReviewGets[] = ['whole', 'upto', 'parts']
/** A question shown under a chapter's last paragraph. */
export interface ReviewQuestion {
  chapter: string
  text: string
}
export const REVIEW_QUESTION_MAX = 300
/** A release on a date: on `at` (ISO), readers see the first `upTo` chapters. */
export interface ReviewRelease {
  at: string
  upTo: number
}
/**
 * The terms a writer may ask readers to accept before they read (an NDA, a beta agreement): plain
 * text, shown in full on the reader page. Readers sign it with their name, and each acceptance
 * keeps the words agreed to; a new version asks again.
 */
export const REVIEW_AGREEMENT_MAX = 6000
/** Readers who joined through the shared link by agreeing, at most, per link. */
export const REVIEW_JOINED_MAX = 1000
/** How a reader came: invited by name, or through the shared link by agreeing to its terms. */
export type ReviewReaderVia = 'invite' | 'link'
/**
 * A reader's acceptance of the link's terms: when, the name they signed with, and whether the
 * words they agreed to are the link's terms now.
 */
export interface ReviewAgreed {
  at: string
  name: string
  current: boolean
}
/** A reader invited by name, with a link of their own. */
export interface ReviewReader {
  id: string
  name: string
  email?: string
  via: ReviewReaderVia
  /** Their own page, which signs their comments with their name. */
  url: string
  invitedAt: string | null
  openedAt: string | null
  seenAt: string | null
  /** The furthest chapter they opened, by its index in the copy; -1 for none. */
  furthest: number
  comments: number
  /** Downloads, Kindle sends and first opens of a copy (step 3). */
  downloads: number
  /** Their acceptance of the link's terms, when it asks for one. */
  agreed: ReviewAgreed | null
  revokedAt: string | null
}
export interface ReviewReaderNew {
  name: string
  email?: string
}
/** A link per reader at most, so an invite cannot be used to send mail in bulk. */
export const REVIEW_READERS_MAX = 200

export interface ReviewLinkNew {
  kind?: ReviewKind
  gets?: ReviewGets
  /** In parts: how many chapters readers see from the start. */
  released?: number
  schedule?: ReviewRelease[]
  questions?: ReviewQuestion[]
  /** Whether the shared link opens without a reader's own link. */
  open?: boolean
  /** A copy (step 3): the writer's note on the download page. */
  note?: string
  /** A copy: its cover, by SHA-256, sent like the chapters' images. */
  cover?: string
  /** A copy: downloads for all readers together; none for no limit. */
  maxDownloads?: number | null
  /** A copy: downloads per reader's own link. */
  perReader?: number
  /** A copy: its download page ends with the pen name's sign-up box (step 4). */
  signups?: boolean
  /** Terms readers accept before they read; none for no gate. */
  agreement?: string
  /** The project's id, local or cloud, so the app knows where the comments go. */
  project: string
  title: string
  /** Absent: the page shows no author. */
  penName?: ReviewPenName
  /** Ends the page with the pen name's About the author. */
  about: boolean
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** The font the reviewer page reads in. */
  font?: string
  access: ReviewAccess
  /** Optional; reviewers type it once. */
  password?: string
  /** ISO, or none for a link that lasts until it is revoked. */
  expiresAt?: string | null
  chapters: ReviewChapter[]
}

export interface ReviewLink {
  id: string
  project: string
  title: string
  access: ReviewAccess
  /** The page reviewers open. */
  url: string
  /** Its chapters, with their scenes' ids (so a passage's comments find their chapter). */
  chapters: { id: string; title: string; scenes?: string[] }[]
  protected: boolean
  expiresAt: string | null
  createdAt: string
  revokedAt: string | null
  comments: number
  /** The pen name it was made under. */
  penName: { id: string; name: string } | null
  kind: ReviewKind
  gets: ReviewGets
  /** How many of its chapters readers see now. */
  released: number
  schedule: ReviewRelease[]
  questions: ReviewQuestion[]
  open: boolean
  /** When a new version replaced the chapters. */
  updatedAt: string | null
  readers: number
  /** A copy's files, sent after the link is made. */
  files: Partial<Record<CopyFileKind, { bytes: number }>>
  note: string
  cover: string | null
  downloads: number
  maxDownloads: number | null
  perReader: number
  signups: boolean
  /** Terms readers accept before they read, or null. */
  agreement: string | null
}

/** What the writer may change on a link once it is made. */
export interface ReviewLinkPatch {
  open?: boolean
  schedule?: ReviewRelease[]
  questions?: ReviewQuestion[]
  /** New terms (readers who agreed to other words are asked again), or null to take them off. */
  agreement?: string | null
}

/** The gate before a link's text: the terms a reader accepts, signing with their name. */
export interface ReviewGate {
  agreement: string
}

/** The download page of a copy (step 3). */
export interface CopyPage {
  title: string
  author: string
  note: string
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  cover: string | null
  files: CopyFileKind[]
  /** The copy can also be read in the browser. */
  readable: boolean
  /** The address to add to Amazon's approved senders. */
  kindleSender: string
  reader?: { name: string }
  /** Downloads left for this reader's link, when it has a limit. */
  left: number | null
  /** Terms to accept before a download; absent once this reader agreed. */
  gate?: ReviewGate
  about?: ReviewAbout
  /** The sign-up box, with its exact words. */
  signup?: string
}

/** What reviewers see first: the link without its text, when a password is asked. */
export interface ReviewPage {
  title: string
  /** The pen name's name, or empty. */
  author: string
  /** The About the author footer, when the link shows it. */
  about?: ReviewAbout
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  font: string
  access: ReviewAccess
  /** Only the chapters released so far. */
  chapters: ReviewChapter[]
  kind?: ReviewKind
  /** Chapters in the copy, released or not. */
  total?: number
  /** The next release on a date, for the end of what is shared. */
  next?: { from: number; to: number; at: string }
  questions?: ReviewQuestion[]
  updatedAt?: string | null
  /** The reader whose own link this is. */
  reader?: { name: string }
  /** Terms to accept first: until then the page holds no chapters. */
  gate?: ReviewGate
}

/**
 * Cloud history (spec section 2 and 12): how far back a writer sees the earlier versions of a
 * cloud project, 24 hours (one day) on a free account and 90 days with Shiro Cloud. A version
 * written on a paid plan stays kept 90 days after a downgrade, hidden until the writer pays again;
 * one written on a free account is gone past the free day.
 */
export const HISTORY_DAYS = { free: 1, cloud: 90 } as const
/**
 * How many days back the owner can bring the whole project (the newest snapshot of each day):
 * today and yesterday on a free account, 90 days with Shiro Cloud. The snapshots themselves are
 * kept the same on every plan (never lose a file).
 */
export const BRING_BACK_DAYS = { free: 2, cloud: 90 } as const
/** A new version is kept at most this often per scene while the writer types. */
export const HISTORY_EVERY_MS = 10 * 60 * 1000

export interface HistoryVersion {
  id: string
  at: string
  words: number
}

/** What an AI call was: a chat or writing call, search by meaning, images or a clip. */
export type AiCallKind = 'chat' | 'embeddings' | 'image' | 'video' | 'speech'
export const AI_CALL_KINDS: readonly AiCallKind[] = [
  'chat',
  'embeddings',
  'image',
  'video',
  'speech',
]

/**
 * One AI request in the writer's AI history (Settings › Requests): who ran it, on which model,
 * what it cost and how it ended. Never its text. `cloud` calls are recorded by Shiro Cloud's proxy;
 * `key` calls ran on the writer's own key, and the device that made them reports them; `local`
 * ones ran on a model of the device and stay on it.
 */
export interface AiCall {
  id: string
  at: string
  source: 'cloud' | 'key' | 'local'
  /** openrouter, fal and replicate for Cloud; the key's provider otherwise (anthropic, openai…). */
  provider: string
  kind: AiCallKind
  model: string
  /** The task Shiro ran it for (chat, write, rewrite, analyze, background, max…). */
  task?: string
  /**
   * How a Cloud call was paid: this month's allowance or credits. `fallback`, the lighter model
   * past the allowance, is retired and on older calls only.
   */
  route?: 'allowance' | 'fallback' | 'credits'
  /** Tokens in and out; images or clips count as `output` 1 each. */
  input?: number
  output?: number
  /** Credits a Cloud call took. */
  credits?: number
  /** A key call's cost at the provider's list price, in US dollars, when Shiro knows it. */
  usd?: number
  /**
   * Searches Claude's own web search made during a call on the writer's Anthropic key. Anthropic
   * bills each apart from the tokens ($10 per 1,000), and `usd` counts them in.
   */
  searches?: number
  status: 'ok' | 'failed' | 'stopped'
  ms?: number
  /** The device that made a key call. */
  device?: string
  /** Links the call to its prompt and result, kept on the device that made it. */
  ref?: string
}

/**
 * A call as a device reports it: one it made on the writer's own key. A call on a model of the
 * device is never reported (local AI touches no network). `sample` carries its prompt and result
 * only while the writer helps improve Shiro.
 */
export type AiCallReport = Omit<AiCall, 'source'> & {
  source?: 'key'
  sample?: { prompt: string; result: string }
}

/**
 * One day of the AI history for one place a call ran (Settings › Requests, the last 30 days):
 * how many calls, their tokens and what they cost. `day` is YYYY-MM-DD in the writer's time zone.
 */
export interface AiCallDay {
  day: string
  source: AiCall['source']
  calls: number
  input: number
  output: number
  usd: number
  credits: number
}
/** Days the AI history's summary covers, today included. */
export const AI_CALL_DAYS = 30

/** Calls a device reports at once, and calls a page of the history holds. */
export const AI_CALLS_MAX_REPORT = 200
export const AI_CALLS_PAGE = 100

/** An encrypted backup of a local project, as Shiro Cloud lists it. */
export interface CloudBackup {
  id: string
  /** The project's own id, from its project.json. */
  project: string
  /** The project's title, sealed with the writer's passphrase (openLabel). */
  label: string
  size: number
  createdAt: string
}
/** Encrypted backups Cloud keeps per project; older ones go as new ones arrive. */
export const CLOUD_BACKUPS_KEPT = 10
/** The largest encrypted backup Cloud takes. */
export const CLOUD_BACKUP_MAX_BYTES = 500 * 1024 * 1024
/**
 * The largest file a cloud project or the personal inbox takes. Checked on the device before the
 * project points to the file, so a document never names a file the server would refuse.
 */
export const CLOUD_FILE_MAX_BYTES = CLOUD_BACKUP_MAX_BYTES

/**
 * Email to Inbox: the writer's private address on Shiro Cloud. What is sent to it becomes an item
 * of their personal inbox (inbox.ts, source `email`). Null until they ask for one.
 */
export interface InboxAddress {
  address: string | null
}
/** The largest email, attachments included, the address takes. */
export const INBOX_MAIL_MAX_BYTES = 25 * 1024 * 1024

/** Send to Kindle through Cloud: the sender writers add to Amazon's approved list, once. */
export const KINDLE_SENDER = 'kindle@mails.meetshiro.com'
/**
 * Whether the writer's Publish lens offers to email the EPUB to their Kindle. Shiro Cloud sends it
 * through Cloudflare Email Sending (Loops takes no attachments) from `mails.meetshiro.com`, and
 * turns it on for readers and agents by itself once that is set up. Off, writers save the EPUB and
 * upload it on Amazon's page instead.
 */
export const KINDLE_BY_EMAIL = true
/** Amazon's own page for sending a file to a Kindle. */
export const SEND_TO_KINDLE_URL = 'https://www.amazon.com/sendtokindle'
/**
 * Largest EPUB Shiro emails. Amazon takes up to 50 MB; Cloudflare Email Sending takes 25 MiB a
 * message, and the EPUB goes in base64, a third larger, beside the text.
 */
export const KINDLE_MAX_BYTES = 18 * 1024 * 1024
export const isKindleAddress = (s: string) => /^[^\s@]+@(free\.)?kindle\.(com|cn)$/i.test(s.trim())

export interface Device {
  id: string
  name: string
  lastSeen: string
  current: boolean
  /**
   * How the session was made: `email`, `link`, `google`, `apple`, `password` or `passkey`. Left
   * out for sessions made before Shiro Cloud kept it, and by older servers.
   */
  via?: string
}

export interface CloudProject {
  id: string
  title: string
  type: ProjectType
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  words: number
  /** Bytes, text and files. */
  size: number
  updatedAt: string
  /** The writer's place in it: their own, or shared with them with a role. */
  role?: ProjectRole
  /** Chapters where the writer's role differs from the book's. */
  chapters?: ChapterRoles
  /** Who owns a shared project. */
  owner?: { name: string; email: string }
  /** The book's pen name (docs/pen-names), so every device can list a pen name's books. */
  penName?: string | null
  /**
   * An end-to-end encrypted book (docs/sync/e2e.md). `title` is then a placeholder and `words`
   * 0: what the book is called is in `card`, which only the writer's unlocked devices open
   * (`openCard`) with the book's key, `key`, itself wrapped by the account key (`openBookKey`).
   * Both in base64.
   */
  e2e?: true
  key?: string
  card?: string
  /** A series (docs/series/cloud.md): its document holds the shared World and `series.json`. */
  kind?: 'series'
  /** A book in a series: the series' project id and the book's place there, from 1. */
  series?: { id: string; index: number }
  /** Where the book came from, when it was made with one (`PROJECT_ORIGINS`). */
  origin?: ProjectOrigin
  /** The cover set in Publish, by its file's SHA-256, as Shiro Cloud read it at the last store. */
  cover?: string
}

/** What Shiro Cloud calls an encrypted book it cannot read the title of. */
export const E2E_TITLE = 'Encrypted book'

/**
 * A cloud project its owner deleted (docs/trash.md, Deleted cloud projects): in Recently deleted,
 * where they can restore it, until Shiro Cloud erases it for good at `eraseAt`.
 */
export interface DeletedCloudProject extends CloudProject {
  deletedAt: string
  eraseAt: string
}

/**
 * Co-authors and collaborators (spec section 12, Review and collaboration): the owner of a cloud
 * project invites people by email with a role (roles.ts), for the book and per chapter; the
 * invitee sees the invite in Shiro once signed in with that address. Inviting editors and
 * co-authors comes with Shiro Cloud; viewers and commenters can be invited on any plan. Nobody
 * invited needs more than a free account, and the project's storage counts for the owner.
 */
export interface ProjectMember {
  id: string
  name: string
  email: string
  role: ProjectRole
  /** Chapters where their role differs from the book's. */
  chapters?: ChapterRoles
  joinedAt: string
  /** Their picture (Settings › Profile), read with `memberPhoto`; absent without one or from older servers. */
  photo?: PenNamePhoto
}

export interface ProjectInvite {
  id: string
  email: string
  role: MemberRole
  chapters?: ChapterRoles
  createdAt: string
  expiresAt: string
}

/** What the owner sends to invite someone, or to change their role. */
export interface RoleChange {
  role: MemberRole
  chapters?: ChapterRoles
}

/**
 * A project the writer owns and shares, as they decide about it when deleting their account:
 * hand it to one of its co-authors, or erase it (docs/files/never-lose-a-file.md, G4).
 */
export interface SharedOwnedProject {
  id: string
  title: string
  members: { id: string; name: string; email: string; role: MemberRole }[]
}

/** For each shared project the deleting writer owns: the member id it goes to, or `erase`. */
export type SharedProjectChoices = Record<string, string>

/**
 * A day the owner can bring the whole project back to (never lose a file, B5): the newest kept
 * snapshot of that day.
 */
export interface ProjectSnapshot {
  id: string
  at: string
  words: number
  files: number
}

/** An invite waiting for the signed-in writer. */
export interface InviteForMe {
  id: string
  project: { id: string; title: string }
  from: { name: string; email: string }
  role: MemberRole
  chapters?: ChapterRoles
  createdAt: string
}

/**
 * Someone to block, named by where the writer meets them: a person in a book they share, whoever
 * sent an invitation, the author of a gallery listing, an address (a reader, whoever wrote to
 * them), or the author behind a reading link they were sent.
 */
export type BlockWho =
  | { project: string; member: string }
  | { invite: string }
  | { listing: string }
  | { email: string; name?: string }
  | { review: string }

/** Someone the writer blocked, by the name and address the writer saw. */
export interface BlockedPerson {
  id: string
  name: string
  email?: string
  /** Known by a pen name only, from a reading link: blocks what they send, and nothing else. */
  penName?: true
  /**
   * Their id in the cloud projects they and the writer are both in, while there are some, for the
   * app to hide them there; and which projects.
   */
  member?: string
  projects?: { id: string; title: string }[]
  createdAt: string
}

/**
 * Skills (AI System section 9). The account library holds the writer's own skills and those they
 * installed, private to them and synced to every device. The gallery holds snapshots writers
 * submit: community listings go live once the automatic checks pass, official ones are created or
 * validated by an admin. Nothing leaves the library unless its writer submits it.
 */
export type GallerySkillKind = 'style' | 'voice' | 'craft' | 'task' | 'reference' | 'collection'
export type SkillTier = 'official' | 'community'
/** `draft`: Shiro's own, out of every list until the product that sells it goes live. */
export type ListingStatus = 'draft' | 'pending' | 'community' | 'official' | 'rejected' | 'removed'

/** Skills one account library can hold. */
export const MAX_LIBRARY_SKILLS = 500

/** A skill in the writer's account library. `text` is SKILL.md; `files` its extra Markdown files. */
export interface LibrarySkill {
  id: string
  name: string
  text: string
  files: Record<string, string>
  /** Set for a skill installed from the gallery: the snapshot it is a copy of. */
  installed: { listing: string; version: number; hash: string } | null
  /** The agent that saved it last ("Claude"), through its skill tool; absent for the writer's own. */
  by?: string | null
  createdAt: string
  updatedAt: string
}

export interface LibrarySkillInput {
  text: string
  files?: Record<string, string>
  installed?: LibrarySkill['installed']
}

/** A problem the automatic checks found, by code; the apps word it. */
export interface GalleryProblem {
  level: 'error' | 'warning'
  code: string
  file?: string
  detail?: string
}

/**
 * The gallery holds skills, plugins, export styles and focus collections (plugins spec section 10,
 * docs/export-styles, docs/focus). A skill listing is a SKILL.md; a plugin listing is a
 * `shiro-plugin.json` and the files it names; a style listing is the style's JSON, with fonts from
 * Shiro's library only; a collection listing is its collection.json, its pictures, videos, pages and
 * music stored by sha256.
 */
export type ListingType = 'skill' | 'plugin' | 'style' | 'collection'

// ------------------------------------------------------------ products (docs/extras.md)

/** What Shiro makes and gives access to: nooks, plugins and the digital side of Shiro Decks, only Shiro's own. */
export type ProductKind = 'retreat' | 'plugin' | 'deck' | 'course'
/** Only live products are shown; a retired one is hidden but keeps working for its owners. */
export type ProductStatus = 'draft' | 'live' | 'retired'
/**
 * How a nook or plugin is held (decided 2026-11-23): `plan` comes with every paid Shiro Cloud
 * plan, Core included, for as long as the plan lasts; `sale` is sold once and kept for good (a
 * nook whose licence allows only sales, such as Midnight train). Either may keep a free part.
 * Something entirely free is no product at all.
 */
export type ProductAccess = 'plan' | 'sale'

/**
 * A thing Shiro makes and sells once, tied to the gallery listing it sells. A deck has no listing:
 * its `listingId` is `deck:<id>` and it is never in the catalogue (docs/decks.md).
 */
export interface Product {
  sku: string
  listingId: string
  kind: ProductKind
  tier: ItemTier
  /** Included in paid plans, or sold once. Decks and courses are always `sale`. */
  access: ProductAccess
  /** Files that stay free for everyone: a nook's cover, first backdrop and first track. */
  freePaths: string[]
  status: ProductStatus
  createdAt: string
}

/** A live product as Extras shows it: its listing and its price in each currency. */
export interface CatalogueItem {
  product: Product
  listing: SkillListing
  /** Minor units per currency, from ITEM_PRICES. */
  prices: Record<Currency, number>
  /** False when nothing of it can be used without buying it: only its cover shows. */
  freePart?: boolean
}

/**
 * A product a writer holds: bought, given by Shiro, added with the code in a deck's box, or
 * included in their paid plan. Revoked by a refund or a lost dispute; a plan's go when it ends.
 */
export interface Entitlement {
  sku: string
  /** `plan`: an included product, held while the account is on a paid plan. */
  source: 'purchase' | 'grant' | 'code' | 'plan'
  createdAt: string
  revokedAt: string | null
}

// ------------------------------------------------------------ Shiro Decks (docs/decks.md)

/**
 * How a deck is played, each in its own way: Story lays a spine, Character holds an interview,
 * Knowledge climbs a path of rings, Style finds a flaw and turns to its fix, Revision diagnoses.
 * The Practice Deck (the starter deck, a gift) is played before a session: a pile for how the
 * writer feels, and one card drawn from it.
 */
export type DeckPlay = 'spine' | 'interview' | 'path' | 'flaw-fix' | 'diagnosis' | 'practice'

/** What a card is, whatever the edition calls it. */
export type DeckCardKind =
  | 'technique'
  | 'idea'
  | 'template'
  | 'flaw'
  | 'fix'
  | 'master'
  | 'you'
  | 'spark'
  | 'prescription'
  | 'anchor'
  /** The Practice Deck's own: one move, one thing to do for a week, two kinds of writer. */
  | 'tip'
  | 'experiment'
  | 'profile'
  /** The Story Deck's extras, beside the line: a shape, a join, a famous story laid in cards. */
  | 'chart'
  | 'knot'
  | 'logbook'

/** A card face or any other file of a pack, by the sha256 of its bytes (hex). */
export type DeckFile = string

/** The two faces of a card, as rendered for the screen. */
export interface DeckFaces {
  front: DeckFile
  reverse: DeckFile
}

export interface DeckCard extends DeckFaces {
  /** Its code, printed on the card: `S-01`, `R-P1`. The same in every edition. */
  id: string
  name: string
  /** A category's `id`. */
  category: string
  kind: DeckCardKind
  /** The type as this edition prints it: "Spine anchor", "Jalon". */
  type: string
  /** The problem it solves, as on the front. */
  for: string
  /** The steps on the reverse, for search and for screen readers. */
  steps: string[]
  /** The technique in a classic, and in a book, film or series of today, as on the reverse. */
  then?: string
  now?: string
  /** The cards to try before or after, in the order printed under Next. */
  next: string[]
  /** The other card of a pair: idea and template, flaw and fix, master and you. */
  pair?: string
  /** A spine anchor's place on the table, 1 to 6. */
  anchor?: number
  /** A prescription's passes, in order: the cards it sends you to. */
  passes?: string[]
  /** A master's writer and their dates, as under the card's name: "Émile Zola, 1840–1902". */
  who?: string
  /** A knot card's knot, and what that knot does. */
  knot?: string
  /** A knot's question: what the reader is left wanting across the join. */
  asks?: string
  /** A logbook's work, its author and its year. */
  by?: string
  /** A logbook's line: the cards in the order they are laid, each with what happens there. */
  line?: { card: string; text: string }[]
  /** Its faces are drawn a quarter turned (a landscape card): shown turned back to be read. */
  turned?: true
}

export interface DeckCategory {
  id: string
  name: string
  /** What the category is in the deck's picture: an hour of the day, a step closer. */
  hint: string
  /** Lies beside the way of playing rather than in it (the Story Deck's charts, knots, logbooks). */
  extra?: true
}

/**
 * A recipe (What's wrong, docs/decks.md): a problem in the writer's words, the cards to read, a
 * worksheet about their own book, and one change to make tonight.
 */
export interface DeckRecipe {
  id: string
  /** As a writer would say it: "It drags in the middle." */
  problem: string
  /** What is going on, in a sentence or two. */
  cause: string
  /** The cards to read, in order. */
  read: string[]
  /** The questions about the writer's book: a template card's lines (`from`), or the recipe's own. */
  worksheet: { from?: string; rows: string[] }
  tonight: string
  /** A logbook where it is done, and the rows of its line to look at (from 1). */
  see?: { card: string; rows: number[] }
  /** More words it is found by. */
  words: string[]
}

/** One language's edition of a deck. The French edition is written, not translated. */
export interface DeckEdition {
  title: string
  tagline: string
  patron: { name: string; years: string }
  /** The face of the box, which is also the patron card's front. */
  box: DeckFile
  patronCard: DeckFaces
  howCard: DeckFaces
  /** The way of playing in a few lines, as the how-to-play card says it. */
  howTo: { name: string; steps: string[] }
  categories: DeckCategory[]
  /** Knowledge's rings: the categories each ring holds, in order. */
  rings?: { id: string; name: string; categories: string[] }[]
  cards: DeckCard[]
  /** Card count of the printed deck, which may be more than `cards` while a deck is painted. */
  total: number
  /** What's wrong: the problems the deck solves, each a recipe. */
  recipes?: DeckRecipe[]
  workbook?: { file: DeckFile; pages?: number }
}

/** A deck as Cloud serves it to the writers who hold it: its look and its editions. */
export interface DeckPack {
  /** `story`, `character`, `knowledge`, `style`, `revision`, or a booster's id. */
  id: string
  sku: string
  /** Bumped on each publish; the app downloads again when it changes. */
  version: number
  /** Its place in the series, I to V: orders the shelf, never shown (the decks carry no number). */
  numeral: string
  play: DeckPlay
  /**
   * The deck's light, from the pack and never from Shiro's tokens: the inside of the box takes
   * the deck's own colours in both themes. Hex.
   */
  colours: { ink: string; night: string; glow: string; deep: string }
  editions: Partial<Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', DeckEdition>>
  /** The course that comes with the deck (docs/courses.md), by its id. */
  course?: string
}

/**
 * A deck on sale, as its buying page shows it before anyone holds it (docs/decks.md, "Buying a
 * deck"): its name in each edition it has, and its price per currency. Only live decks that are
 * sold have one; no account needed.
 */
export interface DeckOffer {
  id: string
  sku: string
  titles: Partial<Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', string>>
  /** Minor units per currency, from ITEM_PRICES.deck. */
  prices: Record<Currency, number>
}

// ------------------------------------------------------------ Shiro Courses (docs/courses.md)

/** A file of a course (a poster, a lesson's video), named by its sha256; stored with decks' files. */
export type CourseFile = string

/** A lesson: a video once filmed, always its title and length. */
export interface CourseLesson {
  id: string
  title: string
  summary: string
  minutes: number
  /** The card of the course's deck that the lesson teaches, by its code. */
  card?: string
  video?: CourseFile
  poster?: CourseFile
}

/** One language's edition of a course. The French edition is written, not translated. */
export interface CourseEdition {
  title: string
  tagline: string
  /** The classic writer who keeps the course, as on a deck. */
  patron: { name: string; years: string }
  /** The course's picture, 16:9: on Home, on its page, and behind the player. */
  poster: CourseFile
  /** What anyone signed in may watch before holding the course. */
  trailer?: { video: CourseFile; seconds: number; poster?: CourseFile }
  lessons: CourseLesson[]
}

/**
 * A course as Cloud serves it. Shiro makes every course (no outside teachers). A writer holds it
 * when it is free, when they bought it, or when they hold a product that unlocks it (`unlockedBy`,
 * such as the deck it comes with); plans never include a course.
 */
export interface CoursePack {
  id: string
  sku: string
  version: number
  /** Free for everyone, for good: a free course never turns paid. */
  free: boolean
  /** Skus of the products that unlock it: `deck-story`. */
  unlockedBy: string[]
  /** The deck whose cards its lessons teach, when there is one. */
  deck?: string
  /** Its light, from the pack, the same in both themes. Hex. */
  colours: { night: string; deep: string; glow: string }
  editions: Partial<Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', CourseEdition>>
}

/** How a writer holds a course: free, bought, given by Shiro, or unlocked by another product. */
export type CourseHold = 'free' | 'purchase' | 'grant' | 'unlocked'

/** Where a writer stopped in a course: each lesson's last second and whether it was watched. */
export interface CourseProgress {
  lessons: Record<string, { at: number; done: boolean }>
  /** The lesson watched last, to continue from. */
  last?: string
  updatedAt: string
}

/** A live course as the app shows it to a signed-in writer, held or not. */
export interface CourseListing {
  course: CoursePack
  /** Null when the writer does not hold it. */
  held: CourseHold | null
  /** For `unlocked`: the sku of the product that unlocked it. */
  via?: string
  /** Minor units per currency, when it is sold on its own (ITEM_PRICES.course). */
  prices?: Record<Currency, number>
  progress?: CourseProgress
}

/** A collection listing as the app installs it: the listing, its collection.json and its files. */
export interface GalleryCollection {
  listing: SkillListing
  collection: unknown
  files: CollectionFiles
}
export type PluginCategory =
  | 'skills'
  | 'actions'
  | 'structures'
  | 'templates'
  | 'tools'
  | 'panels'
  | 'exporters'
  | 'connectors'
  | TemplateCategory

/**
 * The kinds of template a listing brings, for the gallery's Templates filter (docs/templates): a
 * book template's subtemplates count, so a plugin's Romance is listed under Scenes too
 * (docs/templates/README.md, “In the gallery”).
 */
export type TemplateCategory =
  'template-books' | 'template-chapters' | 'template-scenes' | 'template-entries' | 'template-notes'

/** A template a listing brings, as its listing shows it: its id and its name in each language. */
export interface ListedTemplate {
  id: string
  name: string
  nameFr?: string
}

/**
 * The subtemplates of a listing's book templates, by list, as the listing shows them
 * (docs/templates/README.md, “In the gallery”): `chapters`, `scenes`, `entries`, `notes`.
 */
export type ListingSubtemplates = Partial<
  Record<'chapters' | 'scenes' | 'entries' | 'notes', ListedTemplate[]>
>

/**
 * What else a listing's book templates bring, as its preview shows it (docs/templates/README.md,
 * “In the gallery” and “Sharing by link”): the cast and notes a book starts with, the kinds and
 * export styles it carries, its own editions, and the export presets its `compile.yaml` sets. Each
 * once, by id, with its name.
 */
export interface ListingBrings {
  cast: ListedTemplate[]
  notes: ListedTemplate[]
  kinds: ListedTemplate[]
  styles: ListedTemplate[]
  editions: ListedTemplate[]
  /** The shipped presets `compile.yaml` sets: `paperback`, `ebook`… */
  presets: string[]
}

export interface SkillListing {
  id: string
  type: ListingType
  /** A plugin's reverse-DNS id; null for a skill. */
  pluginId: string | null
  /** Gallery categories: a plugin with several layers shows under each. */
  categories: PluginCategory[]
  /**
   * The subtemplates its book templates bring, shown on the listing (`templateSubtemplates` in
   * `@shiro/sdk` works them out at submission). Absent for a listing with no book template.
   */
  subtemplates?: ListingSubtemplates
  /** What else its book templates bring (`templateBrings` in `@shiro/sdk`), beside them. */
  brings?: ListingBrings
  /**
   * Shared by its link only (a template's share link, docs/templates/README.md, “Sharing by link”):
   * reachable by the link, never in the gallery's search, browse or pages.
   */
  unlisted?: boolean
  /** What a plugin may do, shown before install. */
  permissions: string[]
  /** A plugin with a script or an HTML panel. */
  runsCode: boolean
  /** A person on the Shiro team read its code. */
  reviewed: boolean
  /** Uses AI: hidden when the writer keeps AI off. */
  ai: boolean
  /** A plugin's source and its own version number. */
  repository: string | null
  semver: string | null
  name: string
  title: string
  titleFr: string | null
  description: string
  descriptionFr: string | null
  kind: GallerySkillKind
  languages: ('en' | 'fr' | 'de' | 'es' | 'hi' | 'ja')[]
  status: ListingStatus
  /** Shown for live listings: official or community. */
  tier: SkillTier | null
  /** The writer's name; null when they have not set one. */
  author: { name: string | null }
  /** For a style skill named after an author: "inspired by, not affiliated with". */
  inspiredBy: string | null
  installs: number
  /** The latest published snapshot. */
  version: number
  hash: string
  /** Why a listing waits for review, or why it was rejected or removed. */
  note: string | null
  /** True for the signed-in writer's own listings. */
  mine: boolean
  /** A newer version waiting for review, when the live one stays up meanwhile. */
  pendingVersion: number | null
  /** Admins only: reports from writers. */
  reports?: number
  createdAt: string
  updatedAt: string
}

/** A listing with its full instructions, shown before install. */
export interface SkillListingDetail extends SkillListing {
  text: string
  files: Record<string, string>
  problems: GalleryProblem[]
}

export interface GallerySearch {
  type?: ListingType
  category?: PluginCategory
  q?: string
  kind?: GallerySkillKind
  language?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  tier?: SkillTier
  /** Most installed (default), newest, or most recently updated. */
  sort?: 'popular' | 'new' | 'updated'
  /** Only listings that use no AI (plugins spec section 11.4). */
  noAi?: boolean
}

/** What a submission became: live as community, or pending review when a check raised a flag. */
export interface GallerySubmitted {
  listing: SkillListing
  problems: GalleryProblem[]
}

/** The newest version of listings the writer installed, to offer updates. */
export interface ListingVersion {
  id: string
  version: number
  hash: string
  status: ListingStatus
  /** Removed because it did harm: installed copies are turned off everywhere. */
  harmful?: boolean
}

/** One published version of a listing, for its page. */
export interface ListingHistoryEntry {
  version: number
  /** A plugin's own version number. */
  semver: string | null
  /** What changed, from the plugin's CHANGELOG.md or the submission. */
  changelog: string | null
  at: string
}

/** Plugins one account library can hold. */
export const MAX_LIBRARY_PLUGINS = 200

/**
 * A plugin in the writer's account library: the package, where it came from, and where it is
 * on. `manifest` is the SDK's PluginManifest, checked by the apps.
 */
export interface LibraryPlugin {
  id: string
  pluginId: string
  manifest: Record<string, unknown>
  files: Record<string, string>
  installed: { listing: string; version: number; hash: string } | null
  enabled: boolean
  /** Projects where the writer turned it off. */
  offIn: string[]
  /** A monthly cap on the credits it may use, for the whole account; null for none. */
  cap: number | null
  /** Credits it used this month (`YYYY-MM`), across the writer's devices. */
  usage: { month: string; credits: number } | null
  createdAt: string
  updatedAt: string
}

export interface LibraryPluginInput {
  manifest: Record<string, unknown>
  files: Record<string, string>
  installed?: LibraryPlugin['installed']
  enabled?: boolean
  offIn?: string[]
}

/**
 * A template the writer shares by link (docs/templates/README.md, “Sharing by link”): an unlisted
 * gallery listing of its plugin, reached by an unguessable token. Update shared template publishes
 * a new version to the same link; Stop sharing removes the listing, and the link then finds
 * nothing.
 */
export interface TemplateShareLink {
  token: string
  /** The page anyone with the link opens, with no account: `<Cloud>/t/<token>`. */
  url: string
  /** The shared plugin's id: `my.templates.<id>`. */
  pluginId: string
  listing: SkillListing
}

/** What the link gives, with no account: the listing as its preview shows it, and the plugin. */
export interface TemplateSharePreview {
  listing: SkillListing
  manifest: Record<string, unknown>
  files: Record<string, string>
}

export type GalleryReportReason = 'broken' | 'harmful' | 'copyright' | 'other'

export type ReviewAction = 'approve' | 'promote' | 'demote' | 'reject' | 'remove'

export type SignInMethod = 'email' | 'google' | 'apple'

export interface SignInStart {
  method: SignInMethod
  /** For email: where the magic link goes. */
  email?: string
  /** Unticked by default; only asked when creating an account. */
  newsletter?: boolean
  /**
   * For email: the password the account signs in with from then on, set once the email proves
   * the address (passwordStrength must accept it). This is how a forgotten password is chosen
   * again. A new account with a password is `SignUp`, which does not wait for the email.
   */
  password?: string
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** Shown in the devices list. */
  device: string
}

/**
 * Creating an account with a password. The account works at once, signed in where it was asked;
 * its address is confirmed afterwards with the code Shiro emails (`confirmEmail`), and the
 * account says `unconfirmed` until then.
 */
export interface SignUp {
  email: string
  /** passwordStrength must accept it. */
  password: string
  /** Unticked by default. */
  newsletter?: boolean
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** Shown in the devices list. */
  device: string
}

/**
 * What typing the confirmation email's code answers: confirmed, a wrong code with the tries left,
 * or a code that is over (too old, or too many wrong ones): a new one has to be sent.
 */
export type EmailConfirm =
  { state: 'done'; account: Account } | { state: 'wrong'; left: number } | { state: 'expired' }

export interface SignInPending {
  /** Ask with this until the sign-in is finished or expires. Only the app that asked holds it. */
  request: string
  /**
   * The pairing code, for an app on a device (desktop, phone, extension): shown by the app and by
   * the page that approves it, so the writer approves the sign-in they asked for. It is not the
   * code the email carries, which Shiro Cloud never sends to an app. The web app does not show it.
   */
  code: string
  /** For Google and Apple: open this page in the browser. */
  url?: string
  expiresAt: string
}

/**
 * The ways in that Shiro Cloud can finish (`GET /v1/auth/providers`): Google or Apple only once
 * their keys are set, so a button is never shown that would end on an error.
 */
export interface SignInProviders {
  google: boolean
  apple: boolean
  /**
   * The passkeys' relying party (RP ID, `meetshiro.com`), when Shiro Cloud takes passkeys. An
   * app offers them only where it can run one for this RP ID. Older servers leave it out.
   */
  passkey?: string
  /**
   * The phone apps whose passkeys Shiro Cloud takes, each once it is set up there. A phone app
   * that is not named shows no passkeys: the system would make or use one, and Shiro Cloud would
   * refuse it. Left out when there is none, and by older servers.
   */
  passkeyApps?: PasskeyApp[]
}

/** A phone app that runs passkeys through the system's own sheet. */
export type PasskeyApp = 'ios' | 'android'

/**
 * `second`: the address is proven, and the account has two-step sign-in: the app that asked now
 * sends a code from the writer's authenticator app, or a recovery code (`signInSecondStep`).
 * With `passkey`, the account has a passkey, which the app may send in place of the code.
 */
export type SignInPoll =
  | { state: 'waiting' }
  | SignInSecond
  | { state: 'expired' }
  | { state: 'done'; token: string; account: Account }

/**
 * What typing the email's code answers: signed in, a wrong code with the tries left, or a sign-in
 * that is over (too late, too many wrong codes, or already finished).
 */
export type SignInCode =
  | { state: 'done'; token: string; account: Account }
  | SignInSecond
  | { state: 'wrong'; left: number }
  | { state: 'expired' }

/**
 * What signing in with a password answers: the session, or, when the app takes the second step
 * (`second`, as the console does) and the account has two-step sign-in, a sign-in that waits for
 * it (`signInSecondStep` with its request). With `passkey`, the account has a passkey for it.
 */
export type PasswordSignIn =
  { token: string; account: Account } | (SignInSecond & { request: string })

/**
 * A sign-in that waits for its second step. With `passkey`, the account has a passkey, which the
 * app may send in place of a code. With `authenticator: false`, the account has two-step sign-in
 * with passkeys alone: no authenticator app is set up, so its second step is a passkey or a
 * recovery code. Left out, as older servers do, there is an authenticator app.
 */
export interface SignInSecond {
  state: 'second'
  passkey?: true
  authenticator?: false
}

/**
 * A second step as the routes take it: a code from the authenticator app or a recovery code, as
 * typed, or an assertion by one of the account's passkeys.
 */
/**
 * A second step as the account's settings give it: a code, a passkey's assertion, or nothing at
 * all (`{ proven: true }`) from a session that proved it is the writer in the last few minutes
 * (`provenUntil`).
 */
export type SecondStep = string | { passkey: PasskeyAssertion } | { proven: true }

const secondStepBody = (step: SecondStep) =>
  typeof step === 'string' ? { code: step } : 'passkey' in step ? { passkey: step.passkey } : {}

/** Two-step sign-in, as the account's settings show it. */
export interface TwoStepStatus {
  on: boolean
  since?: string
  /** Recovery codes not used yet. */
  recoveryLeft?: number
  /**
   * Support was asked to turn it off, for a writer who lost their authenticator and their
   * recovery codes: it goes off at this time unless the writer keeps it.
   */
  resetAt?: string
  /**
   * An authenticator app is set up. Two-step sign-in may be on with passkeys alone, where Shiro
   * Cloud allows it: then this is false. Older servers leave it out: read it with
   * `twoStepAuthenticator`, which takes it to be there whenever two-step sign-in is on.
   */
  authenticator?: boolean
  /**
   * The account could turn two-step sign-in on with one of its passkeys now: Shiro Cloud allows
   * it, the account holds a passkey, and two-step sign-in is off. Older servers leave it out.
   */
  withPasskey?: boolean
  /**
   * Until when this session counts as proven: the writer gave a proof (or signed in) in the last
   * few minutes, so changes here ask for none (`{ proven: true }`). Left out otherwise, and by
   * older servers.
   */
  provenUntil?: string
}

/** Whether an authenticator app is set up, for a status of any server, older ones included. */
export const twoStepAuthenticator = (s: TwoStepStatus): boolean => s.authenticator ?? s.on

/** What turning two-step sign-in on starts with: the secret for the authenticator app. */
export interface TwoStepSetup {
  /** As text, for an app that cannot scan. */
  secret: string
  /** The `otpauth://` address the QR code holds. */
  uri: string
  /** The QR code, as an SVG. */
  qr: string
}

/** At most this many passkeys an account holds. */
export const PASSKEYS_MAX = 20
/** The longest a passkey's name may be; the server cuts anything longer. */
export const PASSKEY_NAME_MAX = 64

/**
 * A passkey named in WebAuthn's options, one the account already holds: its credential id, in
 * base64url, and how the browser may reach it (`internal`, `hybrid`, `usb`...).
 */
interface PasskeyCredentialRef {
  id: string
  type: string
  transports?: string[]
}

type PasskeyVerification = 'required' | 'preferred' | 'discouraged'

/*
 * WebAuthn's JSON, as it crosses the API: the options Shiro Cloud makes, and the credential the
 * browser or the phone's passkey plugin answers with. Byte strings are base64url. Only the fields
 * either side reads are named, and every other field passes through as it came. They are written
 * here rather than taken from the DOM or a WebAuthn library because core is also compiled where
 * neither is. `@simplewebauthn/server` and `@simplewebauthn/browser` assign to and from them as
 * they are; `PublicKeyCredential.toJSON()` answers both kinds of credential at once, so it takes
 * one cast.
 */

/**
 * Options to use a passkey (`navigator.credentials.get`, `startAuthentication`): to sign in on
 * its own, for the second step, or as a proof. `allowCredentials` is empty for a sign-in on its
 * own, where the browser offers every passkey it holds for the RP ID.
 */
export interface PasskeyRequestOptions {
  challenge: string
  rpId?: string
  /** In milliseconds. */
  timeout?: number
  allowCredentials?: PasskeyCredentialRef[]
  userVerification?: PasskeyVerification
}

/**
 * Options to make a passkey (`navigator.credentials.create`, `startRegistration`).
 * `excludeCredentials` holds the account's passkeys, so one provider does not hold two.
 */
export interface PasskeyCreationOptions {
  challenge: string
  rp: { id?: string; name: string }
  /** `id` is the account's passkey handle in base64url, never its account id. */
  user: { id: string; name: string; displayName: string }
  pubKeyCredParams: { alg: number; type: 'public-key' }[]
  /** In milliseconds. */
  timeout?: number
  excludeCredentials?: PasskeyCredentialRef[]
  authenticatorSelection?: {
    authenticatorAttachment?: 'platform' | 'cross-platform'
    residentKey?: PasskeyVerification
    requireResidentKey?: boolean
    userVerification?: PasskeyVerification
  }
  attestation?: 'none' | 'indirect' | 'direct' | 'enterprise'
}

/** A passkey used: the browser's answer to `PasskeyRequestOptions`, sent as it came. */
export interface PasskeyAssertion {
  /** The credential id, in base64url. */
  id: string
  rawId: string
  type: 'public-key'
  response: {
    clientDataJSON: string
    authenticatorData: string
    signature: string
    /** The account's passkey handle, which Shiro Cloud checks against the passkey's account. */
    userHandle?: string
  }
  clientExtensionResults: object
}

/** A passkey made: the browser's answer to `PasskeyCreationOptions`, sent as it came. */
export interface PasskeyAttestation {
  /** The credential id, in base64url. */
  id: string
  rawId: string
  type: 'public-key'
  response: {
    clientDataJSON: string
    attestationObject: string
    transports?: string[]
  }
  clientExtensionResults: object
}

/** One of the account's passkeys, as Settings › Profile lists it. */
export interface PasskeyInfo {
  id: string
  /**
   * The WebAuthn credential id in base64url, as the browser knows it: what the app names to the
   * writer's passkey provider (the Signal API). Left out by older servers.
   */
  credentialId?: string
  name: string
  /** Shiro's name for its provider, from the AAGUID, when known. */
  provider?: string
  /** Synced to the writer's other devices by its provider, or on this device only. */
  synced: boolean
  createdAt: string
  /** The kind of app it was added in. Only an app on a device adds one; the extension is `other`. */
  createdOn: 'web' | 'desktop' | 'phone' | 'other'
  lastUsedAt: string | null
}

/**
 * A proof that adding a passkey accepts: one of the account's passkeys, a code from the
 * authenticator app (or a recovery code), or a code emailed for it (`sendPasskeyCode`).
 */
export type PasskeyProof = 'passkey' | 'code' | 'email'

export interface PasskeyList {
  passkeys: PasskeyInfo[]
  /** What adding one accepts, strongest first. */
  proofs: PasskeyProof[]
  /** The most an account may hold (`PASSKEYS_MAX`). */
  most: number
  /** Until when this session counts as proven, as `TwoStepStatus.provenUntil`. */
  provenUntil?: string
}

/**
 * A proof given to add a passkey, one of the account's `proofs`, or to set a first password
 * (`setPassword`). It works for 5 minutes.
 */
export type PasskeyProofGiven =
  | { passkey: PasskeyAssertion; code?: never; emailCode?: never }
  | { code: string; passkey?: never; emailCode?: never }
  | { emailCode: string; passkey?: never; code?: never }
  /** Nothing, from a session proven a moment ago (`PasskeyList.provenUntil`). */
  | { proven: true; passkey?: never; code?: never; emailCode?: never }

/**
 * What a passkey sign-in on its own answers: signed in, or `unknown` when Shiro Cloud holds no
 * passkey with that credential id (removed, or never added), so the app can tell the browser.
 */
export type PasskeySignIn =
  { state: 'done'; token: string; account: Account } | { state: 'unknown' }

/*
 * A passkey handed to the system browser, for an app whose own origin can never use the RP ID
 * (the desktop app, the browser extension). The app keeps a verifier and sends its SHA-256; the
 * web app's page (`url`) runs the passkey for that handoff and hands a one-time code back to the
 * app alone, by an address on the writer's own computer or by a message to the extension. Only
 * the app that holds the verifier can turn the code into a session (RFC 8252 with PKCE). The page
 * signs nobody in, and the code is never shown to be typed.
 */

/**
 * Where the code goes back: a loopback address the app listens on (`http://127.0.0.1:<port>/…`
 * or `http://localhost:<port>/…`), or the extension, by its id.
 */
export type PasskeyHandoffBack = { loopback: string } | { extension: string }

/** What a handoff is for: a sign-in on its own, or the second step of one that waits for it. */
export type PasskeyHandoffFor = 'sign-in' | 'second'

export interface PasskeyHandoffStart {
  /** Shown in the devices list, and named by the page (cleaned by Shiro Cloud). */
  device: string
  /** base64url of the SHA-256 of the verifier the app keeps (32 random bytes in base64url). */
  challenge: string
  for: PasskeyHandoffFor
  /** For `second`: the app's sign-in that waits for its second step. */
  request?: string
  back: PasskeyHandoffBack
}

/**
 * A handoff started: the page to open in the system browser, which lasts 5 minutes. `expired`
 * for `second` when that sign-in no longer waits for its second step.
 */
export type PasskeyHandoff = { id: string; url: string; expiresAt: string } | { state: 'expired' }

/**
 * What the page is told of a handoff: the options to run the passkey with, the app that asked
 * (its name cleaned by Shiro Cloud), and how the code goes back. `expired` when it is over.
 */
export type PasskeyHandoffOptions =
  | {
      options: PasskeyRequestOptions
      device: string
      for: PasskeyHandoffFor
      back: 'loopback' | 'extension'
    }
  | { state: 'expired' }

/**
 * The page's assertion taken: the one-time code and where it goes. `unknown` when Shiro Cloud
 * holds no passkey with that credential id, `expired` when the handoff is over. A passkey that
 * does not verify is 400 `passkey` or `passkey_cloned`.
 */
export type PasskeyHandoffAssert =
  | { state: 'ok'; code: string; back: PasskeyHandoffBack }
  | { state: 'unknown' }
  | { state: 'expired' }

/**
 * The app's session, for a sign-in, or its sign-in finished, for a second step. `expired` when the
 * handoff is over, used or unknown, or the sign-in no longer waits. A code or a verifier that is
 * not the handoff's is 400 `handoff`, and the handoff is then over.
 */
export type PasskeyHandoffFinish =
  { state: 'done'; token: string; account: Account } | { state: 'expired' }

/** What an emailed link leads to, in a browser that did not ask for it: whose sign-in it is. */
export type SignInLink = { state: 'ready'; email: string } | { state: 'expired' }

/** One tool call an agent made, in the writer's list of connected agents (docs/agents/mcp.md 7.2). */
export interface AgentCall {
  tool: string
  /** The tool's action, when it has one: `list`, `set`. */
  action?: string
  ok: boolean
  /** The first line of what went wrong. */
  error?: string
  project?: string
  ms: number
  at: string
}

/**
 * A chat app asking to connect, as Shiro Cloud's authorization endpoint hands it to the web app's
 * connect screen (`#/connect?…`). Sent back as it came: Shiro Cloud checks every field again.
 */
export interface ConnectorRequest {
  client_id: string
  redirect_uri: string
  state: string
  code_challenge: string
  scope: string
}

/** Who is asking to connect, as Shiro Cloud knows it (docs/agents/mcp.md). */
export interface ConnectorInfo {
  /** The name the client registered: its own choice, so shown as a name and nothing more. */
  name: string
  /** A chat app Shiro shows by its mark, told by where it is sent back. Null for any other. */
  brand: 'chatgpt' | 'claude' | null
  /** Where the client is sent back once the writer decides. */
  sentTo: { kind: 'site'; host: string } | { kind: 'computer' } | { kind: 'app'; scheme: string }
  scope: 'shiro' | 'shiro.read'
}

/**
 * How far a connected agent may go with the writer's books (docs/agents/mcp.md principle 2):
 * `edit` (Edits and suggests) changes them as the writer would, History keeping every change, and
 * suggests a change when it chooses to; `suggest` (Suggests only) is offered no tool that changes
 * them, and suggests every change, which waits until the writer applies or rejects it.
 */
export type AgentRole = 'edit' | 'suggest'
export const AGENT_ROLES: readonly AgentRole[] = ['edit', 'suggest']

/** An agent connected to the account over OAuth (Settings › Agents, docs/agents/mcp.md 7.1). */
export interface ConnectedAgent {
  clientId: string
  name: string
  /** What the writer lets it do: edit and suggest (the default), or only suggest. */
  role: AgentRole
  /** The project it works on; the first one when none was chosen. */
  projectId: string | null
  projectTitle?: string
  /** `shiro` reads and writes; `shiro.read` reads only. */
  scope: string
  lastUsed: string | null
  /** The latest calls, newest first. */
  calls: AgentCall[]
}

/** The calls the writer's AI apps have made on their cloud books, and what is left. */
export interface AgentAllowance {
  /** The free account counts by calendar month, a plan by day, both in UTC. */
  period: 'month' | 'day'
  limit: number
  /** Never above the limit: a call refused is not one used. */
  used: number
  left: number
  /** The first instant of the next period. */
  renewsAt: string
}

/** What applying a cloud agent's proposal did (`POST /projects/:id/proposals/:proposal/apply`). */
export interface ProposalApplied {
  applied: number
  stale: number
  refused: string[]
}

/** An agent's report for Shiro's team (the feedback tool), sent from the desktop app. */
export interface AgentFeedbackNew {
  kind: 'missing_tool' | 'bug' | 'confusing' | 'wrong_result'
  message: string
  tool?: string
  client: string
}

/** Which app a crash report comes from: the web app, the phone shell or the desktop app. */
export const CRASH_APPS = ['web', 'phone', 'desktop'] as const
export type CrashApp = (typeof CRASH_APPS)[number]

/**
 * How the fault reached the reporter: an uncaught error, a promise nobody waited on, an error in
 * a view (Vue's handler), or a panic of the desktop shell, kept on disk until the next start.
 */
export const CRASH_KINDS = ['error', 'rejection', 'view', 'panic'] as const
export type CrashKind = (typeof CRASH_KINDS)[number]

/** The longest each part of a crash report may be; the server cuts anything longer. */
export const CRASH_LIMITS = { message: 500, stack: 8000, where: 120 } as const

/**
 * A crash report, sent by an app to Shiro Cloud (`POST /v1/errors`), which passes it on to the
 * error tracking it reports its own errors to. It holds what broke and where in the app, never
 * the writer's text or who they are: the app sends it without the session, takes the home
 * folder out of paths and addresses out of the message, and the server redacts tokens and keys
 * as it does for its own. The web app and the phone send them unless the writer turns them off;
 * the desktop app asks first (Settings › Privacy).
 */
/**
 * A phone that takes push notifications (the iPhone app): its token from the system, and what
 * the writer lets through, the same switches as You › Notifications. Shiro Cloud sends a
 * notification when something in a shared book asks something of the writer (For you: a tag, a
 * reply in their thread, a proposal) or readers leave notes, and forgets the phone when the
 * system says its token no longer holds, when the writer signs out there, or turns them off.
 */
export interface PushDevice {
  /** The token APNs gave this phone, in hex. */
  token: string
  platform: 'ios'
  /** The APNs environment the build talks to: `sandbox` for a build run from Xcode. */
  environment: 'production' | 'sandbox'
  /** The app's language, which the notifications are written in. */
  lang: string
  /** Which of For you's kinds may come: `tags` (tags, replies, notes), `proposals`, `readers`. */
  kinds: ('tags' | 'proposals' | 'readers')[]
}

export interface CrashReport {
  app: CrashApp
  kind: CrashKind
  message: string
  stack?: string
  /** Where in the app: the route's pattern and lens (`/p/:projectId/:lens write`), never an id. */
  where?: string
}

export class CloudError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /**
     * What the refusal carried beside its code and message, when it carried more: a wrong
     * emailed code, for one, says how many tries it has left (`left`). Absent otherwise.
     */
    readonly extra?: Readonly<Record<string, unknown>>,
  ) {
    super(message)
  }
}

/** The fields of a JSON refusal other than its code and message, or nothing when it has none. */
function extraOf(body: Record<string, unknown>): Readonly<Record<string, unknown>> | undefined {
  const rest = Object.fromEntries(
    Object.entries(body).filter(([k]) => k !== 'code' && k !== 'message'),
  )
  return Object.keys(rest).length ? rest : undefined
}

/**
 * Shiro Cloud's answer (403) to an account created with a password that asks for more than its
 * own books and buying before its address is confirmed: sharing, publishing, hosted AI, agents.
 */
export const UNCONFIRMED_CODE = 'unconfirmed'

/**
 * The header a browser's sign-in carries its human check in (Cloudflare Turnstile's token), and
 * Shiro Cloud's answer (403) when the check was missing or failed. Only the web app sends one:
 * Shiro Cloud asks it of the origins it serves the web app on, never of the apps on devices.
 */
export const HUMAN_HEADER = 'x-shiro-human'
export const HUMAN_CODE = 'human'

export interface CloudApiOptions {
  base?: string
  /** The session token, or null when signed out. */
  token?: () => string | null
  fetch?: typeof fetch
  /**
   * Told when Shiro Cloud refuses a call because the account's address is not confirmed yet
   * (403 `unconfirmed`), before the call throws: the app asks for the code.
   */
  onUnconfirmed?: () => void
  /**
   * A fresh human check for a sign-in or an account made here (the web app's Turnstile), or
   * nothing. Each token is good for one call, so it is asked for at each one.
   */
  human?: () => Promise<string | undefined>
}

/** What `waited` gives, or the signal's reason as soon as it is aborted. */
function unlessAborted<T>(waited: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return waited
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason as Error)
    if (signal.aborted) return stop()
    signal.addEventListener('abort', stop, { once: true })
    waited.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

/** A thin, typed client over the API. Throws CloudError for answers that are not 2xx. */
export class CloudApi {
  readonly base: string
  private readonly token: () => string | null
  private readonly doFetch: typeof fetch
  private readonly onUnconfirmed?: () => void
  private readonly human?: () => Promise<string | undefined>

  constructor(o: CloudApiOptions = {}) {
    this.base = (o.base ?? DEFAULT_API).replace(/\/+$/, '')
    this.token = o.token ?? (() => null)
    this.doFetch = o.fetch ?? ((...a) => fetch(...a))
    this.onUnconfirmed = o.onUnconfirmed
    this.human = o.human
  }

  /**
   * A call that can sign in or make an account, with the human check's header when this app
   * has one. Without one it goes out at once, as every other call does. `signal`: given up
   * while the check waits for a click, the call is never sent, and throws at once.
   */
  private async checked<T>(
    method: string,
    path: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    if (!this.human) return this.call<T>(method, path, body)
    const token = await unlessAborted(this.human(), signal)
    return this.call<T>(method, path, body, token ? { [HUMAN_HEADER]: token } : {})
  }

  private async call<T>(
    method: string,
    path: string,
    body?: unknown,
    extra: Record<string, string> = {},
  ): Promise<T> {
    const token = this.token()
    const res = await this.doFetch(`${this.base}/${API_VERSION}${path}`, {
      method,
      headers: {
        ...(body instanceof Uint8Array
          ? { 'content-type': 'application/octet-stream' }
          : body !== undefined
            ? { 'content-type': 'application/json' }
            : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...clientHeaders(),
        ...extra,
      },
      ...(body instanceof Uint8Array
        ? { body: body as BodyInit }
        : body !== undefined
          ? { body: JSON.stringify(body) }
          : {}),
    })
    if (!res.ok) {
      let code = 'error'
      let message = res.statusText
      let extra: Readonly<Record<string, unknown>> | undefined
      try {
        const e = (await res.json()) as {
          code?: string
          message?: string
        }
        code = e.code ?? code
        message = e.message ?? message
        if (e && typeof e === 'object') extra = extraOf(e)
        if (res.status === 403 && code === UNCONFIRMED_CODE) this.onUnconfirmed?.()
      } catch {
        // Not JSON: keep the status text.
      }
      throw new CloudError(res.status, code, message, extra)
    }
    if (res.status === 204) return undefined as T
    const type = res.headers.get('content-type') ?? ''
    if (type.includes('application/json')) return (await res.json()) as T
    return new Uint8Array(await res.arrayBuffer()) as T
  }

  signInProviders() {
    return this.call<SignInProviders>('GET', '/auth/providers')
  }
  startSignIn(s: SignInStart) {
    return this.checked<SignInPending>('POST', '/auth/sign-in', s)
  }
  pollSignIn(request: string) {
    return this.call<SignInPoll>('POST', '/auth/sign-in/poll', { request })
  }
  /**
   * The code from the email, typed in the app that asked: the request says who asked, the code
   * that they read the email. A few wrong codes end the sign-in.
   */
  signInWithCode(request: string, code: string) {
    return this.call<SignInCode>('POST', '/auth/sign-in/code', { request, code })
  }
  /**
   * The browser that asked for a magic link opened it (the web): with the request and the link
   * both, the sign-in is finished and collected in one call. `expired` when the two do not belong
   * together or the sign-in is over.
   */
  claimSignIn(request: string, link: string) {
    return this.call<SignInPoll>('POST', '/auth/sign-in/claim', { request, link })
  }
  /**
   * A magic link opened in a browser that did not ask for it (the web): whose sign-in it is, to
   * show before the person chooses to sign in here. Reading it changes nothing.
   */
  signInLink(link: string) {
    return this.call<SignInLink>('POST', '/auth/sign-in/link', { link })
  }
  /**
   * Signs in the browser that opened the link (the web), not the one that asked: so a sign-in
   * someone else started with this address gives them nothing. The link is spent.
   */
  enterWithLink(link: string, step?: SecondStep) {
    return this.call<SignInCode>('POST', '/auth/sign-in/enter', {
      link,
      ...(step ? secondStepBody(step) : {}),
    })
  }
  /**
   * The second step of a sign-in whose address is proven, for an account with two-step sign-in:
   * a code from the authenticator app, a recovery code, or a passkey, sent by the app that asked.
   */
  signInSecondStep(request: string, step: SecondStep) {
    return this.call<SignInCode>('POST', '/auth/sign-in/second', {
      request,
      ...secondStepBody(step),
    })
  }
  /**
   * Options to take the second step with a passkey: for the sign-in the app asked for
   * (`request`), or the one an emailed link opens here (`link`). `expired` when that sign-in does
   * not wait for its second step. Each call replaces the challenge of the one before.
   */
  secondStepPasskeyOptions(from: { request: string } | { link: string }) {
    return this.call<{ options: PasskeyRequestOptions } | { state: 'expired' }>(
      'POST',
      '/auth/sign-in/second/options',
      'request' in from ? { request: from.request } : { link: from.link },
    )
  }
  /**
   * Options for a passkey sign-in on its own, with no address first: for the button, and for
   * the autofill, which asks again before the challenge runs out (5 minutes).
   */
  passkeySignInOptions() {
    return this.call<{ options: PasskeyRequestOptions }>('POST', '/auth/passkey/options', {})
  }
  /**
   * Signs in with a passkey, the browser's answer to `passkeySignInOptions`. It is never followed
   * by a second step. `passkey` (400) when it does not verify.
   */
  signInWithPasskey(credential: PasskeyAssertion, device: string, locale: Account['locale']) {
    return this.call<PasskeySignIn>('POST', '/auth/passkey', { credential, device, locale })
  }
  /**
   * Starts a passkey handoff to the system browser, for an app that cannot run passkeys itself.
   * `not_set_up` (503) where Shiro Cloud takes no passkeys, `extension` (403) for an extension it
   * does not know, `handoff` (400) for a body it refuses.
   */
  startPasskeyHandoff(s: PasskeyHandoffStart) {
    return this.call<PasskeyHandoff>('POST', '/auth/passkey/handoff', {
      device: s.device,
      challenge: s.challenge,
      for: s.for,
      ...(s.request !== undefined ? { request: s.request } : {}),
      back: s.back,
    })
  }
  /** The web app's page: what the handoff asks for, to name the app and run the passkey. */
  passkeyHandoffOptions(id: string) {
    return this.call<PasskeyHandoffOptions>('POST', '/auth/passkey/handoff/options', { id })
  }
  /** The web app's page: the passkey's answer, for the one-time code that goes back to the app. */
  assertPasskeyHandoff(id: string, credential: PasskeyAssertion) {
    return this.call<PasskeyHandoffAssert>('POST', '/auth/passkey/handoff/assert', {
      id,
      credential,
    })
  }
  /** The app that started the handoff: the code that came back, and the verifier it kept. */
  finishPasskeyHandoff(id: string, code: string, verifier: string) {
    return this.call<PasskeyHandoffFinish>('POST', '/auth/passkey/handoff/finish', {
      id,
      code,
      verifier,
    })
  }
  /** Two-step sign-in for this account: whether it is on, and its recovery codes left. */
  twoStep() {
    return this.call<TwoStepStatus>('GET', '/two-step')
  }
  /**
   * Starts setting up the authenticator app: its secret. Nothing is locked yet. For an account
   * whose two-step sign-in is already on with passkeys alone, the second step goes first: a
   * passkey (its options from `passkeyProofOptions`) or a recovery code.
   */
  setUpTwoStep(step?: SecondStep) {
    return step === undefined
      ? this.call<TwoStepSetup>('POST', '/two-step/setup')
      : this.call<TwoStepSetup>('POST', '/two-step/setup', secondStepBody(step))
  }
  /**
   * Turns it on, with a code from the app set up by `setUpTwoStep`, or with one of the account's
   * passkeys alone (its options from `passkeyProofOptions`) where Shiro Cloud allows it: `not_yet`
   * (409) where it does not, `none` (409) without a passkey, `passkey` (400) for one that does not
   * verify. The answer holds the recovery codes, shown once.
   */
  turnOnTwoStep(step: SecondStep) {
    return this.call<{ codes: string[] }>('POST', '/two-step/on', secondStepBody(step))
  }
  /**
   * Removes the authenticator app from an account whose two-step sign-in stays on with its
   * passkeys, with a code from the app, a recovery code, or a passkey.
   */
  removeAuthenticator(step: SecondStep) {
    return this.call<void>('POST', '/two-step/authenticator/off', secondStepBody(step))
  }
  /**
   * Turns it off, with a code from the app, a recovery code, or a passkey (its options from
   * `passkeyProofOptions`).
   */
  turnOffTwoStep(step: SecondStep) {
    return this.call<void>('POST', '/two-step/off', secondStepBody(step))
  }
  /** New recovery codes, with a code or a passkey, as `turnOffTwoStep`: the old ones stop working. */
  renewRecoveryCodes(step: SecondStep) {
    return this.call<{ codes: string[] }>('POST', '/two-step/recovery', secondStepBody(step))
  }
  /** Keeps two-step sign-in on after support was asked to turn it off. */
  keepTwoStep() {
    return this.call<TwoStepStatus>('POST', '/two-step/keep')
  }
  /**
   * A writer who chose a password (or a review account for the app directories) signs in with it.
   * An app that takes the second step says so (`second`): an account with two-step sign-in then
   * gets a sign-in that waits for it, where it would otherwise be refused (`two_step`).
   */
  signInWithPassword(
    email: string,
    password: string,
    device: string,
    o?: { signal?: AbortSignal },
  ): Promise<{ token: string; account: Account }>
  signInWithPassword(
    email: string,
    password: string,
    device: string,
    o: { second: true; signal?: AbortSignal },
  ): Promise<PasswordSignIn>
  signInWithPassword(
    email: string,
    password: string,
    device: string,
    o?: { second?: true; signal?: AbortSignal },
  ) {
    return this.checked<PasswordSignIn>(
      'POST',
      '/auth/password',
      { email, password, device, ...(o?.second ? { second: true } : {}) },
      o?.signal,
    )
  }
  /**
   * Creates an account with a password and signs in here, without waiting for an email. `exists`
   * (409) when the address has an account and this is not its password; with its password, this
   * signs in.
   */
  signUp(s: SignUp, signal?: AbortSignal) {
    return this.checked<{ token: string; account: Account }>('POST', '/auth/sign-up', s, signal)
  }
  /** The code from the confirmation email, typed in an app signed in to the account. */
  confirmEmail(code: string) {
    return this.call<EmailConfirm>('POST', '/me/email/confirm', { code })
  }
  /** Sends the confirmation email again, with a fresh code. A few a day (429 past that). */
  sendEmailCode() {
    return this.call<void>('POST', '/me/email/code')
  }
  /**
   * Changes the address of an account that is not confirmed yet (a letter mistyped at sign-up)
   * and sends the code there. `exists` (409) when the address has an account.
   */
  changeEmail(email: string) {
    return this.call<Account>('POST', '/me/email', { email })
  }
  /**
   * Sets the signed-in account's password, or changes it: `current` is asked once there is one.
   * passwordStrength must accept the new one. A forgotten password is chosen again by signing in
   * with the email and a new password (`SignInStart.password`). A first password is a lasting way
   * in, so Shiro Cloud may ask a fresh `proof` for it: one of the account's passkeys, the
   * authenticator's code (or a recovery code) when two-step sign-in is on, or a code emailed by
   * `sendPasswordCode` when it is off. `proof` (403) when it is missing or wrong, with `left`
   * for an emailed code. Older servers ask none, and ignore one sent.
   */
  setPassword(password: string, current?: string, proof?: PasskeyProofGiven) {
    return this.call<Account>('POST', '/me/password', {
      password,
      current,
      ...(proof ? { proof } : {}),
    })
  }
  /**
   * Emails a six-digit code that proves it is the writer, to set a first password on an account
   * without two-step sign-in. It works once, for 15 minutes. `two_step` (409) when two-step
   * sign-in is on (the authenticator's code is the proof), `set` (409) when the account already
   * has a password.
   */
  sendPasswordCode() {
    return this.call<void>('POST', '/me/password/email', {})
  }
  signOut() {
    return this.call<void>('POST', '/auth/sign-out')
  }
  me() {
    return this.call<Account>('GET', '/me')
  }
  /**
   * Asks Shiro Cloud to delete the account; `confirm` is its email address, and `shared` says
   * what becomes of each project the writer owns and shares. Every session ends now; the account
   * is erased on `deleteAt` unless the writer signs in before then.
   */
  deleteAccount(confirm: string, shared: SharedProjectChoices = {}) {
    return this.call<{ deleteAt: string }>('POST', '/me/delete', { confirm, shared })
  }
  /** The projects the writer owns and shares, to hand over or erase before deleting the account. */
  deletionShared() {
    return this.call<SharedOwnedProject[]>('GET', '/me/delete/shared')
  }
  updateMe(patch: {
    name?: string
    newsletter?: boolean
    improve?: boolean
    improveTerms?: number
    locale?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
    kindle?: string | null
    shortcuts?: Record<string, string | null>
    editor?: Record<string, string | number | boolean>
    rhythm?: Record<string, string | number | boolean>
    aiSetups?: AccountAiSetups
    penNames?: PenName[]
    shelf?: Shelf
    photo?: PenNamePhoto | null
    onboarding?: Record<string, string | number | boolean>
    whatsNewSeen?: string
    freeAiSaid?: true
    refillSaid?: string
    creditsMail?: boolean
  }) {
    return this.call<Account>('PATCH', '/me', patch)
  }
  /**
   * A photo the account names, by its SHA-256: a pen name's, or the account's own picture. Sent
   * after `updateMe` names it.
   */
  putPenNamePhoto(hash: string, data: Uint8Array) {
    return this.call<void>('PUT', `/me/photos/${hash}`, data)
  }
  penNamePhoto(hash: string) {
    return this.call<Uint8Array>('GET', `/me/photos/${hash}`)
  }
  devices() {
    return this.call<Device[]>('GET', '/devices')
  }
  signOutDevice(id: string) {
    return this.call<void>('DELETE', `/devices/${encodeURIComponent(id)}`)
  }
  /** The account's passkeys, and the proofs adding one accepts. */
  passkeys() {
    return this.call<PasskeyList>('GET', '/passkeys')
  }
  /** Emails a code to prove it is the writer, for an account without two-step sign-in. */
  sendPasskeyCode() {
    return this.call<void>('POST', '/passkeys/email', {})
  }
  /**
   * Options to prove it is the writer with one of their passkeys: to add another, to turn two-step
   * sign-in off, or to make new recovery codes.
   */
  passkeyProofOptions() {
    return this.call<{ options: PasskeyRequestOptions }>('POST', '/passkeys/proof', {})
  }
  /**
   * Options to make a passkey, once the writer proved it is them. Each call replaces the challenge
   * of the one before, and the challenge works once.
   */
  passkeyCreationOptions(proof: PasskeyProofGiven) {
    return this.call<{ options: PasskeyCreationOptions }>(
      'POST',
      '/passkeys/options',
      'proven' in proof ? {} : proof,
    )
  }
  /**
   * Adds the passkey the browser made from `passkeyCreationOptions`. Without a name, Shiro Cloud
   * names it after its provider. The account's address is emailed first: `mail` (503) when it
   * cannot be, and nothing is added.
   */
  addPasskey(credential: PasskeyAttestation, name?: string) {
    return this.call<PasskeyInfo>('POST', '/passkeys', {
      credential,
      ...(name !== undefined ? { name } : {}),
    })
  }
  renamePasskey(id: string, name: string) {
    return this.call<PasskeyInfo>('PATCH', `/passkeys/${encodeURIComponent(id)}`, { name })
  }
  /** Removes a passkey. The devices it signed in stay signed in. */
  removePasskey(id: string) {
    return this.call<void>('DELETE', `/passkeys/${encodeURIComponent(id)}`)
  }
  projects() {
    return this.call<CloudProject[]>('GET', '/projects')
  }
  createProject(p: {
    id?: string
    title: string
    type: ProjectType
    language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
    /** Where the book came from, for Shiro admin; older clients leave it out. */
    origin?: ProjectOrigin
    /**
     * An end-to-end encrypted book: its key wrapped by the account key and its first card, both
     * base64. `title` is then never sent as the book's: pass E2E_TITLE.
     */
    /** A series' own document (docs/series/cloud.md), not a book. */
    kind?: 'series'
    e2e?: true
    key?: string
    card?: string
    /**
     * The id of the account key that wrapped `key` (`accountKeyId`): refused (409
     * `e2e_key_stale`) when the account's keys were replaced on another device.
     */
    keyId?: string
  }) {
    return this.call<CloudProject>('POST', '/projects', p)
  }
  updateProject(
    id: string,
    patch: Partial<Pick<CloudProject, 'title' | 'words' | 'size' | 'penName' | 'card'>> & {
      /** The book joins a series at a place (docs/series/cloud.md 3), or leaves it with null. */
      series?: { id: string; index?: number } | null
    },
  ) {
    return this.call<CloudProject>('PATCH', `/projects/${encodeURIComponent(id)}`, patch)
  }
  /**
   * Searches the writer's cloud projects on the server (docs/search/projects.md 4.4): own and
   * shared, encrypted books skipped. For meaning, the query's vector made on this device and the
   * route it took, compared only with books that allow that route.
   */
  searchProjects(q: ProjectSearchRequest) {
    return this.call<LibraryResult>('POST', '/projects/search', q)
  }
  /** What is left in each cloud project: scenes not final, markers, open comments, Inbox. */
  unfinishedProjects(o: { inbox?: boolean } = {}) {
    return this.call<{ books: BookUnfinished[]; skipped: Skipped[] }>(
      'GET',
      `/projects/unfinished${o.inbox ? '?inbox=1' : ''}`,
    )
  }
  /** To Recently deleted: gone for everyone, kept for the owner to restore (deletedProjects). */
  deleteProject(id: string) {
    return this.call<void>('DELETE', `/projects/${encodeURIComponent(id)}`)
  }
  /** The writer's projects in Recently deleted, the last deleted first. */
  deletedProjects() {
    return this.call<DeletedCloudProject[]>('GET', '/projects/deleted')
  }
  /** Back from Recently deleted, for everyone it was shared with. */
  restoreProject(id: string) {
    return this.call<CloudProject>('POST', `/projects/${encodeURIComponent(id)}/restore`)
  }
  /** Erases a project of Recently deleted now: documents, files and history. */
  eraseProject(id: string) {
    return this.call<void>('DELETE', `/projects/${encodeURIComponent(id)}/forever`)
  }
  putBlob(project: string, hash: string, data: Uint8Array) {
    return this.call<void>('PUT', `/projects/${encodeURIComponent(project)}/blobs/${hash}`, data)
  }

  // End-to-end encrypted books (docs/sync/e2e.md). Everything sent here is already encrypted.

  /** The account key's two wraps, to unlock a device with. CloudError 404 before setup. */
  e2eKeys() {
    return this.call<E2EKeyWraps>('GET', '/e2e/keys')
  }
  /**
   * Stores the wraps: the first time (`version` 1), or a replacement, which needs the proof an
   * unlocked device makes (`accountProof`, with the salt Shiro Cloud gave) and the version after
   * the one it replaces. Each brings the verifier of the next proof and its new salt.
   *
   * `books` replaces the account key itself: every encrypted book of the account, Recently
   * deleted ones too, with its key wrapped by the new account key, all taken at once or none
   * (409 `e2e_books` when one is missing).
   */
  putE2EKeys(k: {
    version: number
    passphrase: string
    recovery: string
    verifier: string
    proofSalt?: string
    keyId?: string
    proof?: string
    books?: Record<string, string>
  }) {
    return this.call<E2EKeyWraps>('PUT', '/e2e/keys', k)
  }
  /** The book keys of every encrypted book of the account, Recently deleted ones too: to wrap again. */
  e2eBookKeys() {
    return this.call<{ books: { id: string; key: string }[] }>('GET', '/e2e/books')
  }
  /** An encrypted file, by its storage id (`storageId`), sealed with `sealFile`. */
  putE2EFile(project: string, id: string, body: Uint8Array) {
    return this.call<void>('PUT', `/projects/${encodeURIComponent(project)}/e2e/files/${id}`, body)
  }
  getE2EFile(project: string, id: string) {
    return this.call<Uint8Array>('GET', `/projects/${encodeURIComponent(project)}/e2e/files/${id}`)
  }
  /**
   * Tells Shiro Cloud which stored files the book still uses, as of update `seq` of its log;
   * answers those it lacks. CloudError 409 `e2e_stale` when the device is behind the log.
   */
  putE2ERefs(project: string, seq: number, ids: string[]) {
    return this.call<E2ERefsAnswer>('PUT', `/projects/${encodeURIComponent(project)}/e2e/refs`, {
      seq,
      ids,
    })
  }
  /** A document's restore points, newest first: when, what kind and how big, never what. */
  e2eCheckpoints(project: string, doc = project) {
    return this.call<E2ECheckpoint[]>(
      'GET',
      `/projects/${encodeURIComponent(project)}/e2e/checkpoints?doc=${encodeURIComponent(doc)}`,
    )
  }
  /** Uploads a whole encrypted document (`sealCheckpoint`), valid up to update `upto`. */
  putE2ECheckpoint(project: string, c: E2ECheckpointNew, body: Uint8Array) {
    return this.call<E2ECheckpoint>(
      'PUT',
      `/projects/${encodeURIComponent(project)}/e2e/checkpoints`,
      packCheckpoint(c, body),
    )
  }
  getE2ECheckpoint(project: string, id: string) {
    return this.call<Uint8Array>(
      'GET',
      `/projects/${encodeURIComponent(project)}/e2e/checkpoints/${encodeURIComponent(id)}`,
    )
  }
  billing() {
    return this.call<Billing>('GET', '/billing')
  }
  /**
   * A Stripe Checkout page for a plan; open it in the browser. The currency is a wish: once the
   * writer paid in one, Shiro keeps using it.
   */
  checkout(plan: PaidPlan, interval: BillingInterval, currency?: Currency) {
    return this.call<{ url: string; id?: string }>('POST', '/billing/checkout', {
      plan,
      interval,
      currency,
    })
  }
  /** The account's welcome offer, or null when there is none (`WelcomeOffer`). */
  welcome() {
    return this.call<{ offer: WelcomeOffer | null }>('GET', '/me/welcome')
  }
  /** Checkout for the welcome offer: a year of `plan`, while the offer is open. */
  welcomeCheckout(plan: PaidPlan, currency?: Currency) {
    return this.call<{ url: string; id?: string }>('POST', '/me/welcome/checkout', {
      plan,
      currency,
    })
  }
  /** A pack, or any whole amount in minor units between the smallest and largest pack. */
  buyCredits(what: CreditPack | { amount: number }, currency?: Currency) {
    const body = typeof what === 'string' ? { pack: what } : { amount: what.amount }
    return this.call<{ url: string; id?: string }>('POST', '/billing/credits', {
      ...body,
      currency,
    })
  }
  /**
   * Back from Checkout: Shiro Cloud reads the session from Stripe and counts a paid plan or
   * credits at once, without waiting for Stripe's webhook. `paid` once the payment went through.
   */
  confirmCheckout(session: string) {
    return this.call<{ paid: boolean }>('POST', '/billing/confirm', { session })
  }
  /** Checkout for a gift subscription; the code comes once the payment succeeds. */
  buyGift(gift: GiftNew) {
    return this.call<{ url: string }>('POST', '/gifts', gift)
  }
  /** The gifts the writer bought, newest first. */
  gifts() {
    return this.call<{ gifts: Gift[] }>('GET', '/gifts')
  }
  /** Redeems a gift code on this account, which must have no plan of its own yet. */
  redeemGift(code: string) {
    return this.call<Billing>('POST', '/gifts/redeem', { code })
  }
  /** A Stripe plan moved to another: Stripe's portal, on confirming that switch. */
  switchPlan(plan: PaidPlan, interval: BillingInterval) {
    return this.call<{ url: string }>('POST', '/billing/switch', { plan, interval })
  }
  /**
   * Asks Shiro Cloud to decide the free AI allowance now, not at the first call: `ready` when the
   * account has it, so the app can say so without promising what the checks may hold back.
   */
  freeReady() {
    return this.call<{ ready: boolean }>('POST', '/ai/free')
  }
  /** Stripe's Customer Portal: plan changes, cards and invoices. */
  portal() {
    return this.call<{ url: string }>('POST', '/billing/portal')
  }
  /**
   * Cancels the plan for the end of its paid period (`end`), or keeps it renewing again. Answers
   * the billing state, with `cancelAt` set or cleared.
   */
  endPlan(end: boolean) {
    return this.call<Billing>('POST', '/billing/cancel', { end })
  }
  /** Stripe's page for the card on file, to fix a declined renewal. */
  updateCard() {
    return this.call<{ url: string }>('POST', '/billing/card')
  }
  /** Every payment and refund on the account, newest first. */
  purchases() {
    return this.call<{ purchases: Purchase[] }>('GET', '/billing/purchases')
  }
  /** Stripe's receipt or invoice page for one purchase; open it in the browser. */
  receipt(id: string) {
    return this.call<{ url: string }>('GET', `/billing/receipt/${encodeURIComponent(id)}`)
  }
  /** Whether this account can buy a plan in the iOS app, and the token its purchases carry. */
  appStore() {
    return this.call<AppStoreOffer>('GET', '/billing/app-store')
  }
  /**
   * Hands Shiro Cloud what StoreKit signed (a purchase, a renewal, what Restore found). It checks
   * Apple's signature itself and answers what became of each. Safe to send twice.
   */
  claimAppStore(transactions: string[]) {
    const body: AppStoreClaim = { transactions }
    return this.call<AppStoreClaimed>('POST', '/billing/app-store/transactions', body)
  }
  /** The AI history, newest first; pass `next` from a page to read the one after it. */
  aiCalls(before?: string) {
    const q = before ? `?before=${encodeURIComponent(before)}` : ''
    return this.call<{ calls: AiCall[]; next: string | null }>('GET', `/ai/calls${q}`)
  }
  /** The last `AI_CALL_DAYS` days of the AI history, a line per day and place, in time zone `tz`. */
  aiCallDays(tz: string) {
    return this.call<{ days: AiCallDay[] }>('GET', `/ai/calls/days?tz=${encodeURIComponent(tz)}`)
  }
  /** Calls this device made on the writer's own keys, so every device lists them. */
  reportAiCalls(calls: AiCallReport[]) {
    return this.call<{ added: number }>('POST', '/ai/calls', { calls })
  }
  createReview(link: ReviewLinkNew) {
    return this.call<ReviewLink>('POST', '/reviews', link)
  }
  /** An image of a review link's chapters, by the SHA-256 its image blocks name. */
  putReviewImage(id: string, hash: string, data: Uint8Array) {
    return this.call<void>('PUT', `/reviews/${encodeURIComponent(id)}/images/${hash}`, data)
  }
  /** The writer's review links: for one project, under one pen name, or all. */
  reviews(project?: string, penName?: string) {
    const q = new URLSearchParams()
    if (project) q.set('project', project)
    if (penName) q.set('penName', penName)
    const qs = q.toString()
    return this.call<ReviewLink[]>('GET', `/reviews${qs ? `?${qs}` : ''}`)
  }
  revokeReview(id: string) {
    return this.call<void>('DELETE', `/reviews/${encodeURIComponent(id)}`)
  }
  /** The pen name's author page (docs/reader-delivery), or a 404 CloudError when it has none. */
  authorPage(penName: string) {
    return this.call<AuthorPage>('GET', `/pennames/${encodeURIComponent(penName)}/page`)
  }
  /** Publishes or updates the page; its answer lists the images still to send. */
  publishAuthorPage(penName: string, page: AuthorPageNew) {
    return this.call<AuthorPage>('PUT', `/pennames/${encodeURIComponent(penName)}/page`, page)
  }
  /** A cover or the photo the page names, by its SHA-256. */
  putAuthorPageImage(penName: string, hash: string, data: Uint8Array) {
    return this.call<void>(
      'PUT',
      `/pennames/${encodeURIComponent(penName)}/page/images/${hash}`,
      data,
    )
  }
  takeDownAuthorPage(penName: string) {
    return this.call<void>('DELETE', `/pennames/${encodeURIComponent(penName)}/page`)
  }
  /** Whether an address is free for this pen name's page. */
  authorPageAddress(address: string, penName: string) {
    return this.call<{ free: boolean }>(
      'GET',
      `/pages/address?a=${encodeURIComponent(address)}&penName=${encodeURIComponent(penName)}`,
    )
  }
  /** In parts: readers see the first `upTo` chapters from now. */
  releaseReview(id: string, upTo: number) {
    return this.call<ReviewLink>('POST', `/reviews/${encodeURIComponent(id)}/release`, { upTo })
  }
  /** A new version of the chapters; comments stay, anchored by their quote. */
  replaceReviewChapters(id: string, chapters: ReviewChapter[]) {
    return this.call<ReviewLink>('PUT', `/reviews/${encodeURIComponent(id)}/chapters`, {
      chapters,
    })
  }
  updateReview(id: string, patch: ReviewLinkPatch) {
    return this.call<ReviewLink>('PATCH', `/reviews/${encodeURIComponent(id)}`, patch)
  }
  /** The reader lists of the writer's pen names, or of one (step 4). */
  penReaders(penName?: string) {
    return this.call<PenReader[]>(
      'GET',
      `/readers${penName ? `?penName=${encodeURIComponent(penName)}` : ''}`,
    )
  }
  /** Deletes a reader, at their request. */
  deleteReader(id: string) {
    return this.call<void>('DELETE', `/readers/${encodeURIComponent(id)}`)
  }
  setReaderGroups(id: string, groups: string[]) {
    return this.call<PenReader>('PATCH', `/readers/${encodeURIComponent(id)}`, { groups })
  }
  readerQuestions() {
    return this.call<ReaderQuestion[]>('GET', '/readers/questions')
  }
  /** Forwards a reader's question to Shiro's support, with the copy's details. */
  askShiroAbout(question: string) {
    return this.call<void>('POST', `/readers/questions/${encodeURIComponent(question)}/help`)
  }
  mailingConnection(penName: string) {
    return this.call<MailingConnection | null>(
      'GET',
      `/pennames/${encodeURIComponent(penName)}/mailing`,
    )
  }
  /** Saves the connection once the tool answers to the key. */
  connectMailing(penName: string, c: MailingConnectionNew) {
    return this.call<MailingConnection>(
      'PUT',
      `/pennames/${encodeURIComponent(penName)}/mailing`,
      c,
    )
  }
  testMailing(penName: string) {
    return this.call<{ ok: boolean }>(
      'POST',
      `/pennames/${encodeURIComponent(penName)}/mailing/test`,
    )
  }
  disconnectMailing(penName: string) {
    return this.call<void>('DELETE', `/pennames/${encodeURIComponent(penName)}/mailing`)
  }
  /** A copy's EPUB or PDF, checked by the server. */
  putReviewFile(id: string, kind: CopyFileKind, data: Uint8Array) {
    return this.call<ReviewLink>('PUT', `/reviews/${encodeURIComponent(id)}/files/${kind}`, data)
  }
  /** Makes a link per reader, and emails those with an address. */
  inviteReaders(id: string, readers: ReviewReaderNew[]) {
    return this.call<ReviewReader[]>('POST', `/reviews/${encodeURIComponent(id)}/readers`, {
      readers,
    })
  }
  reviewReaders(id: string) {
    return this.call<ReviewReader[]>('GET', `/reviews/${encodeURIComponent(id)}/readers`)
  }
  revokeReader(id: string, reader: string) {
    return this.call<void>(
      'DELETE',
      `/reviews/${encodeURIComponent(id)}/readers/${encodeURIComponent(reader)}`,
    )
  }
  /** Reviewers' comments on a link, after `since` (ISO) when given. */
  reviewComments(id: string, since?: string) {
    return this.call<ReviewComment[]>(
      'GET',
      `/reviews/${encodeURIComponent(id)}/comments${since ? `?since=${encodeURIComponent(since)}` : ''}`,
    )
  }
  /** Earlier versions of one scene of a cloud project, newest first. */
  history(project: string, doc: string) {
    return this.call<HistoryVersion[]>(
      'GET',
      `/projects/${encodeURIComponent(project)}/history?doc=${encodeURIComponent(doc)}`,
    )
  }
  /** One version's whole file, front matter included, and the files its text pointed to. */
  historyText(project: string, version: string) {
    return this.call<{ text: string; images?: Record<string, BlobRef> }>(
      'GET',
      `/projects/${encodeURIComponent(project)}/history/${encodeURIComponent(version)}`,
    )
  }
  /** The days the owner can bring the whole project back to, newest first. */
  projectSnapshots(project: string) {
    return this.call<ProjectSnapshot[]>('GET', `/projects/${encodeURIComponent(project)}/snapshots`)
  }
  /**
   * Brings the whole project back as it was in a snapshot, as a change every device receives;
   * what was added since goes to the trash. Owner only.
   */
  restoreProjectSnapshot(project: string, snapshot: string) {
    return this.call<{ written: number; setBack: number; files: number; trashed: number }>(
      'POST',
      `/projects/${encodeURIComponent(project)}/snapshots/${encodeURIComponent(snapshot)}/restore`,
    )
  }
  /** Where each path's file is: the hash it last had there, and whether it is still kept. */
  resolveFiles(project: string, paths: string[]) {
    return this.call<Record<string, FileResolution | null>>(
      'POST',
      `/projects/${encodeURIComponent(project)}/blobs/resolve`,
      { paths },
    )
  }
  /** Brings files back from quarantine for a restore; answers which are kept. */
  keepFiles(project: string, hashes: string[]) {
    return this.call<Record<string, boolean>>(
      'POST',
      `/projects/${encodeURIComponent(project)}/blobs/keep`,
      { hashes },
    )
  }
  /** Emails an EPUB to the writer's Kindle address. */
  sendToKindle(epub: Uint8Array, name: string) {
    return this.call<{ to: string }>('POST', `/kindle?name=${encodeURIComponent(name)}`, epub)
  }
  /** The owner and co-authors of a cloud project, and the invites not yet answered. */
  /** Who is asking to connect (the web app's connect screen). Needs no sign-in. */
  connector(q: ConnectorRequest) {
    const p = new URLSearchParams({
      client_id: q.client_id,
      redirect_uri: q.redirect_uri,
      scope: q.scope,
    })
    return this.call<ConnectorInfo>('GET', `/oauth/client?${p}`)
  }
  /**
   * The writer's answer to a chat app, from the web app with its own session: the address to send
   * the window back to, with a code for the client or its refusal.
   */
  answerConnector(q: ConnectorRequest, decision: 'allow' | 'deny') {
    return this.call<{ redirect: string }>('POST', '/oauth/consent', { ...q, decision })
  }
  /** The agents connected to the account, with their latest calls. */
  agents() {
    return this.call<ConnectedAgent[]>('GET', '/agents')
  }
  /** The calls those agents have made this month or today, and what is left. */
  agentAllowance() {
    return this.call<AgentAllowance>('GET', '/agents/allowance')
  }
  setAgent(clientId: string, patch: { projectId?: string | null; role?: AgentRole }) {
    return this.call<ConnectedAgent>('PATCH', `/agents/${encodeURIComponent(clientId)}`, patch)
  }
  /** Signs an agent out everywhere and forgets its grant. */
  disconnectAgent(clientId: string) {
    return this.call<void>('DELETE', `/agents/${encodeURIComponent(clientId)}`)
  }
  /** Applies a cloud agent's proposal, all of it or one op, where its host lives. */
  applyProposal(project: string, proposal: string, op?: number) {
    return this.call<ProposalApplied>(
      'POST',
      `/projects/${encodeURIComponent(project)}/proposals/${encodeURIComponent(proposal)}/apply`,
      op === undefined ? {} : { op },
    )
  }
  /**
   * A crash report (CrashReport), sent without the session even when the writer is signed in:
   * the report is about the app, not about them. Never throws; a report that cannot leave is lost.
   */
  async reportCrash(report: CrashReport): Promise<boolean> {
    try {
      const res = await this.doFetch(`${this.base}/${API_VERSION}/errors`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...clientHeaders() },
        body: JSON.stringify(report),
        keepalive: true,
      })
      return res.ok
    } catch {
      return false
    }
  }
  /** Lets this phone take push notifications, or changes what it takes (PushDevice). */
  setPushDevice(device: PushDevice) {
    return this.call<void>('PUT', '/devices/push', device)
  }
  /** This phone takes no more push notifications. */
  removePushDevice(token: string) {
    return this.call<void>('DELETE', `/devices/push/${encodeURIComponent(token)}`)
  }
  /** An agent's report from the desktop app's local server, for Shiro's team. */
  agentFeedback(report: AgentFeedbackNew) {
    return this.call<{ id: string }>('POST', '/agents/feedback', report)
  }
  members(project: string) {
    return this.call<{ members: ProjectMember[]; invites: ProjectInvite[] }>(
      'GET',
      `/projects/${encodeURIComponent(project)}/members`,
    )
  }
  /** A member's picture, by the hash the members list gives. */
  memberPhoto(project: string, member: string, hash: string) {
    return this.call<Uint8Array>(
      'GET',
      `/projects/${encodeURIComponent(project)}/members/${encodeURIComponent(member)}/photo/${hash}`,
    )
  }
  /** Invites someone with a role; inviting the same address again resends it with this role. */
  invite(project: string, email: string, role: RoleChange = { role: 'coauthor' }) {
    return this.call<ProjectInvite>('POST', `/projects/${encodeURIComponent(project)}/invites`, {
      email,
      ...role,
    })
  }
  /** The owner changes someone's role, for the book or per chapter. */
  setRole(project: string, member: string, role: RoleChange) {
    return this.call<ProjectMember>(
      'PATCH',
      `/projects/${encodeURIComponent(project)}/members/${encodeURIComponent(member)}`,
      role,
    )
  }
  /** The owner changes the role a pending invite offers. */
  setInviteRole(project: string, invite: string, role: RoleChange) {
    return this.call<ProjectInvite>(
      'PATCH',
      `/projects/${encodeURIComponent(project)}/invites/${encodeURIComponent(invite)}`,
      role,
    )
  }
  revokeInvite(project: string, invite: string) {
    return this.call<void>(
      'DELETE',
      `/projects/${encodeURIComponent(project)}/invites/${encodeURIComponent(invite)}`,
    )
  }
  /** The owner removes a co-author; a co-author passes their own id to leave. */
  removeMember(project: string, member: string) {
    return this.call<void>(
      'DELETE',
      `/projects/${encodeURIComponent(project)}/members/${encodeURIComponent(member)}`,
    )
  }
  /** Invites for the signed-in writer's address. */
  invites() {
    return this.call<InviteForMe[]>('GET', '/invites')
  }
  acceptInvite(id: string) {
    return this.call<CloudProject>('POST', `/invites/${encodeURIComponent(id)}/accept`)
  }
  declineInvite(id: string) {
    return this.call<void>('POST', `/invites/${encodeURIComponent(id)}/decline`)
  }
  /** The people the writer blocked, latest first. */
  blocks() {
    return this.call<BlockedPerson[]>('GET', '/blocks')
  }
  /** Blocks someone. They are not told, and leave the projects the writer owns. */
  block(who: BlockWho) {
    return this.call<BlockedPerson>('POST', '/blocks', who)
  }
  unblock(id: string) {
    return this.call<void>('DELETE', `/blocks/${encodeURIComponent(id)}`)
  }
  webhooks() {
    return this.call<Webhook[]>('GET', '/webhooks')
  }
  /** The secret comes back only here; keep it to check each request's signature. */
  createWebhook(w: WebhookNew) {
    return this.call<{ webhook: Webhook; secret: string }>('POST', '/webhooks', w)
  }
  updateWebhook(id: string, patch: Partial<WebhookNew> & { active?: boolean }) {
    return this.call<Webhook>('PATCH', `/webhooks/${encodeURIComponent(id)}`, patch)
  }
  deleteWebhook(id: string) {
    return this.call<void>('DELETE', `/webhooks/${encodeURIComponent(id)}`)
  }
  /** Sends a `ping` event now and says how the URL answered. */
  testWebhook(id: string) {
    return this.call<{ status: number | null; ok: boolean }>(
      'POST',
      `/webhooks/${encodeURIComponent(id)}/test`,
    )
  }
  /** Tells Cloud a compile of a cloud project finished, for the `compile.finished` webhook. */
  compiled(project: string, c: CompileFinished) {
    return this.call<void>('POST', `/projects/${encodeURIComponent(project)}/events`, {
      type: 'compile.finished',
      data: c,
    })
  }
  /** The account library: the writer's own skills and those they installed. */
  skills() {
    return this.call<LibrarySkill[]>('GET', '/skills')
  }
  createSkill(s: LibrarySkillInput) {
    return this.call<LibrarySkill>('POST', '/skills', s)
  }
  updateSkill(id: string, s: LibrarySkillInput) {
    return this.call<LibrarySkill>('PUT', `/skills/${encodeURIComponent(id)}`, s)
  }
  deleteSkill(id: string) {
    return this.call<void>('DELETE', `/skills/${encodeURIComponent(id)}`)
  }
  /** The account library's plugins. */
  plugins() {
    return this.call<LibraryPlugin[]>('GET', '/plugins')
  }
  savePlugin(p: LibraryPluginInput) {
    return this.call<LibraryPlugin>('PUT', '/plugins', p)
  }
  setPlugin(
    id: string,
    patch: {
      enabled?: boolean
      offIn?: string[]
      cap?: number | null
      usage?: { month: string; credits: number }
    },
  ) {
    return this.call<LibraryPlugin>('PATCH', `/plugins/${encodeURIComponent(id)}`, patch)
  }
  deletePlugin(id: string) {
    return this.call<void>('DELETE', `/plugins/${encodeURIComponent(id)}`)
  }
  /** Submits a library plugin to the gallery; checks decide whether a person reviews it first. */
  submitPlugin(id: string) {
    return this.call<GallerySubmitted>('POST', '/gallery/plugins', { plugin: id })
  }
  /** The writer's templates shared by link (docs/templates/README.md, “Sharing by link”). */
  templateShares() {
    return this.call<TemplateShareLink[]>('GET', '/template-shares')
  }
  /** Shares a template's plugin by link: an unlisted listing, after the gallery's checks. */
  shareTemplate(p: LibraryPluginInput) {
    return this.call<TemplateShareLink>('POST', '/template-shares', p)
  }
  /** A new version of a shared template, at the same link; only its sharer may. */
  updateTemplateShare(token: string, p: LibraryPluginInput) {
    return this.call<TemplateShareLink>('PUT', `/template-shares/${encodeURIComponent(token)}`, p)
  }
  /** Stop sharing: the listing goes, and the link finds nothing. */
  stopTemplateShare(token: string) {
    return this.call<void>('DELETE', `/template-shares/${encodeURIComponent(token)}`)
  }
  /** A shared template by its link's token, with no account: its preview and its plugin. */
  templateShare(token: string) {
    return this.call<TemplateSharePreview>(
      'GET',
      `/public/template-shares/${encodeURIComponent(token)}`,
    )
  }
  /**
   * Installs a plugin listing into the library. A plugin of the writer's own with its id is
   * replaced only with `replace`: otherwise Shiro Cloud answers 409 `exists`, for the app to ask.
   */
  installPlugin(id: string, o: { replace?: boolean } = {}) {
    return this.call<{ listing: SkillListingDetail; plugin: LibraryPlugin }>(
      'POST',
      `/gallery/${encodeURIComponent(id)}/install-plugin`,
      o.replace ? { replace: true } : {},
    )
  }
  /**
   * Shares an export style in the gallery. Its fonts must come from Shiro's library (an imported
   * font's licence is the writer's); its heading image stays in the book.
   */
  submitStyle(style: ExportStyle, description: string) {
    return this.call<GallerySubmitted>('POST', '/gallery/styles', { style, description })
  }
  /** A style listing, to save into the book or the series. */
  installStyle(id: string) {
    return this.call<{ listing: SkillListingDetail; style: ExportStyle }>(
      'POST',
      `/gallery/${encodeURIComponent(id)}/install-style`,
      {},
    )
  }
  /** Live listings: official and community. */
  gallery(q: GallerySearch = {}) {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(q)) if (v) p.set(k, String(v))
    const qs = p.toString()
    return this.call<SkillListing[]>('GET', `/gallery${qs ? `?${qs}` : ''}`)
  }
  listing(id: string) {
    return this.call<SkillListingDetail>('GET', `/gallery/${encodeURIComponent(id)}`)
  }
  /** The writer's own submissions, whatever their status. */
  mySubmissions() {
    return this.call<SkillListing[]>('GET', '/gallery/mine')
  }
  /** Submits a snapshot of a library skill; the library copy stays private. */
  submitSkill(skill: string) {
    return this.call<GallerySubmitted>('POST', '/gallery', { skill })
  }
  /** Installs a listing into the writer's library; the copy comes back. */
  installSkill(id: string) {
    return this.call<{ listing: SkillListingDetail; skill: LibrarySkill }>(
      'POST',
      `/gallery/${encodeURIComponent(id)}/install`,
      {},
    )
  }
  /** The newest version of installed listings, for updates. */
  listingVersions(ids: string[]) {
    return this.call<ListingVersion[]>('POST', '/gallery/versions', { ids })
  }
  /** Every published version of a listing, newest first, with its changelog. */
  listingHistory(id: string) {
    return this.call<ListingHistoryEntry[]>('GET', `/gallery/${encodeURIComponent(id)}/history`)
  }
  reportSkill(id: string, reason: GalleryReportReason, text: string) {
    return this.call<void>('POST', `/gallery/${encodeURIComponent(id)}/report`, { reason, text })
  }
  /** Admins: listings by status, pending first. */
  reviewQueue(status: ListingStatus = 'pending') {
    return this.call<SkillListingDetail[]>('GET', `/admin/gallery?status=${status}`)
  }
  /** `harm` with remove: the listing did harm, and installed copies turn off everywhere. */
  review(id: string, action: ReviewAction, note?: string, harm?: boolean) {
    return this.call<SkillListing>('POST', `/admin/gallery/${encodeURIComponent(id)}`, {
      action,
      ...(note ? { note } : {}),
      ...(harm ? { harm: true } : {}),
    })
  }
  /** Admins publish an official skill directly. */
  publishOfficial(s: LibrarySkillInput) {
    return this.call<GallerySubmitted>('POST', '/admin/gallery', s)
  }
  /**
   * Live listings of every type, with no account (Extras, once the writer asks for what is
   * online). Installing a plugin, skill or style still needs an account.
   */
  publicGallery(q: Omit<GallerySearch, 'kind' | 'tier'> = {}) {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(q)) if (v) p.set(k, String(v))
    const qs = p.toString()
    return this.call<SkillListing[]>('GET', `/public/gallery${qs ? `?${qs}` : ''}`)
  }
  /** Focus collections in the gallery; no account needed. */
  focusCollections() {
    return this.call<SkillListing[]>('GET', '/public/gallery?type=collection')
  }
  /** A live collection listing with its collection.json and files, to install; no account needed. */
  focusCollection(id: string) {
    return this.call<GalleryCollection>(
      'GET',
      `/public/gallery/${encodeURIComponent(id)}/collection`,
    )
  }
  /** Where one of a published collection's files is, by its sha256. */
  focusFileUrl(sha256: string) {
    return `${this.base}/${API_VERSION}/public/focus/files/${sha256}`
  }
  /** What Shiro Cloud runs: each task's model, the hosted models, the free ones; no account needed. */
  aiLineup() {
    return this.call<unknown>('GET', '/public/ai/lineup')
  }
  /** Shiro's live products, with their listing and prices; no account needed. */
  catalogue() {
    return this.call<CatalogueItem[]>('GET', '/public/catalogue')
  }
  /** The products the signed-in writer holds and that were not refunded. */
  entitlements() {
    return this.call<{ entitlements: Entitlement[] }>('GET', '/me/entitlements')
  }
  /** A one-time Stripe Checkout page for a product; open it in the browser. */
  checkoutItem(sku: string, currency?: Currency) {
    return this.call<{ url: string }>('POST', `/catalogue/${encodeURIComponent(sku)}/checkout`, {
      currency,
    })
  }
  /** One of a paid nook's files, for a writer who holds it; never cached by a CDN. */
  ownedFocusFile(sha256: string) {
    return this.call<Uint8Array>('GET', `/focus/files/${sha256}`)
  }
  /** The decks the signed-in writer holds, each with its latest pack. */
  myDecks() {
    return this.call<{ decks: DeckPack[] }>('GET', '/me/decks')
  }
  /** A file of a deck the writer holds (a card face, the workbook); never cached by a CDN. */
  deckFile(sha256: string) {
    return this.call<Uint8Array>('GET', `/decks/files/${sha256}`)
  }
  /**
   * Adds a deck with the code printed in its box. 404 `code` when no such code, 409 `used` when
   * another account used it, 409 `owned` when the writer already holds the deck, 409 `not_live`
   * while the deck is not out yet, 429 `too_many` after too many wrong codes, 403 `unconfirmed`
   * before the account's email is confirmed. The code is kept for `owned` and `not_live`.
   */
  redeemDeck(code: string) {
    return this.call<{ deck: DeckPack }>('POST', '/decks/redeem', { code })
  }
  /** A deck on sale, with its prices; no account needed. 404 `not_for_sale` otherwise. */
  deckOffer(id: string) {
    return this.call<{ offer: DeckOffer }>('GET', `/public/decks/${encodeURIComponent(id)}`)
  }
  /**
   * A one-time Stripe Checkout page for a deck; open it in the browser. Paid, the deck is on the
   * writer's shelf. 409 `owned` when the writer holds it, 400 `not_for_sale`.
   */
  checkoutDeck(id: string, currency?: Currency) {
    return this.call<{ url: string; id?: string }>(
      'POST',
      `/decks/${encodeURIComponent(id)}/checkout`,
      { currency },
    )
  }
  /**
   * The welcome gift (docs/decks.md, "The Practice Deck"): the starter deck, given once the
   * account's welcome checklist is done (`checklistComplete` in onboarding.ts, read from what the
   * account keeps). Asking again returns the deck held. 409 `unfinished` while lines are open,
   * 409 `not_live` while the deck is not out yet, 404 `not_found` on a server without it.
   */
  claimWelcomeDeck() {
    return this.call<{ deck: DeckPack }>('POST', '/me/decks/welcome', {})
  }
  /** Admins: stores one of a deck's files before publishing its pack. */
  putDeckFile(sha256: string, data: Uint8Array) {
    return this.call<void>('PUT', `/admin/decks/files/${sha256}`, data)
  }
  /** Admins: publishes a deck's pack once its files are stored; makes its product if new. */
  publishDeck(pack: DeckPack, status?: ProductStatus) {
    return this.call<{ deck: DeckPack }>('PUT', `/admin/decks/${encodeURIComponent(pack.id)}`, {
      pack,
      status,
    })
  }
  /** Every live course, each with whether the signed-in writer holds it and where they stopped. */
  myCourses() {
    return this.call<{ courses: CourseListing[] }>('GET', '/me/courses')
  }
  /** A course's poster (any live course) or a lesson's poster; never cached by a CDN. */
  courseFile(sha256: string) {
    return this.call<Uint8Array>('GET', `/courses/files/${sha256}`)
  }
  /**
   * A short-lived address a lesson's video streams from (Range requests answered): a lesson of a
   * course the writer holds, or any live course's trailer.
   */
  courseStream(sha256: string) {
    return this.call<{ url: string; expiresAt: string }>('POST', `/courses/files/${sha256}/stream`)
  }
  /** Keeps where the writer stopped in a lesson of a course they hold. */
  saveCourseProgress(id: string, lesson: string, at: number, done: boolean) {
    return this.call<{ progress: CourseProgress }>(
      'PUT',
      `/me/courses/${encodeURIComponent(id)}/progress`,
      { lesson, at, done },
    )
  }
  /** A one-time Stripe Checkout for a course sold on its own; open it in the browser. */
  checkoutCourse(id: string, currency?: Currency) {
    return this.call<{ url: string }>('POST', `/courses/${encodeURIComponent(id)}/checkout`, {
      currency,
    })
  }
  /** Admins: publishes a course once its files are stored (with the deck file route). */
  publishCourse(pack: CoursePack, status?: ProductStatus) {
    return this.call<{ course: CoursePack }>(
      'PUT',
      `/admin/courses/${encodeURIComponent(pack.id)}`,
      { pack, status },
    )
  }
  /** Admins: makes codes for a deck's boxes, each good for one account. */
  makeDeckCodes(sku: string, count: number) {
    return this.call<{ codes: string[] }>('POST', `/admin/decks/${encodeURIComponent(sku)}/codes`, {
      count,
    })
  }
  /** Counts an install, for a signed-in writer. */
  countFocusInstall(id: string) {
    return this.call<void>('POST', `/gallery/${encodeURIComponent(id)}/install-collection`)
  }
  /** Admins: stores one of a collection's files before publishing it. */
  putFocusFile(sha256: string, data: Uint8Array) {
    return this.call<void>('PUT', `/admin/focus/files/${sha256}`, data)
  }
  /** A writer stores one of their collection's files before sharing it. */
  putCollectionFile(sha256: string, data: Uint8Array) {
    return this.call<void>('PUT', `/gallery/focus/files/${sha256}`, data)
  }
  /**
   * A writer shares a collection, once each of its files is stored: live after the checks, or
   * waiting for a person when it has an animated page.
   */
  shareCollection(collection: unknown, files: CollectionFiles) {
    return this.call<GallerySubmitted>('POST', '/gallery/collections', { collection, files })
  }
  /** Admins publish an official collection, once each of its files is stored. */
  publishCollection(collection: unknown, files: CollectionFiles) {
    return this.call<GallerySubmitted>('POST', '/admin/gallery', { collection, files })
  }
  /**
   * A web page, or a file it needs, fetched by Shiro Cloud for a clip (the browser's own fetch is
   * stopped by CORS). Signed-in writers only; asked on a click.
   */
  async getPage(url: string): Promise<{ url: string; type: string; data: Uint8Array }> {
    const token = this.token()
    const res = await this.doFetch(
      `${this.base}/${API_VERSION}/clip?url=${encodeURIComponent(url)}`,
      { headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...clientHeaders() } },
    )
    if (!res.ok) {
      let code = 'error'
      let extra: Readonly<Record<string, unknown>> | undefined
      try {
        const e = (await res.json()) as { code?: string }
        code = e.code ?? code
        if (e && typeof e === 'object') extra = extraOf(e)
      } catch {
        // Not JSON.
      }
      throw new CloudError(res.status, code, res.statusText, extra)
    }
    return {
      url: res.headers.get('x-shiro-url') || url,
      type: res.headers.get('x-shiro-type') ?? '',
      data: new Uint8Array(await res.arrayBuffer()),
    }
  }
  getBlob(project: string, hash: string) {
    return this.call<Uint8Array>('GET', `/projects/${encodeURIComponent(project)}/blobs/${hash}`)
  }
  /** A file of the writer's personal inbox (a picture, a PDF, a clipped page), by its hash. */
  getInboxBlob(hash: string) {
    return this.call<Uint8Array>('GET', `/inbox/blobs/${hash}`)
  }
  putInboxBlob(hash: string, data: Uint8Array) {
    return this.call<void>('PUT', `/inbox/blobs/${hash}`, data)
  }
  /** The private address whose mail lands in the writer's personal inbox, when they have one. */
  inboxAddress() {
    return this.call<InboxAddress>('GET', '/inbox/address')
  }
  /** Makes the address, or replaces it: the one before stops receiving at once. */
  makeInboxAddress() {
    return this.call<InboxAddress>('POST', '/inbox/address')
  }
  removeInboxAddress() {
    return this.call<void>('DELETE', '/inbox/address')
  }
  /** The writer's encrypted backups, newest first. */
  backups() {
    return this.call<CloudBackup[]>('GET', '/backups')
  }
  /** Uploads an encrypted backup; Cloud keeps the newest few per project. */
  putBackup(project: string, label: string, data: Uint8Array) {
    return this.call<CloudBackup>(
      'POST',
      `/backups?project=${encodeURIComponent(project)}&label=${encodeURIComponent(label)}`,
      data,
    )
  }
  getBackup(id: string) {
    return this.call<Uint8Array>('GET', `/backups/${encodeURIComponent(id)}`)
  }
  deleteBackup(id: string) {
    return this.call<void>('DELETE', `/backups/${encodeURIComponent(id)}`)
  }
}

/** A search across the writer's cloud projects (`POST /v1/projects/search`). */
export interface ProjectSearchRequest {
  query: string
  mode?: 'text' | 'meaning'
  kinds?: LibraryKind[]
  status?: string[]
  /** Project ids; every cloud project when absent. */
  projects?: string[]
  /** Hits per project. */
  limit?: number
  /** The personal inbox too, as the group `unsorted`. */
  inbox?: boolean
  /** An agent's search: what is hidden from Shiro stays out, books with AI off are skipped. */
  agent?: boolean
  /** For meaning: the query embedded on the device, its space and route. */
  vector?: { space: string; route: EmbedRoute; values: number[] }
}
