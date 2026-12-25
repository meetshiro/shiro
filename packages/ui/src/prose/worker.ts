/// <reference lib="webworker" />
// The prose report off the main thread: Write sends the text a moment after typing stops, and
// the scenes of the book as they are saved. English is read with a part-of-speech tagger, and
// rare words are told from a word frequency list.
import { wordRanks } from '@shiro/core/frequency'
import { englishTagger } from '@shiro/core/tagger'
import { proseHandler, type ProseRequest } from './engine'

const handle = proseHandler(englishTagger, wordRanks)

self.onmessage = async (e: MessageEvent<ProseRequest & { id: number }>) => {
  const { id, ...req } = e.data
  try {
    self.postMessage({ id, result: await handle(req as ProseRequest) })
  } catch (err) {
    self.postMessage({ id, error: (err as Error).message })
  }
}
