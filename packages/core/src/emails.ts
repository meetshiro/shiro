/**
 * Every email Shiro Cloud sends, by template, and the group You › Notifications shows it under
 * (communications settings, 2026-11-17). The copy lives in Shiro Cloud's server; its tests hold
 * that every template there is listed here, and nothing more, so a new email cannot ship without a place on
 * the page.
 *
 * - `letters`: about the letters from Shiro, which the writer said yes to. The letters themselves
 *   (welcome series, weekly letter) are written as Loops automations and campaigns, not templates.
 * - `security`, `plan`, `gifts`, `books`: about the writer's account and books, always sent.
 * - `credits`: the one email the writer can turn off (`Account.creditsMail`).
 * - `readers`: sent for the writer to their own readers; never to the writer.
 * - `internal`: to Shiro's team only.
 */
export const EMAIL_GROUPS = [
  'letters',
  'security',
  'plan',
  'credits',
  'gifts',
  'books',
  'readers',
  'internal',
] as const
export type EmailGroup = (typeof EMAIL_GROUPS)[number]

export const EMAIL_KINDS = {
  newsletter_confirm: 'letters',

  sign_in: 'security',
  new_password: 'security',
  confirm_email: 'security',
  two_step_on: 'security',
  two_step_on_passkey: 'security',
  two_step_off: 'security',
  authenticator_off: 'security',
  two_step_reset: 'security',
  recovery_used: 'security',
  passkey_code: 'security',
  password_code: 'security',
  passkey_added: 'security',
  passkey_removed: 'security',
  email_changed: 'security',
  account_deletion: 'security',
  account_deletion_apple: 'security',

  welcome_core: 'plan',
  welcome_plus: 'plan',
  welcome_pro: 'plan',
  welcome_max: 'plan',
  welcome_people: 'plan',
  welcome_apple: 'plan',
  card_declined: 'plan',
  plan_ending: 'plan',
  plan_ended: 'plan',
  plan_twice: 'plan',
  refund_done: 'plan',
  calls_used: 'plan',

  credits_back: 'credits',

  gift_ready: 'gifts',
  gift_ready_scheduled: 'gifts',
  gift: 'gifts',
  gift_ending: 'gifts',

  invite_coauthor: 'books',
  invite_editor: 'books',
  invite_commenter: 'books',
  invite_viewer: 'books',
  shared_erase: 'books',
  hand_over: 'books',
  kindle: 'books',
  reader_question: 'books',

  reader_invite: 'readers',
  reader_copy: 'readers',
  release: 'readers',
  reader_confirm: 'readers',

  support_help: 'internal',
  ops_alert: 'internal',
} as const satisfies Record<string, EmailGroup>
export type EmailKind = keyof typeof EMAIL_KINDS

/** The groups a writer gets whatever they choose, in the order the page lists them. */
export const ALWAYS_SENT: EmailGroup[] = ['security', 'plan', 'gifts', 'books']

/** The templates in a group, in the order above. */
export const emailsIn = (g: EmailGroup): EmailKind[] =>
  (Object.keys(EMAIL_KINDS) as EmailKind[]).filter((k) => EMAIL_KINDS[k] === g)
