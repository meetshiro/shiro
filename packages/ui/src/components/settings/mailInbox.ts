import gmailLogo from '../../assets/sign-in/gmail.svg?raw'
import icloudLogo from '../../assets/sign-in/icloud.svg?raw'
import outlookLogo from '../../assets/sign-in/outlook.svg?raw'
import protonLogo from '../../assets/sign-in/proton.svg?raw'
import yahooLogo from '../../assets/sign-in/yahoo.svg?raw'

// The inbox an address lives in, for the "Open Gmail" button of the sign-in wait. Only the big
// webmails whose domain says who they are: any other address (a work domain, a small provider)
// gets no button, since its inbox could be anywhere.

export interface MailInbox {
  /** The provider's own name, the same in every language. */
  name: string
  url: string
  /** A bundled logo file. */
  logo: string
}

/** Gmail opens on a search for Shiro's sign-in email, spam included. */
const GMAIL_SEARCH =
  'https://mail.google.com/mail/u/0/#search/from%3Amails.meetshiro.com+in%3Aanywhere+newer_than%3A1d'

const INBOXES: Record<string, MailInbox> = {
  gmail: { name: 'Gmail', url: GMAIL_SEARCH, logo: gmailLogo },
  outlook: { name: 'Outlook', url: 'https://outlook.live.com/mail/0/', logo: outlookLogo },
  icloud: { name: 'iCloud Mail', url: 'https://www.icloud.com/mail', logo: icloudLogo },
  proton: { name: 'Proton Mail', url: 'https://mail.proton.me/u/0/inbox', logo: protonLogo },
  yahoo: { name: 'Yahoo Mail', url: 'https://mail.yahoo.com/', logo: yahooLogo },
}

const DOMAINS: Record<string, keyof typeof INBOXES> = {
  'gmail.com': 'gmail',
  'googlemail.com': 'gmail',
  'outlook.com': 'outlook',
  'outlook.fr': 'outlook',
  'hotmail.com': 'outlook',
  'hotmail.fr': 'outlook',
  'hotmail.co.uk': 'outlook',
  'live.com': 'outlook',
  'live.fr': 'outlook',
  'msn.com': 'outlook',
  'icloud.com': 'icloud',
  'me.com': 'icloud',
  'mac.com': 'icloud',
  'proton.me': 'proton',
  'protonmail.com': 'proton',
  'pm.me': 'proton',
  'yahoo.com': 'yahoo',
  'yahoo.fr': 'yahoo',
  'yahoo.co.uk': 'yahoo',
  'ymail.com': 'yahoo',
}

export function mailInbox(email: string | undefined): MailInbox | null {
  const domain = email?.split('@')[1]?.trim().toLowerCase()
  const key = domain ? DOMAINS[domain] : undefined
  return key ? INBOXES[key]! : null
}
