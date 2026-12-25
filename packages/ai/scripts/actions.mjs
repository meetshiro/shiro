// Bundles Shiro's own actions (packages/ai/actions/*.md, their French bodies and prompt files)
// into src/actions/builtin-actions.ts, so every build carries them. Run after adding or editing
// a built-in action:
//   pnpm --filter @shiro/ai actions
// A test fails when the generated file and the folder disagree.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import * as prettier from 'prettier'

const root = new URL('../actions/', import.meta.url)
const out = {}
for (const f of (await readdir(root)).sort())
  if (f.endsWith('.md')) out[f] = await readFile(new URL(f, root), 'utf8')
// Tracker templates (docs/analysis section 12): copied into a project by New tracker, never run.
for (const f of (await readdir(new URL('trackers/', root))).sort())
  if (f.endsWith('.md'))
    out[`trackers/${f}`] = await readFile(new URL(`trackers/${f}`, root), 'utf8')
const body = `// Generated from packages/ai/actions by \`pnpm --filter @shiro/ai actions\`; do not edit by hand.

/** Every file of Shiro's own actions, by file name. */
export const BUILTIN_ACTION_FILES: Record<string, string> = ${JSON.stringify(out, null, 2)}
`
const target = new URL('../src/actions/builtin-actions.ts', import.meta.url)
const options = await prettier.resolveConfig(fileURLToPath(target))
await writeFile(target, await prettier.format(body, { ...options, parser: 'typescript' }))
console.log(`${Object.keys(out).length} files written to src/actions/builtin-actions.ts`)
