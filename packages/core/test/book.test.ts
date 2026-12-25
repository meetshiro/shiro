import { describe, expect, it } from 'vitest'
import {
  AUDIENCES,
  CHAPTER_WORDS_DEFAULT,
  chapterWordsOf,
  lengthsAround,
  targetOf,
  Vault,
  audiencesFor,
  bookNames,
  bookOf,
  ownReadingLevel,
  readProse,
  readingBand,
  defaultExtensions,
  detailOn,
  entryKindsOn,
  extensionUse,
  extensionsOn,
  kindFields,
  kindOf,
  kindsOn,
  notebookRoot,
  saveBook,
  movedPath,
  SETTING_UP_FILE,
  World,
  saveNames,
  setExtension,
  startingPasses,
  typeOf,
  viewOn,
  isBookFormat,
  ownFormat,
  sceneFormat,
} from '../src'
import { MemoryFs } from '../src/vault/fs'

describe('book settings', () => {
  it('reads defaults for an empty project file', () => {
    expect(bookOf({})).toEqual({
      format: 'prose',
      fiction: true,
      genre: null,
      shape: 'book',
      audience: null,
      notebook: null,
    })
  })

  it('takes fiction from the genre, and the genre from the series', () => {
    expect(bookOf({ genre: 'memoir', fiction: true }).fiction).toBe(false)
    expect(bookOf({}, { genre: 'romance' }).genre).toBe('romance')
    expect(bookOf({ fiction: false }).fiction).toBe(false)
    expect(bookOf({ fiction: false, audience: 'young-adult' }).audience).toBe('young-adult')
    expect(bookOf({ audience: 'nonsense' }).audience).toBeNull()
  })

  it('offers informed and specialist readers to non-fiction only', () => {
    expect(audiencesFor(true)).not.toContain('specialist')
    expect(audiencesFor(false)).toContain('specialist')
    expect(audiencesFor(true)).toContain('easy-read')
  })

  it('gives each readers a reading band, adult keeping the old defaults', () => {
    expect(readingBand({})).toEqual(readingBand({ audience: 'adult' }))
    expect(readingBand({ audience: 'adult' })).toMatchObject({
      min: null,
      max: 9,
      hard: 10,
      veryHard: 14,
    })
    expect(readingBand({ audience: 'middle-grade' })).toMatchObject({ min: 3, max: 6 })
    for (const a of AUDIENCES) {
      const b = readingBand({ audience: a })
      expect(b.hard).toBeGreaterThan(b.max)
      expect(b.veryHard).toBeGreaterThan(b.hard)
      if (b.min !== null) expect(b.min).toBeLessThan(b.max)
    }
  })

  it('derives the old kind of project and the Notebook folder', () => {
    expect(typeOf({})).toBe('novel')
    expect(typeOf({ shape: 'collection' })).toBe('short-stories')
    expect(typeOf({ genre: 'memoir' })).toBe('memoir')
    expect(typeOf({ fiction: false })).toBe('non-fiction')
    expect(notebookRoot({ fiction: false })).toBe('Research')
  })

  it('turns on a genre’s extensions, else fiction’s or non-fiction’s', () => {
    // A memoir rests on its sources; narrative non-fiction is told event by event.
    expect(defaultExtensions({ fiction: false, genre: 'memoir' })).toEqual([
      'people',
      'places',
      'timeline',
      'sources',
    ])
    expect(defaultExtensions({ fiction: false, genre: 'narrative' })).toEqual([
      'sources',
      'ideas',
      'people',
      'places',
      'timeline',
    ])
    expect(defaultExtensions({ fiction: true, genre: 'romance' })).toEqual([
      'people',
      'places',
      'timeline',
    ])
    expect(defaultExtensions({ fiction: true, genre: null })).toEqual([
      'people',
      'places',
      'timeline',
    ])
    expect(defaultExtensions({ fiction: false, genre: null })).toEqual(['sources', 'ideas'])
  })

  it('adds the series’ extensions to the book’s own, in one order', () => {
    expect(
      extensionsOn({ extensions: ['languages', 'people'] }, { extensions: ['places'] }),
    ).toEqual(['people', 'places', 'languages'])
    expect(extensionsOn({ extensions: ['nope'] })).toEqual([])
  })

  it('shows only the kinds and details of what is on', () => {
    const p = { extensions: ['people', 'languages'] }
    expect(entryKindsOn(p)).toEqual(['character', 'group', 'app', 'language'])
    expect(kindsOn(p)).toContain('picture')
    expect(kindsOn(p)).not.toContain('diagram')
    expect(kindsOn({ extensions: ['diagrams'] })).toEqual([
      'diagram',
      'mindmap',
      'picture',
      'custom',
    ])
    expect(entryKindsOn({ extensions: ['diagrams'] })).toEqual([])
    expect(detailOn('pov', p)).toBe(true)
    expect(detailOn('location', p)).toBe(false)
    expect(detailOn('status', {})).toBe(true)
    expect(viewOn('map', p)).toBe(true)
    expect(viewOn('trackers', p)).toBe(false)
  })

  it('starts a book with its genre’s passes', () => {
    expect(startingPasses({ format: 'prose', fiction: true, genre: 'romance' })).toEqual([
      'structure',
      'scene',
      'character',
      'dialogue',
      'tension',
      'line',
      'proof',
    ])
    expect(startingPasses({ format: 'prose', fiction: false, genre: null })).toContain('fact-check')
    expect(startingPasses({ format: 'poetry', fiction: true, genre: null })).toEqual([
      'sound',
      'line',
      'proof',
    ])
  })

  it('writes the settings and extensions into a new project', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Tides',
      language: 'en',
      book: { fiction: false, genre: 'how-to' },
    })
    expect(v.project).toMatchObject({ fiction: false, genre: 'how-to', format: 'prose' })
    expect(v.project.extensions).toEqual(['sources', 'ideas'])
    expect(await v.fs.exists('Research')).toBe(true)
  })
})

describe('making a book', () => {
  it('starts a romance with its passes, structures and target', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Tides',
      language: 'en',
      book: { genre: 'romance' },
      start: true,
    })
    expect(v.project.passes?.map((p) => p.id)).toEqual(startingPasses(bookOf(v.project)))
    expect(v.project.passes?.every((p) => p.state === 'todo')).toBe(true)
    expect(v.project.structure).toBe('romancing-the-beat')
    expect(v.project.scene_structure).toBe('scene-and-sequel')
    expect(v.project.goals?.target).toBe(80000)
    expect(v.project.extensions).toEqual(['people', 'places', 'timeline'])
  })

  it('starts a book with no genre with the base passes only', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Notes',
      language: 'fr',
      book: { fiction: false },
      start: true,
    })
    expect(v.project.passes?.map((p) => p.id)).toContain('fact-check')
    expect(v.project.structure).toBeUndefined()
  })
})

describe('changing the settings', () => {
  it('moves the Notebook folder when the book turns non-fiction', async () => {
    const v = await Vault.create(new MemoryFs(), { title: 'Tides', language: 'en' })
    await v.fs.write('World/Characters/Mara.md', '---\ntype: character\n---\n')
    expect(await saveBook(v, { genre: 'memoir', audience: 'young-adult' })).toEqual({
      moved: 'Research',
    })
    expect(v.project).toMatchObject({ fiction: false, genre: 'memoir' })
    expect(v.project.audience).toBe('young-adult')
    expect(await v.fs.exists('Research/Characters/Mara.md')).toBe(true)
    expect(await saveBook(v, { notebook: 'Notebook' })).toEqual({ moved: null })
    expect(v.project.notebook).toBe('Notebook')
  })

  it('takes the paths of the Notebook’s files along when its folder moves', async () => {
    const v = await Vault.create(new MemoryFs(), { title: 'Tides', language: 'en' })
    let w = await World.open(v.fs, notebookRoot(v.project))
    const e = await w.create('character', 'Mara', {})
    await w.addMedia(e.id, 'face front.png', new Uint8Array([1, 2]))
    const b = await w.createBoard('Uploads')
    await w.addToBoard(b.id, 'notes.pdf', new Uint8Array([3]))
    // A link in a body, URL-encoded, and words that only look like a path.
    const page = await w.create('place', 'Read me', {})
    await w.update(
      page.id,
      {},
      'See ![face](World/Characters/assets/face%20front.png). The World/ of it, and World/Nope.png.',
    )
    await v.fs.write(
      SETTING_UP_FILE,
      JSON.stringify({ files: [{ path: 'World/Media/assets/notes.pdf' }] }),
    )
    // A whiteboard's image.
    await v.fs.write(
      'World/Whiteboards/Plan.canvas',
      JSON.stringify({ nodes: [{ type: 'file', file: 'World/Media/assets/notes.pdf' }] }),
    )
    expect(await saveBook(v, { fiction: false })).toEqual({ moved: 'Research' })
    expect(await v.fs.read('Research/Whiteboards/Plan.canvas')).toContain(
      '"file":"Research/Media/assets/notes.pdf"',
    )
    w = await World.open(v.fs, notebookRoot(v.project))
    const media = w.find('Mara')!.media
    expect(media).toEqual(['Research/Characters/assets/face front.png'])
    const items = w.boards[0]!.items.map((i) => i.file)
    expect(items).toEqual(['Research/Media/assets/notes.pdf'])
    for (const p of [...media, ...items]) expect(await v.fs.exists(p)).toBe(true)
    expect(w.find('Read me')!.body.trim()).toBe(
      'See ![face](Research/Characters/assets/face%20front.png). The World/ of it, and World/Nope.png.',
    )
    expect(await v.fs.read(SETTING_UP_FILE)).toContain('Research/Media/assets/notes.pdf')
    expect(movedPath('World/Media/a.png', 'World', 'Research')).toBe('Research/Media/a.png')
    expect(movedPath('Notes/a.md', 'World', 'Research')).toBe('Notes/a.md')
  })

  it('drops the grades set by hand when the readers change, and keeps the rest', async () => {
    const v = await Vault.create(new MemoryFs(), { title: 'Tides', language: 'en' })
    await v.saveProject({ prose: { targetGrade: 11, floorGrade: 2, echoWindow: 40 } } as never)
    await saveBook(v, { notebook: 'Notebook' })
    expect(ownReadingLevel(v.project)).toBe(true)
    await saveBook(v, { audience: 'middle-grade' })
    expect(ownReadingLevel(v.project)).toBe(false)
    expect(readProse(v.project)).toMatchObject({ targetGrade: 6, floorGrade: 3, echoWindow: 40 })
  })

  it('turns an extension off, and clears its scene values when asked', async () => {
    const v = await Vault.create(new MemoryFs(), { title: 'Tides', language: 'en' })
    const s = await v.createScene(v.manuscript.id, 'One')
    await v.updateMeta(s.id, { location: '[[Quay]]', pov: '[[Mara]]' })
    expect(extensionUse(v, 'places', [{ kind: 'place' }, { kind: 'character' }])).toEqual({
      scenes: 1,
      entries: 1,
    })
    expect(await setExtension(v, 'places', false)).toBe(0)
    expect(v.project.extensions).toEqual(['people', 'timeline'])
    expect(v.node(s.id)!.meta.location).toBe('[[Quay]]')
    await setExtension(v, 'places', true)
    expect(await setExtension(v, 'places', false, { clean: true })).toBe(1)
    expect(v.node(s.id)!.meta.location).toBeUndefined()
    expect(v.node(s.id)!.meta.pov).toBe('[[Mara]]')
  })
})

describe('kinds', () => {
  it('reads people and organisations as characters and groups', () => {
    expect(kindOf('person', 'Anywhere')).toBe('character')
    expect(kindOf(undefined, 'People')).toBe('character')
    expect(kindOf(undefined, 'Organisations')).toBe('group')
    expect(kindOf('place', 'Book one')).toBe('place')
    expect(kindOf(undefined, 'Book one')).toBe('custom')
  })

  it('gives a real person non-fiction fields', () => {
    expect(kindFields('character', false).map((f) => f.key)).toContain('consent')
    expect(kindFields('character').map((f) => f.key)).toContain('arc')
  })
})

describe('a scene’s format', () => {
  it('is its own when it has one, else the book’s', () => {
    expect(sceneFormat({}, { format: 'prose' })).toBe('prose')
    expect(sceneFormat({ format: 'screenplay' }, { format: 'prose' })).toBe('screenplay')
    expect(sceneFormat({ format: 'opera' }, { format: 'prose' })).toBe('prose')
    expect(ownFormat({ format: 'screenplay' }, { format: 'prose' })).toBe(true)
    expect(ownFormat({ format: 'prose' }, { format: 'prose' })).toBe(false)
    expect(isBookFormat('stage-play')).toBe(true)
  })
})

describe('names', () => {
  it('calls chapters stories, essays or poems when they are independent', () => {
    expect(bookNames({}).chapter).toBe('chapter')
    expect(bookNames({ shape: 'collection' }).chapter).toBe('story')
    expect(bookNames({ shape: 'collection', fiction: false }).chapter).toBe('essay')
    expect(bookNames({ shape: 'collection', format: 'poetry' }).chapter).toBe('poem')
    expect(bookNames({ fiction: false }).scene).toBe('section')
    expect(
      bookNames({ names: { chapter: 'essay', scene: 'scene' }, fiction: false }),
    ).toMatchObject({
      chapter: 'essay',
      scene: 'scene',
      own: { chapter: true, scene: true },
    })
  })

  it('renames the chapters Shiro named when the chapters turn independent, and keeps the writer’s', async () => {
    const v = await Vault.create(new MemoryFs(), { title: 'Tides', language: 'en' })
    await v.createFolder(v.manuscript.id, 'Chapter 1', undefined, { auto: true })
    await v.createFolder(v.manuscript.id, 'The Crossing')
    await v.createFolder(v.manuscript.id, 'Chapter 3', undefined, { auto: true })
    await saveBook(v, { shape: 'collection' })
    const titles = () => v.manuscript.children.map((c) => c.title)
    expect(titles()).toEqual(['Story 1', 'The Crossing', 'Story 3'])
    expect(v.chapterTitle(4)).toBe('Story 4')
    await saveNames(v, { chapter: 'poem' })
    expect(titles()).toEqual(['Poem 1', 'The Crossing', 'Poem 3'])
    await saveNames(v, { chapter: null })
    expect(titles()).toEqual(['Story 1', 'The Crossing', 'Story 3'])
    await saveBook(v, { shape: 'book' })
    expect(titles()).toEqual(['Chapter 1', 'The Crossing', 'Chapter 3'])
  })

  it('names new scenes with the book’s word, in its language', async () => {
    const v = await Vault.create(new MemoryFs(), { title: 'Marées', language: 'fr' })
    expect(v.newSceneTitle()).toBe('Nouvelle scène')
    await saveBook(v, { fiction: false })
    expect(v.newSceneTitle()).toBe('Nouvelle section')
    await saveBook(v, { shape: 'collection' })
    expect(v.chapterTitle(2)).toBe('Essai 2')
  })
})

describe('chapter labels in a collection', () => {
  it('uses the book’s word, with the right gender in French', async () => {
    const { chapterLabel } = await import('../src/compile/book')
    expect(chapterLabel(1, 'word', 'en', 'story')).toBe('Story One')
    expect(chapterLabel(21, 'word', 'en', 'essay')).toBe('Essay Twenty-One')
    expect(chapterLabel(1, 'word', 'fr', 'story')).toBe('Première nouvelle')
    expect(chapterLabel(1, 'word', 'fr', 'essay')).toBe('Premier essai')
    expect(chapterLabel(2, 'word', 'fr', 'poem')).toBe('Deuxième poème')
    expect(chapterLabel(3, 'number', 'fr', 'story')).toBe('Nouvelle 3')
    expect(chapterLabel(4, 'roman', 'en', 'story')).toBe('IV')
    expect(chapterLabel(1, 'word', 'en')).toBe('Chapter One')
  })
})

describe('lengths in words', () => {
  it('takes the genre’s target, else a novel’s or a non-fiction book’s', () => {
    expect(targetOf({ fiction: true, genre: 'horror' })).toBe(80000)
    expect(targetOf({ fiction: true, genre: null })).toBe(80000)
    expect(targetOf({ fiction: false, genre: null })).toBe(60000)
    expect(chapterWordsOf({ genre: 'how-to' })).toBe(3000)
    expect(chapterWordsOf({ genre: null })).toBe(CHAPTER_WORDS_DEFAULT)
  })

  it('offers three lengths around a base, rounded to 5,000, and the one chosen if another', () => {
    expect(lengthsAround(80000)).toEqual([50000, 80000, 110000])
    expect(lengthsAround(80000, 72000)).toEqual([50000, 72000, 80000, 110000])
    expect(lengthsAround(5000)).toEqual([5000])
  })
})
