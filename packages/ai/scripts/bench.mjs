// The writing benchmark (bench/README.md): Chapter 1 and Continue in voice, by genre.
//   pnpm --filter @shiro/ai bench run --model ollama:gemma4:e4b
//   pnpm --filter @shiro/ai bench judge --judges anthropic:claude-opus-5-5,openai:gpt-6.2-sol
//   pnpm --filter @shiro/ai bench rank --judges anthropic:claude-opus-5-5,openai:gpt-6.2-sol
//   pnpm --filter @shiro/ai bench report
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const jiti = createJiti(import.meta.url)
const { main } = await jiti.import('../src/bench/cli.ts')
process.exit(await main(process.argv.slice(2), root))
