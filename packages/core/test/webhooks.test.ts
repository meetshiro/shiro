import { describe, expect, it } from 'vitest'
import { signWebhook, verifyWebhook } from '../src'

describe('webhook signatures', () => {
  it('verifies a signed body and refuses a changed or old one', async () => {
    const body = JSON.stringify({ id: 'evt1', type: 'ping' })
    const header = await signWebhook('whsec_test', body, 1_800_000_000)
    expect(header).toMatch(/^t=1800000000,v1=[0-9a-f]{64}$/)
    const now = 1_800_000_010
    expect(await verifyWebhook('whsec_test', body, header, { now })).toBe(true)
    expect(await verifyWebhook('whsec_test', `${body} `, header, { now })).toBe(false)
    expect(await verifyWebhook('other', body, header, { now })).toBe(false)
    expect(await verifyWebhook('whsec_test', body, header, { now: now + 3600 })).toBe(false)
    expect(await verifyWebhook('whsec_test', body, null)).toBe(false)
  })
})
