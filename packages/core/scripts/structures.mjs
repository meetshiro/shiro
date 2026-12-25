// Bundles the built-in structures (packages/core/structures/*.md) into
// src/structures/builtin-structures.ts, so every build carries them: the Vite apps, the CLI bundle
// and the server. Run after adding or editing a built-in structure:
//   pnpm --filter @shiro/core structures
// A test fails when the generated file and the folder disagree.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import * as prettier from 'prettier'

const root = new URL('../structures/', import.meta.url)
const out = {}
for (const f of (await readdir(root)).sort())
  if (/\.md$/.test(f)) out[f] = await readFile(new URL(f, root), 'utf8')
const body = `// Generated from packages/core/structures by \`pnpm --filter @shiro/core structures\`; do not edit by hand.

/** Shiro's own structures, by file name: \`<id>.md\` in English, \`<id>.fr.md\` in French. */
export const BUILTIN_STRUCTURE_FILES: Record<string, string> = ${JSON.stringify(out, null, 2)}
`
const target = new URL('../src/structures/builtin-structures.ts', import.meta.url)
const options = await prettier.resolveConfig(fileURLToPath(target))
await writeFile(target, await prettier.format(body, { ...options, parser: 'typescript' }))
console.log(
  `${Object.keys(out).length} built-in structure files written to src/structures/builtin-structures.ts`,
)
