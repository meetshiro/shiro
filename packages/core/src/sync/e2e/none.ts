import { E2EOpenError } from './bytes'

/**
 * What stands in for `keys.ts`, `update.ts`, `file.ts` and `card.ts` in a build that leaves
 * encrypted books out (the iPhone app). It holds no
 * cipher and no key: everything that would make or open something encrypted throws, and nothing
 * calls it there, since the app never unlocks (`Backend.noEncryptedBooks`). `e2e-none.test.ts`
 * checks that it names all that those files name.
 */
export class E2ELeftOutError extends E2EOpenError {
  constructor() {
    super('Encrypted books are not part of this app')
  }
}

function leftOut(): never {
  throw new E2ELeftOutError()
}
const refused = () => Promise.reject(new E2ELeftOutError())

// keys.ts
export const E2E_PASSPHRASE_MIN = 12
export const E2E_KDF = { memory: 64, passes: 3 }
export const newRecoveryCode = leftOut
export const readRecoveryCode = () => null
export const accountKeyFrom = refused
export const newAccountKey = refused
export const accountProof = refused
export const newProofSalt = leftOut
export const accountKeyId = refused
export const proofVerifier = refused
export const wrapWithPassphrase = refused
export const wrapWithRecoveryCode = refused
export const unwrapWithPassphrase = refused
export const passphraseWrapIsCurrent = () => false
export const unwrapWithRecoveryCode = refused
export const newBookKey = refused
export const openBookKey = refused
export const unwrapBookKey = refused
export const wrapBookKey = refused
export const bookKeysFromRaw = refused

// update.ts
export class DocCipher {
  constructor() {
    leftOut()
  }
}
export const e2eUpdateSession = leftOut
export const looksLikeE2EUpdate = () => false
export const looksLikeE2ECheckpoint = () => false
export const e2eCheckpointUpto = leftOut

// file.ts
export const E2E_FILE_CHUNK = 1024 * 1024
export const storageId = refused
export const sealFile = refused
export const openFile = refused
export const looksLikeE2EFile = () => false
export const sealedFileSize = leftOut

// card.ts
export class E2ECardMismatchError extends E2EOpenError {}
export const E2E_CARD_MAX = 8 * 1024
export const sealCard = refused
export const openCard = refused
