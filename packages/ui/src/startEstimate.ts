import { priceOf, tokens, type AttachmentKind, type ModelHandle } from '@shiro/ai'

/**
 * About how many tokens a file gives the model, from its size: text as it is, a Word file's text
 * about as long as the file, a PDF's text a fraction of it, a picture a fixed amount.
 */
function fileTokens(f: { kind: AttachmentKind; size: number }): number {
  if (f.kind === 'image') return 1600
  if (f.kind === 'pdf') return Math.ceil(f.size / 8)
  return Math.ceil(f.size / 4)
}

/** What Reading and the steps ask besides the material, and about what they answer. */
const READING = { prompt: 4000, out: 2000 }
const STEPS = { prompt: 8000, out: 6000 }
/** Shiro's three covers described (one call), before each is made. */
const COVERS = { prompt: 3000, out: 1000, pictures: 3 }

/**
 * About what Start spends on a metered model, in credits (docs/start-with-ai, "Spark": "About 40
 * credits"): Reading and the steps each read the notes and the files, as much as the model's window
 * takes, and, with an image model on Shiro Cloud, the three covers are described and made without a
 * press. Priced as the draft's estimate is (`priceOf`), rounded up to ten. Null on a writer's own
 * key or a model on this computer, where nothing is said.
 */
export function startCredits(o: {
  model: Pick<ModelHandle, 'id' | 'route' | 'profile'>
  text: string
  files: { kind: AttachmentKind; size: number }[]
  /** Credits one cover picture costs on Shiro Cloud; 0 when no cover is made there. */
  picture?: number
}): number | null {
  const price = priceOf(o.model as ModelHandle)
  if (price.unit !== 'credits') return null
  const given = tokens(o.text) + o.files.reduce((n, f) => n + fileTokens(f), 0)
  const material = Math.min(given, Math.round(o.model.profile.context * 0.8))
  let credits = 0
  for (const call of [READING, STEPS])
    credits += price.of({ inputTokens: material + call.prompt, outputTokens: call.out })
  if (o.picture) {
    credits += price.of({ inputTokens: COVERS.prompt, outputTokens: COVERS.out })
    credits += o.picture * COVERS.pictures
  }
  return Math.max(10, Math.ceil(credits / 10) * 10)
}
