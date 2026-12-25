// Bundles the CLI into one file and copies what Typst needs at run time next to it, so the
// published package carries no workspace dependencies. Each copied font family carries its
// SIL Open Font License, and the Typst engine its Apache License.
import { build } from 'esbuild'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname } from 'node:path'

const require = createRequire(import.meta.url)
rmSync('dist', { recursive: true, force: true })
await build({
  entryPoints: ['src/cli.ts'],
  outfile: 'dist/cli.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  // Some dependencies are CommonJS and call require().
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
  legalComments: 'linked',
  logLevel: 'warning',
})

const { TYPST_FILES: files } = await import('../src/assets.ts')
mkdirSync('dist/assets', { recursive: true })
copyFileSync(require.resolve(files.wasm), `dist/assets/${basename(files.wasm)}`)
writeFileSync(
  'dist/assets/typst_ts_web_compiler.LICENSE.txt',
  `typst_ts_web_compiler_bg.wasm is built from typst.ts (https://github.com/Myriad-Dreamin/typst.ts,
copyright Myriad-Dreamin and the typst.ts contributors) and Typst (https://github.com/typst/typst,
copyright the Typst project developers), with the Rust crates they depend on. typst.ts and Typst
are distributed under the Apache License, Version 2.0, reproduced below.

${readFileSync('licenses/Apache-2.0.txt', 'utf8')}`,
)

// Fonts live at dist/assets/fonts/<package>/<face>/<file>, one copy each: Typst's EB Garamond
// and the export styles' font library (docs/export-styles), with each family's licence.
const PREFIX = '@expo-google-fonts/'
const { FONT_LIBRARY } = await import('../../../packages/core/src/compile/fonts.ts')
const fonts = new Set(files.fonts)
const families = new Set(files.fonts.map((spec) => spec.slice(PREFIX.length).split('/')[0]))
for (const f of FONT_LIBRARY) {
  families.add(f.pkg)
  for (const file of Object.values(f.files)) fonts.add(`${PREFIX}${f.pkg}/${file}`)
}
for (const spec of fonts) {
  const to = `dist/assets/fonts/${spec.slice(PREFIX.length)}`
  mkdirSync(dirname(to), { recursive: true })
  copyFileSync(require.resolve(spec), to)
}
for (const pkg of families)
  copyFileSync(require.resolve(`${PREFIX}${pkg}/LICENSE_FONT`), `dist/assets/fonts/${pkg}/OFL.txt`)
