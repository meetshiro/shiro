// Downloads llama.cpp's llama-server for this platform into src-tauri/llama/, which the app
// bundles as a resource and starts on port 8737 for local models (src-tauri/src/ai.rs).
// `node scripts/fetch-llama.mjs` warns and carries on when offline; `--strict` fails instead.
// SHIRO_LLAMA_ARCH (arm64, x64) fetches another architecture's build, for a cross-build.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// llama.cpp v0.7.0. Bump the build and the checksums together.
const BUILD = 'b11669'
const ASSETS = {
  'darwin-arm64': [
    'macos-arm64.tar.gz',
    'dbed55493d72bc1ba2babc8770d669c2289b5bc4ee9fb2a4dfc158d45b7d13fd',
  ],
  'darwin-x64': [
    'macos-x64.tar.gz',
    'cab28238d78158109b48deb27b05d50e0dcef56275d2e76da9ca8281526c7532',
  ],
  'linux-arm64': [
    'ubuntu-arm64.tar.gz',
    '9ac6fda2058d35677608a06f751a50122ddfa4ce0ddb7f084466b8e79b6d4a99',
  ],
  'linux-x64': [
    'ubuntu-x64.tar.gz',
    'cf07c1c112d709bd67e522017471de57ed0ec8bea031d732c5422351c07f65ac',
  ],
  'win32-arm64': [
    'win-cpu-arm64.zip',
    '9cff39ffed17edcd03a7d876073f74d7b48cd43a1e5eafdd59ee094185ad871b',
  ],
  'win32-x64': [
    'win-vulkan-x64.zip',
    '2c07574e7bde71321cb785282b20cc821e951132149eeceeea32ddebdbf0598e',
  ],
}

const strict = process.argv.includes('--strict')
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../src-tauri/llama')
const marker = join(out, '.build')
// The architecture built for, when it is not this computer's: a release builds the Mac app for
// Apple silicon and for Intel from the same Mac (SHIRO_LLAMA_ARCH=x64).
const key = `${process.platform}-${process.env.SHIRO_LLAMA_ARCH || process.arch}`

function done(message) {
  if (strict) throw new Error(message)
  console.warn(`fetch-llama: ${message}; local models will not start.`)
  process.exit(0)
}

if (existsSync(marker) && readFileSync(marker, 'utf8').trim() === `${BUILD} ${key}`) process.exit(0)
const asset = ASSETS[key]
if (!asset) done(`no llama.cpp build for ${key}`)
const [suffix, sha256] = asset
const name = `llama-${BUILD}-bin-${suffix}`
const url = `https://github.com/ggml-org/llama.cpp/releases/download/${BUILD}/${name}`

console.log(`fetch-llama: downloading ${name}`)
let bytes
try {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  bytes = Buffer.from(await res.arrayBuffer())
} catch (e) {
  done(`could not download ${url} (${e.message})`)
}
const got = createHash('sha256').update(bytes).digest('hex')
if (got !== sha256) throw new Error(`fetch-llama: ${name} has checksum ${got}, expected ${sha256}`)

// The archives hold every llama.cpp tool; keep the server, its libraries and the licence.
const tmp = mkdtempSync(join(tmpdir(), 'shiro-llama-'))
try {
  const archive = join(tmp, name)
  writeFileSync(archive, bytes)
  // bsdtar on macOS and Windows reads zip too.
  execFileSync('tar', ['-xf', archive, '-C', tmp])
  const files = readdirSync(tmp, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  const server = files.find((f) => f.name === 'llama-server' || f.name === 'llama-server.exe')
  if (!server) throw new Error(`fetch-llama: no llama-server in ${name}`)
  const from = server.parentPath
  rmSync(out, { recursive: true, force: true })
  for (const f of readdirSync(from, { withFileTypes: true })) {
    const lib = /\.(dylib|dll)$|\.so(\.|$)/.test(f.name)
    // Other tools' code, and the unversioned links only a linker needs.
    if (lib && /-impl\./.test(f.name) && !f.name.includes('server')) continue
    if (lib && f.isSymbolicLink() && /^lib[\w-]+\.(dylib|so)$/.test(f.name)) continue
    if (lib || f.name === server.name || f.name === 'LICENSE')
      cpSync(join(from, f.name), join(out, f.name), { verbatimSymlinks: true })
  }
  writeFileSync(join(out, '.gitkeep'), '')
  writeFileSync(marker, `${BUILD} ${key}\n`)
  console.log(`fetch-llama: llama-server ${BUILD} is in src-tauri/llama/`)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
