// Bundles the built-in skills (packages/ai/skills/<name>/SKILL.md and their extra Markdown files)
// into src/agent/builtin-skills.ts, so every build carries them: the Vite apps, the CLI bundle and
// the server. Run after adding or editing a built-in skill:
//   pnpm --filter @shiro/ai skills
// A test fails when the generated file and the folders disagree.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import * as prettier from 'prettier'

const root = new URL('../skills/', import.meta.url)
const out = {}
for (const d of (await readdir(root, { withFileTypes: true })).sort((a, b) =>
  a.name.localeCompare(b.name),
)) {
  if (!d.isDirectory()) continue
  const files = {}
  for (const f of (await readdir(new URL(`${d.name}/`, root))).sort())
    if (/\.(md|txt)$/i.test(f)) files[f] = await readFile(new URL(`${d.name}/${f}`, root), 'utf8')
  if (files['SKILL.md']) out[d.name] = files
}
const body = `// Generated from packages/ai/skills by \`pnpm --filter @shiro/ai skills\`; do not edit by hand.

/** Each built-in skill's folder: SKILL.md and any extra Markdown files, by file name. */
export const BUILTIN_SKILL_FILES: Record<string, Record<string, string>> = ${JSON.stringify(out, null, 2)}
`
const target = new URL('../src/agent/builtin-skills.ts', import.meta.url)
const options = await prettier.resolveConfig(fileURLToPath(target))
await writeFile(target, await prettier.format(body, { ...options, parser: 'typescript' }))
console.log(`${Object.keys(out).length} built-in skills written to src/agent/builtin-skills.ts`)
