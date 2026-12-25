// Where the Typst compiler's WebAssembly comes from. The website puts its own module in this one's
// place (the website's copy of this compiler): Cloudflare Pages takes no file over 25 MiB, and
// the compiler is 27.
import COMPILER from '@myriaddreamin/typst-ts-web-compiler/wasm?url'

export const compilerModule = (): Promise<Response | Uint8Array> => fetch(COMPILER)
