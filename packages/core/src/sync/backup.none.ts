/**
 * What stands in for `backup.ts` in a build that holds no encryption of its own (the iPhone
 * app). Backups are the desktop app's, so nothing there calls it.
 */
const refused = () => Promise.reject(new Error('Encrypted backups are not part of this app'))

export const BACKUP_ROUNDS = 600_000
export const BACKUP_PASSPHRASE_MIN = 10
export class BackupKeyError extends Error {}
export class BackupKeys {
  constructor(readonly passphrase: string) {}
  get = refused
}
export const backupKey = refused
export const sealBackup = refused
export const openBackup = refused
export const sealLabel = refused
export const openLabel = refused
