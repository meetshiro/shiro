// Runs Typst (WebAssembly) off the main thread. Fonts and the engine ship with the app: nothing
// is fetched from the network.
import {
  createTypstCompiler,
  createTypstRenderer,
  initOptions,
  loadFonts,
  type TypstCompiler,
  type TypstRenderer,
} from '@myriaddreamin/typst.ts'
import RENDERER from '@myriaddreamin/typst-ts-renderer/wasm?url'
import { compilerModule } from './typst-compiler'
import regular from '@expo-google-fonts/eb-garamond/400Regular/EBGaramond_400Regular.ttf?url'
import italic from '@expo-google-fonts/eb-garamond/400Regular_Italic/EBGaramond_400Regular_Italic.ttf?url'
import semibold from '@expo-google-fonts/eb-garamond/600SemiBold/EBGaramond_600SemiBold.ttf?url'
import semiboldItalic from '@expo-google-fonts/eb-garamond/600SemiBold_Italic/EBGaramond_600SemiBold_Italic.ttf?url'

/** Typst source, with the files it refers to (the book's images) by their path in the project. */
export type TypstRequest = {
  id: number
  type: 'pdf' | 'svg'
  source: string
  files?: Record<string, Uint8Array>
  /** The export style's fonts (docs/export-styles), beyond EB Garamond. */
  fonts?: Uint8Array[]
}

const FONTS = [regular, italic, semibold, semiboldItalic]
const bytes = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer())

/** Typst reads fonts once: a style's families need a compiler of their own. The last few stay. */
const compilers = new Map<string, Promise<TypstCompiler>>()
let renderer: Promise<TypstRenderer> | null = null

const fontKey = (fonts: Uint8Array[]) =>
  fonts.map((f) => `${f.length}:${f[100] ?? 0}:${f[f.length >> 1] ?? 0}`).join('|')

function getCompiler(extra: Uint8Array[]) {
  const key = fontKey(extra)
  const have = compilers.get(key)
  if (have) return have
  if (compilers.size > 2) compilers.delete(compilers.keys().next().value!)
  const compiler = (async () => {
    const c = createTypstCompiler()
    const fonts = [...(await Promise.all(FONTS.map(bytes))), ...extra]
    await c.init({
      getModule: compilerModule,
      beforeBuild: [initOptions.disableDefaultFontAssets(), loadFonts(fonts, { assets: false })],
    })
    return c
  })()
  compilers.set(key, compiler)
  compiler.catch(() => compilers.delete(key))
  return compiler
}

function getRenderer() {
  renderer ??= (async () => {
    const r = createTypstRenderer()
    await r.init({ getModule: () => fetch(RENDERER) })
    return r
  })()
  return renderer
}

async function compile(
  source: string,
  files: Record<string, Uint8Array>,
  format: 0 | 1,
  fonts: Uint8Array[] = [],
): Promise<Uint8Array> {
  const c = await getCompiler(fonts)
  c.resetShadow()
  for (const [path, data] of Object.entries(files)) c.mapShadow(path, data)
  c.addSource('/main.typ', source)
  const r = await c.compile({ mainFilePath: '/main.typ', format, diagnostics: 'full' })
  if (!r.result) {
    const d = (r.diagnostics ?? []) as { message?: string }[]
    throw new Error(d.map((x) => x.message ?? String(x)).join('\n') || 'Typst failed')
  }
  return r.result
}

self.onmessage = async (e: MessageEvent<TypstRequest>) => {
  const { id } = e.data
  try {
    if (e.data.type === 'pdf') {
      const pdf = await compile(e.data.source, e.data.files ?? {}, 1, e.data.fonts)
      ;(self as unknown as Worker).postMessage({ id, result: pdf }, [pdf.buffer])
    } else {
      const vector = await compile(e.data.source, e.data.files ?? {}, 0, e.data.fonts)
      const r = await getRenderer()
      const svg = await r.renderSvg({ artifactContent: vector, format: 'vector' })
      ;(self as unknown as Worker).postMessage({ id, result: svg })
    }
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: String((err as Error).message ?? err) })
  }
}
