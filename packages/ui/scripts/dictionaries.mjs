// Writes the spelling dictionary catalogue (src/dictionaries/spelling.json) from the wooorm
// `dictionary-*` packages (Hindi from another) pinned in this package's devDependencies. The app never bundles these
// files; it downloads them on the writer's click and checks every byte against this list.
//   pnpm --filter @shiro/ui dictionaries                 the catalogue
//   pnpm --filter @shiro/ui dictionaries --mirror <dir>   also the files, laid out for the mirror
// To add a language: pin its `dictionary-xx` package below and in devDependencies, then run this.
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { entry, mirrorDir, writeCatalogue } from './catalogue.mjs'

const here = dirname(fileURLToPath(import.meta.url))

/** The tag each dictionary serves. A spelling uses its own tag, or its language's (`fr`). */
const PACKAGES = {
  'en-US': 'dictionary-en',
  'en-GB': 'dictionary-en-gb',
  'en-CA': 'dictionary-en-ca',
  'en-AU': 'dictionary-en-au',
  fr: 'dictionary-fr',
  'de-DE': 'dictionary-de',
  'de-AT': 'dictionary-de-at',
  'de-CH': 'dictionary-de-ch',
  'es-ES': 'dictionary-es',
  'es-MX': 'dictionary-es-mx',
  'es-AR': 'dictionary-es-ar',
  hi: '@ashukr321/typefix-dictionary-hi',
}

const mirror = mirrorDir()
/**
 * A package whose licence is not in a file called `license`. Hindi's is the GPL, version 2 or later:
 * `Copyright` says so, and `COPYING` is the text of version 2.
 */
const LICENCE_FILES = { hi: ['Copyright', 'COPYING'] }
/** German and Spanish are taken under the GPL 3, which goes along in full: they only name it. */
const LICENCE_TEXTS = { de: ['GPL-3.0.txt'], es: ['GPL-3.0.txt'] }

const catalogue = {}
for (const [id, name] of Object.entries(PACKAGES)) {
  const root = join(here, '../node_modules', name)
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  catalogue[id] = await entry({
    kind: 'spelling',
    root,
    name,
    version: pkg.version,
    license: pkg.license,
    npm: true,
    files: ['index.aff', 'index.dic'],
    mirror,
    licenceFiles: LICENCE_FILES[id],
    licenceTexts: LICENCE_TEXTS[id.split('-')[0]],
  })
}
await writeCatalogue('spelling.json', catalogue, mirror)
