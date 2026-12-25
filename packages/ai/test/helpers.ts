import { MemoryFs, Vault, World } from '@shiro/core'
import type { Book } from '../src'

export async function makeBook(
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): Promise<Book> {
  const fs = new MemoryFs()
  const v = await Vault.create(fs, { title: 'Salt and Silence', type: 'novel', language })
  const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
  const a = await v.createScene(ch.id, 'The Harbour')
  await v.saveScene(
    a.id,
    'Mara reached the harbour as the storm broke.\n\nShe looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.\n\n“You’re late,” Joss said.',
    {
      status: 'Draft',
      story_time: 'Day 1, dusk',
      location: '[[Port Laurent]]',
      pov: '[[Mara Vey]]',
    },
  )
  const b = await v.createScene(ch.id, 'The Wheelhouse')
  await v.saveScene(b.id, 'Rousse kept his eyes on the channel markers.', {
    story_time: 'Day 1, dusk',
    location: '[[Open water]]',
    cast: ['[[Mara Vey]]'],
  })
  await v.createScene(ch.id, 'Empty')
  await fs.mkdir('World')
  const world = await World.open(fs, 'World')
  await world.create('character', 'Mara Vey', {
    aliases: ['Mara'],
    age: { 1: 27, 2: 29 },
    role: 'Keeper',
  })
  await world.create('character', 'Joss Tamberlane', { aliases: ['Joss'] })
  await world.create('place', 'Port Laurent')
  return {
    vault: v,
    world,
    book: 1,
    series: { name: 'The Tide Keepers', total: 3 },
    cast: [{ entry: 'Mara Vey', role: 'lead' }],
  }
}

export function sceneId(b: Book, title: string): string {
  return b.vault.documents().find((n) => n.title === title)!.id
}
