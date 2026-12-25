// Runs the evaluation suite against one model:
//   SHIRO_EVAL_PROVIDER=ollama SHIRO_EVAL_MODEL=gemma4:e4b pnpm --filter @shiro/ai eval
// SHIRO_EVAL_BASE_URL and SHIRO_EVAL_KEY are optional. Exits non-zero below an 80% pass rate.
// SHIRO_EVAL_SUITE=max runs how Max sizes the work instead (a model whose profile allows Max).
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const ai = await jiti.import('../src/index.ts')

const provider = process.env.SHIRO_EVAL_PROVIDER ?? 'ollama'
const modelId = process.env.SHIRO_EVAL_MODEL
if (!modelId) {
  console.error('Set SHIRO_EVAL_MODEL (and SHIRO_EVAL_PROVIDER, default ollama).')
  process.exit(2)
}
const info = ai.PROVIDERS[provider]
const adapter = ai.adapterFor({
  provider,
  baseURL: process.env.SHIRO_EVAL_BASE_URL ?? info.baseURL,
  apiKey: process.env.SHIRO_EVAL_KEY,
})
const model = {
  adapter,
  id: modelId,
  name: ai.displayName(provider, modelId),
  profile: ai.profileOf(provider, modelId),
}
console.log(`${model.name} (${model.profile.harness} harness)`)
const max = process.env.SHIRO_EVAL_SUITE === 'max'
// SHIRO_EVAL_SUITE=start runs Start with AI's Reading on what writers bring (docs/start-with-ai).
const start = process.env.SHIRO_EVAL_SUITE === 'start'
if (max && !ai.maxAvailable(model.profile)) {
  console.error('This model cannot run Max: its profile has no long tasks.')
  process.exit(2)
}
const suite = max ? ai.MAX_EVALS : start ? ai.START_EVALS : ai.STARTER_EVALS
const { passRate } = await ai.runEvals(model, suite, (r) =>
  console.log(
    `${r.pass ? 'pass' : 'FAIL'}  ${r.id.padEnd(16)} ${String(r.ms).padStart(6)} ms  ${r.tokens} tokens  ${r.failures.join('; ')}`,
  ),
)
console.log(`Pass rate: ${Math.round(passRate * 100)}%`)
process.exit(passRate >= 0.8 ? 0 : 1)
