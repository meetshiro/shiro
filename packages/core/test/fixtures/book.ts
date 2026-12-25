import { bookCopy, MemoryFs, newPenName, Vault, type BookPenName, type PenName } from '../../src'

/** A small two-part novel with notes, CriticMarkup and private notes, in either language. */
export async function sampleVault(
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): Promise<Vault> {
  const fs = new MemoryFs()
  const v = await Vault.create(fs, {
    title: lang === 'fr' ? 'Le Sel et le Silence' : 'Salt and Silence',
    type: 'novel',
    language: lang,
  })
  const p1 = await v.createFolder(v.manuscript.id, lang === 'fr' ? 'Arrivée' : 'Arrival')
  const c1 = await v.createFolder(p1.id, 'The Harbour')
  const a = await v.createScene(c1.id, 'Storm')
  await v.saveScene(
    a.id,
    lang === 'fr'
      ? '« Tu es en retard », dit Joss.\n\nMara atteignit le port au moment où l’orage éclatait.%%à revoir%% Elle chercha le *ferry* partout.[^1]\n\n[^1]: Le ferry de Port-Laurent.'
      : '“You’re late,” Joss said.\n\nMara reached the harbour as the storm broke.%%check tide tables%% She looked for the *ferry* everywhere.[^1]\n\n[^1]: The Port Laurent ferry, which ran twice a day.',
  )
  const b = await v.createScene(c1.id, 'Night')
  await v.saveScene(
    b.id,
    'The lamps went out one by one.{>>too slow?<<} {--Nobody came.--}{++Nobody came for her.++}\n\n***\n\nAt dawn the water was **grey** and <u>empty</u>.',
  )
  const c2 = await v.createFolder(p1.id, 'Chapter 2')
  const c = await v.createScene(c2.id, 'Ferry')
  await v.saveScene(c.id, 'The ferry came back with [[Joss Tamberlane|Joss]] on deck.')
  const hidden = await v.createScene(c2.id, 'Cut')
  await v.saveScene(hidden.id, 'This scene is left out.', { compile: false })
  const p2 = await v.createFolder(v.manuscript.id, 'Departure')
  const c3 = await v.createFolder(p2.id, 'Open Water')
  const d = await v.createScene(c3.id, 'Sea')
  await v.saveScene(
    d.id,
    'They sailed at noon.\n\n> The sea is the same everywhere.\n\nNobody answered.',
  )
  return v
}

/** Special text blocks: a callout, verse, a letter, text messages, an attributed quote, a table. */
export const SPECIAL_SCENE = `The tide came in.

> [!tip] Before you *sail*
> Check the tide tables.[^1]

> [!verse]
> The sea is the same everywhere,
> grey at dawn and black at night.
>
> \u00a0\u00a0\u00a0\u00a0Nobody answers it.

> [!letter]
> Dear Mara,
>
> The ferry is gone.
> Do not wait for it.
>
> Love,\\
> Joss

> [!texts] Mara
> **Joss:** Where are you?
> **Mara:** At the harbour.
>
> The ferry is gone.

> [!quote]
> The sea is the same everywhere.
> — Joss Tamberlane, *Logbook*

| Port | Ferries | Fare |
| :--- | :---: | ---: |
| Port Laurent | 2 | £4 |
| Saint-Mer \\| east | 1 | £6 |

Nobody answered.

[^1]: Twice a day.
`

export async function specialVault(): Promise<Vault> {
  const v = await Vault.create(new MemoryFs(), {
    title: 'Salt and Silence',
    type: 'novel',
    language: 'en',
  })
  const ch = await v.createFolder(v.manuscript.id, 'The Harbour')
  const s = await v.createScene(ch.id, 'Storm')
  await v.saveScene(s.id, SPECIAL_SCENE)
  return v
}

/** A book's copy of a pen name with this name, for `publish.penName`. */
export const penOf = (name: string, extra: Partial<PenName> = {}): BookPenName =>
  bookCopy({ ...newPenName(name), ...extra })
