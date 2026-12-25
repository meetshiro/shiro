import { describe, expect, it } from 'vitest'
import { authorPageHtml } from '../src/authorpage-html'
import { readersCsv, signupText, type PenReader } from '../src/readers'

// Readers who stay (docs/reader-delivery, step 4).

describe('the sign-up box', () => {
  it('says what the reader agrees to, in their language', () => {
    expect(signupText('Mara Vell', 'en')).toBe(
      'Send me news from Mara Vell. I can unsubscribe at any time.',
    )
    expect(signupText('Mara Vell', 'fr')).toBe(
      'Envoyez-moi des nouvelles de Mara Vell. Je peux me désabonner à tout moment.',
    )
  })

  it('ends an author page only when the writer turns it on, never ticked', () => {
    const page = {
      address: 'mara-vell',
      name: 'Mara Vell',
      bio: {},
      links: [],
      alsoBy: [],
      theme: 'paper' as const,
      books: [],
    }
    expect(authorPageHtml(page, 'en', 'https://x/a/mara-vell')).not.toContain('/v1/public/signup')
    const html = authorPageHtml({ ...page, signups: true }, 'en', 'https://x/a/mara-vell')
    expect(html).toContain('action="/v1/public/signup"')
    expect(html).toContain('name="page" value="mara-vell"')
    expect(html).toContain('Send me news from Mara Vell. I can unsubscribe at any time.')
    expect(html).not.toMatch(/name="consent"[^>]*checked/)
  })
})

describe('the reader list as CSV', () => {
  it('quotes what needs it and keeps formulas as text', () => {
    const r: PenReader = {
      id: 'r1',
      penName: 'pn_1',
      email: 'camille@example.com',
      name: '=HYPERLINK("x")',
      source: 'page',
      news: true,
      consentText: 'Send me news from Mara Vell. I can unsubscribe at any time.',
      consentAt: '2026-11-04T10:00:00.000Z',
      confirmedAt: '2026-11-04T10:05:00.000Z',
      groups: ['beta', 'review'],
      createdAt: '2026-11-04T10:00:00.000Z',
    }
    const csv = readersCsv([r]).split('\r\n')
    expect(csv[0]).toBe('email,name,source,news,consent,consent_at,confirmed_at,groups')
    expect(csv[1]).toBe(
      'camille@example.com,"\'=HYPERLINK(""x"")",page,yes,Send me news from Mara Vell. I can unsubscribe at any time.,2026-11-04T10:00:00.000Z,2026-11-04T10:05:00.000Z,beta review',
    )
  })
})
