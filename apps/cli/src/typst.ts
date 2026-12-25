import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { FONT_LIBRARY, type FontFiles, type FontSource } from '@shiro/core'
import { TYPST_FILES as FILES } from './assets.js'
import {
  createTypstCompiler,
  initOptions,
  loadFonts,
  type TypstCompiler,
} from '@myriaddreamin/typst.ts'

// Typst for print PDFs. The published CLI carries the engine and EB Garamond in `dist/assets`;
// from the repository they come from node_modules.
const require = createRequire(import.meta.url)

function load(spec: string): Uint8Array {
  // Fonts sit under `assets/fonts/<package>/…`, shared with the font library; the engine at the top.
  const font = spec.match(/^@expo-google-fonts\/(.+)$/)?.[1]
  const at = font ? `./assets/fonts/${font}` : `./assets/${spec.split('/').pop()}`
  const bundled = fileURLToPath(new URL(at, import.meta.url))
  return readFileSync(existsSync(bundled) ? bundled : require.resolve(spec))
}

/**
 * Compilers by the fonts they carry beyond EB Garamond: Typst reads fonts once, so a style's
 * families need a compiler of their own. The last few are kept.
 */
const compilers = new Map<string, Promise<TypstCompiler>>()
function get(extra: Uint8Array[] = []) {
  const key = extra.map((f) => `${f.length}:${f[100] ?? 0}:${f[f.length >> 1] ?? 0}`).join('|')
  const have = compilers.get(key)
  if (have) return have
  if (compilers.size > 3) compilers.delete(compilers.keys().next().value!)
  const compiler = (async () => {
    const c = createTypstCompiler()
    const wasm = load(FILES.wasm)
    // wasm-bindgen warns about the way typst.ts calls it; nothing the writer can act on.
    const warn = console.warn
    console.warn = () => {}
    try {
      await c.init({
        getModule: () => wasm,
        beforeBuild: [
          initOptions.disableDefaultFontAssets(),
          loadFonts([...FILES.fonts.map(load), ...extra], { assets: false }),
        ],
      })
    } finally {
      console.warn = warn
    }
    return c
  })()
  compilers.set(key, compiler)
  return compiler
}

/** Compiles Typst source, with the files it refers to (the book's images) and fonts, to a PDF. */
export async function typstPdf(
  source: string,
  files: Record<string, Uint8Array> = {},
  fonts: Uint8Array[] = [],
): Promise<Uint8Array> {
  const c = await get(fonts)
  c.resetShadow()
  for (const [path, data] of Object.entries(files)) c.mapShadow(path, data)
  c.addSource('/main.typ', source)
  const r = await c.compile({ mainFilePath: '/main.typ', format: 1, diagnostics: 'full' })
  if (!r.result) throw new Error(`Typst failed: ${JSON.stringify(r.diagnostics)}`)
  return r.result
}

/**
 * The font library's files for export styles: from `dist/assets/fonts` in the published CLI, from
 * node_modules in the repository. A family whose files are not here is reported missing.
 */
export const libraryFonts: FontSource = async (family) => {
  const f = FONT_LIBRARY.find((x) => x.family.toLowerCase() === family.toLowerCase())
  if (!f) return null
  const out: FontFiles = {}
  for (const [face, file] of Object.entries(f.files)) {
    const spec = `@expo-google-fonts/${f.pkg}/${file}`
    const bundled = fileURLToPath(new URL(`./assets/fonts/${f.pkg}/${file}`, import.meta.url))
    try {
      const data = readFileSync(existsSync(bundled) ? bundled : require.resolve(spec))
      out[face as keyof FontFiles] = { data: new Uint8Array(data), format: 'ttf' }
    } catch {
      // Not installed: the face is left out.
    }
  }
  return Object.keys(out).length ? out : null
}
