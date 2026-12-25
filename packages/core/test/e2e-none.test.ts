import { describe, expect, it } from 'vitest'
import * as backup from '../src/sync/backup'
import * as noBackup from '../src/sync/backup.none'
import * as card from '../src/sync/e2e/card'
import * as file from '../src/sync/e2e/file'
import * as keys from '../src/sync/e2e/keys'
import * as none from '../src/sync/e2e/none'
import * as update from '../src/sync/e2e/update'

// The build that leaves encrypted books out swaps these four files for none.ts.
describe('a build without encrypted books', () => {
  it('names everything the files it stands in for name', () => {
    const real = [keys, update, file, card].flatMap((m) => Object.keys(m)).sort()
    const here = Object.keys(none).filter((k) => k !== 'E2ELeftOutError')
    expect(here.sort()).toEqual(real)
    expect(Object.keys(noBackup).sort()).toEqual(Object.keys(backup).sort())
  })
  it('makes and opens nothing', async () => {
    await expect(none.newAccountKey()).rejects.toThrow(none.E2ELeftOutError)
    await expect(none.openCard()).rejects.toThrow(none.E2ELeftOutError)
    expect(() => new none.DocCipher()).toThrow(none.E2ELeftOutError)
  })
})
