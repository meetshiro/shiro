/**
 * Apple's In-App Purchase as a host offers it (the iPhone and iPad app). The host only talks to StoreKit: which plans there are, what
 * a purchase means for the account and every word the writer reads are this package's and Shiro
 * Cloud's (`AppStoreOffer`, `AppStoreClaimed` in @shiro/core).
 */
export interface AppStorePurchases {
  /** Whether this device may buy at all: false under a parental control that forbids purchases. */
  allowed(): Promise<boolean>
  /**
   * The products StoreKit knows of those asked for, in no order. One it does not sell in the
   * writer's country is missing; all are when the App Store cannot be reached.
   */
  products(ids: string[]): Promise<AppStoreProduct[]>
  /**
   * Opens Apple's payment sheet. `accountToken` (`AppStoreOffer.accountToken`) goes in as
   * `appAccountToken`. Never rejects for something the writer did: those are outcomes. A purchase
   * is not finished here: call `finish` once Shiro Cloud says it has it.
   */
  buy(productId: string, accountToken: string): Promise<AppStoreOutcome>
  /**
   * What this Apple account holds now, one signed transaction per live subscription, read on the
   * device without asking the writer anything.
   */
  owned(): Promise<string[]>
  /**
   * Restore purchases: refreshes from the App Store first, which may ask for the Apple account's
   * password, so only ever from the writer's own tap. Null when they closed that.
   */
  restore(): Promise<string[] | null>
  /**
   * Hears every transaction not finished yet, then each new one: a renewal, a purchase approved by
   * a parent, one the app was closed on. The shell listens to StoreKit from its start and keeps
   * what came until someone listens here. One may come twice, also after `buy` returned it.
   */
  listen(heard: (signed: string) => void): () => void
  /** Tells StoreKit a transaction was delivered. Only when Shiro Cloud answered `finish`. */
  finish(transactionId: string): Promise<void>
  /**
   * Apple's own sheet for changing or cancelling the subscription. Resolves when it closes; read
   * `owned` and the account's billing again then.
   */
  manage(): Promise<void>
}

export interface AppStoreProduct {
  id: string
  /** The price as the writer's App Store writes it, currency and all. The only price ever shown. */
  displayPrice: string
}

export type AppStoreOutcome =
  /** Paid: Apple's signed transaction (JWS), for Shiro Cloud to check. */
  | { state: 'paid'; signed: string }
  /** Waits for someone else (Ask to Buy, a bank's check). It comes through `listen` if approved. */
  | { state: 'pending' }
  /** The writer closed the sheet. */
  | { state: 'cancelled' }
  /**
   * Nothing was bought. `offline`: the App Store could not be reached; `not_allowed`: purchases are
   * off on this device; `unavailable`: not sold in this country, or not yet; `failed`: the rest,
   * a transaction StoreKit itself could not verify included.
   */
  | { state: 'failed'; why: 'offline' | 'not_allowed' | 'unavailable' | 'failed' }
