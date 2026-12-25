// Bundles the built-in processes (packages/core/processes/*.md) into
// src/processes/builtin-processes.ts, so every build carries them: the Vite apps, the CLI bundle
// and the server. Run after adding or editing a built-in process:
//   pnpm --filter @shiro/core processes
// A test fails when the generated file and the folder disagree.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import * as prettier from 'prettier'

const root = new URL('../processes/', import.meta.url)
const out = {}
for (const f of (await readdir(root)).sort())
  if (/\.md$/.test(f)) out[f] = await readFile(new URL(f, root), 'utf8')
const body = `// Generated from packages/core/processes by \`pnpm --filter @shiro/core processes\`; do not edit by hand.

/** Shiro's own processes, by file name: \`<id>.md\` in English, \`<id>.fr.md\` in French. */
export const BUILTIN_PROCESS_FILES: Record<string, string> = ${JSON.stringify(out, null, 2)}
`
const target = new URL('../src/processes/builtin-processes.ts', import.meta.url)
const options = await prettier.resolveConfig(fileURLToPath(target))
await writeFile(target, await prettier.format(body, { ...options, parser: 'typescript' }))
console.log(
  `${Object.keys(out).length} built-in process files written to src/processes/builtin-processes.ts`,
)
