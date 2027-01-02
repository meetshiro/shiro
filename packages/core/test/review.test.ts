import { describe, expect, it } from 'vitest'
import { PNG } from './fixtures/images'
import {
  mergeReviewComments,
  MemoryFs,
  readComments,
  reviewBlocks,
  reviewableChapters,
  reviewChapters,
  reviewImages,
  runsText,
  sha256,
  Vault,
  writeComments,
  type ReviewComment,
} from '../src'

describe('review links', () => {
  it('shares paragraphs with emphasis, and keeps private notes and comments out', () => {
    const b = reviewBlocks(
      'The *ferry* left at dusk. %%cut this?%%\n\n> A letter.\n\n* * *\n\nShe {>>too fast<<}waited.',
    )
    expect(b.map((x) => (x.t === 'p' ? runsText(x.runs) : '—'))).toEqual([
      'The ferry left at dusk.',
      'A letter.',
      '—',
      'She waited.',
    ])
    expect(b[0]).toMatchObject({ runs: [{ text: 'The ' }, { text: 'ferry', em: true }, {}] })
  })

  it('shares images between paragraphs, by the hash of their file', async () => {
    const fs = new MemoryFs()
    await fs.writeBytes('assets/images/a.png', PNG)
    const blocks = reviewBlocks(
      'Before.\n\n![A map](assets/images/a.png "The *coast*"){width=50%}\n\n![Gone](assets/images/gone.png)\n\n![Web](https://example.com/a.png)\n\nAfter.',
    )
    expect(blocks.map((b) => b.t)).toEqual(['p', 'image', 'image', 'image', 'p'])
    expect(blocks[1]).toEqual({
      t: 'image',
      src: 'assets/images/a.png',
      alt: 'A map',
      caption: [{ text: 'The ' }, { text: 'coast', em: true }],
      width: 50,
    })
    const chapters = [{ id: 'c', title: 'C', scenes: [{ id: 's', title: 'S', blocks }] }]
    const out = await reviewImages(chapters, fs)
    const hash = await sha256(PNG)
    // The missing image and the one on the web are left out.
    expect(out.chapters[0]!.scenes[0]!.blocks.map((b) => b.t)).toEqual(['p', 'image', 'p'])
    expect(out.chapters[0]!.scenes[0]!.blocks[1]).toMatchObject({ src: hash, alt: 'A map' })
    expect([...out.images.keys()]).toEqual([hash])
  })

  it('offers chapters that hold scenes, and copies the chosen ones', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'T',
      type: 'novel',
      language: 'en',
      starter: { chapter: 'The Harbour', scene: 'Dusk' },
    })
    const first = v.manuscript.children[0]!
    await v.saveScene(first.children[0]!.id, 'Salt on the rail.')
    const second = await v.createFolder(v.manuscript.id, 'The Inn')
    await v.createScene(second.id, 'Night', undefined, 'A lamp.')
    expect(reviewableChapters(v).map((c) => c.title)).toEqual(['The Harbour', 'The Inn'])
    const shared = await reviewChapters(v, [second.id])
    expect(shared).toHaveLength(1)
    expect(shared[0]).toMatchObject({
      title: 'The Inn',
      scenes: [{ title: 'Night', blocks: [{ t: 'p', runs: [{ text: 'A lamp.' }] }] }],
    })
  })

  it('shares one scene of a chapter on its own, under its title', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'T',
      type: 'novel',
      language: 'en',
      starter: { chapter: 'The Harbour', scene: 'Dusk' },
    })
    const chapter = v.manuscript.children[0]!
    await v.saveScene(chapter.children[0]!.id, 'Salt on the rail.')
    const night = await v.createScene(chapter.id, 'Night', undefined, 'A lamp.')
    const shared = await reviewChapters(v, [night.id])
    expect(shared).toEqual([
      {
        id: night.id,
        title: 'Night',
        scenes: [
          { id: night.id, title: 'Night', blocks: [{ t: 'p', runs: [{ text: 'A lamp.' }] }] },
        ],
      },
    ])
    // A new version of the link reads the same scene again, and no more of its chapter.
    await v.saveScene(night.id, 'A lamp, lit.')
    const again = await reviewChapters(
      v,
      shared.map((c) => c.id),
    )
    expect(again[0]!.scenes).toHaveLength(1)
    expect(again[0]!.scenes[0]!.blocks).toEqual([{ t: 'p', runs: [{ text: 'A lamp, lit.' }] }])
  })
})

describe('comments', () => {
  it('adds reviewers’ comments once, however often they are fetched', () => {
    const r: ReviewComment = {
      id: 'c1',
      link: 'l1',
      scene: 's1',
      paragraph: 0,
      quote: 'Salt on the rail.',
      text: 'Lovely opening',
      reaction: 'love',
      name: 'Ana',
      at: '2026-10-29T10:00:00.000Z',
    }
    const once = mergeReviewComments([], [r])
    expect(once.added).toBe(1)
    expect(once.list[0]).toMatchObject({
      doc: 's1',
      author: 'Ana',
      source: 'review',
      review: { link: 'l1', remote: 'c1', reaction: 'love' },
    })
    const twice = mergeReviewComments(once.list, [r])
    expect(twice.added).toBe(0)
    expect(readComments(writeComments(twice.list))).toEqual(once.list)
    expect(readComments('not json')).toEqual([])
  })
})
