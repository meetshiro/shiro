import { newId, Vault, type ProjectFile, type VaultFs } from '@shiro/core'
import { useOnboardingStore, type FirstRunAnswers } from '../stores/onboarding'
import { useWorkspaceStore } from '../stores/workspace'
import { guideVault } from './samples/guide'
import { heronVault } from './samples/heron'
import { novelVault } from './samples/novel'
import { practicalVault } from './samples/practical'

/**
 * The sample books, by sample id: two pairs of one book of non-fiction and one novel. The first
 * run gives the practical guide and "The Light at Heron Point"; the field guide to Shiro and AI
 * with "The Margin" are kept for the writers older builds gave them to.
 */
export const SAMPLES = {
  guide: guideVault,
  novel: novelVault,
  practical: practicalVault,
  heron: heronVault,
} as const
export type SampleId = keyof typeof SAMPLES

/** A sample's files: text, or bytes for pictures. */
export type SampleFiles = Record<string, string | Uint8Array>

/** The non-fiction samples; the others are novels. */
const NONFICTION: Record<SampleId, boolean> = {
  guide: true,
  novel: false,
  practical: true,
  heron: false,
}

/**
 * The two sets. Every first run now gives `current`, whatever its AI answer. `older` is the pair
 * earlier builds gave writers with AI on (or not answered), kept so their copies are still known.
 */
export const SAMPLE_SETS = {
  current: ['practical', 'heron'],
  older: ['guide', 'novel'],
} as const satisfies Record<string, readonly SampleId[]>

/**
 * Each sample's title as it is made: how a copy is told when this device does not know which sample
 * it is (an older build made it, or another browser or device did and Shiro Cloud lists it as one).
 */
const TITLES: Record<SampleId, string> = {
  guide: 'A Field Guide to Shiro',
  novel: 'The Margin',
  practical: 'Shiro: A Practical Guide',
  heron: 'The Light at Heron Point',
}

export function isSampleId(id: unknown): id is SampleId {
  return typeof id === 'string' && Object.hasOwn(SAMPLES, id)
}

/**
 * The samples the writer was given at the first run, as their answers keep them; the older set
 * for a writer who answered before Shiro kept it, and the current one when there are no answers
 * to keep it in. Never read from AI as it is now: switching AI in Privacy changes no sample.
 */
export function givenSamples(answers: FirstRunAnswers | null | undefined): SampleId[] {
  const ids = (answers?.samples ?? []).filter(isSampleId)
  if (ids.length) return ids
  return [...(answers ? SAMPLE_SETS.older : SAMPLE_SETS.current)]
}

/** The writer's own sample of one kind: the novel of their set, or its non-fiction. */
export function sampleOfKind(set: readonly SampleId[], nonfiction: boolean): SampleId {
  return set.find((id) => NONFICTION[id] === nonfiction) ?? (nonfiction ? 'guide' : 'novel')
}

/**
 * The copy of a sample still on the shelf, by project id, if any: one this device made, or one
 * Shiro Cloud lists as a sample (made in another browser or on another device). Told by the sample
 * id this device kept when it made it, else by its title.
 */
export function shelvedSample(
  id: SampleId,
  projects: readonly { id: string; title: string; sample?: true }[],
  samples: readonly string[],
  sampleIds: Readonly<Record<string, string>>,
): string | null {
  const p = projects.find((p) => {
    if (!samples.includes(p.id) && !p.sample) return false
    const kept = sampleIds[p.id]
    return kept ? kept === id : p.title === TITLES[id]
  })
  return p?.id ?? null
}

const asText = (v: string | Uint8Array) => (typeof v === 'string' ? v : new TextDecoder().decode(v))

/**
 * Writes a sample's files into a new project, under a fresh id, with its word count for Home.
 * Text is written as text, bytes (pictures) as bytes. Resolves to that count.
 */
export async function fillSample(files: SampleFiles, to: VaultFs): Promise<number> {
  const dirs = new Set<string>()
  for (const path of Object.keys(files)) {
    const parts = path.split('/')
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'))
  }
  for (const d of [...dirs].sort((a, b) => a.length - b.length)) await to.mkdir(d)
  let project: ProjectFile | null = null
  for (const [path, data] of Object.entries(files)) {
    if (path === '.shiro/project.json') {
      project = {
        ...(JSON.parse(asText(data)) as ProjectFile),
        id: newId(),
        createdAt: new Date().toISOString(),
      }
      continue
    }
    if (typeof data === 'string') await to.write(path, data)
    else await to.writeBytes(path, data)
  }
  if (!project) throw new Error('A sample needs its project file')
  await to.write('.shiro/project.json', `${JSON.stringify(project, null, 2)}\n`)
  const vault = await Vault.open(to, project.title)
  await vault.writeSummary()
  return vault.words
}

/**
 * Each sample's cover, a JPEG in the app's own assets: fetched from the app itself only when the
 * sample is made, so the pictures stay out of the first load.
 */
const COVERS: Partial<Record<SampleId, () => Promise<{ default: string }>>> = {
  heron: () => import('../assets/samples/heron-cover.jpg?url'),
  practical: () => import('../assets/samples/practical-cover.jpg?url'),
}

/** The sample's files with its cover at `assets/cover.jpg`; without it when it cannot load. */
async function withCover(id: SampleId, files: SampleFiles): Promise<SampleFiles> {
  const load = COVERS[id]
  if (!load) return files
  try {
    const res = await fetch((await load()).default)
    if (!res.ok) return files
    return { ...files, 'assets/cover.jpg': new Uint8Array(await res.arrayBuffer()) }
  } catch {
    return files
  }
}

/** Puts one sample book on the shelf, as a real book the writer can change or delete. */
export async function openSample(id: SampleId): Promise<string | null> {
  const workspace = useWorkspaceStore()
  const onboarding = useOnboardingStore()
  const files = await withCover(id, SAMPLES[id]())
  const project = JSON.parse(asText(files['.shiro/project.json']!)) as ProjectFile
  let words = 0
  // The book is listed before it is known as a sample: the checklist waits until it is.
  onboarding.shelving++
  let made: string | null
  try {
    made = await workspace.create({
      title: project.title,
      type: project.fiction === false ? 'non-fiction' : 'novel',
      language: project.language,
      origin: 'sample',
      fill: async (fs) => (words = await fillSample(files, fs)),
    })
    if (made) onboarding.addSample(made, id)
  } finally {
    onboarding.shelving--
  }
  if (!made) return null
  // Shiro Cloud counts a book's words when it stores the book, a few seconds after the files
  // arrive, so the list fetched just now says 0: show the count this device made meanwhile, and
  // ask again once the server has caught up.
  shown(made, words)
  setTimeout(() => void workspace.refresh().then(() => shown(made, words)), 15_000)
  return made
}

/** A sample still listed with fewer words than it was made with takes its own count. */
function shown(id: string, words: number) {
  const workspace = useWorkspaceStore()
  const i = workspace.projects.findIndex((p) => p.id === id)
  const p = workspace.projects[i]
  if (!p || p.words >= words) return
  workspace.projects = workspace.projects.map((x, j) => (j === i ? { ...x, words } : x))
}

/**
 * The first run's last step: two samples, once per device, or once per account on the web. The
 * same two for every writer, kept with the answers: the samples are never added, swapped or
 * offered again later.
 */
export async function putSamplesOnShelf() {
  const onboarding = useOnboardingStore()
  if (onboarding.shelved()) return
  const set: SampleId[] = [...SAMPLE_SETS.current]
  onboarding.giveSamples(set)
  for (const id of set) await openSample(id)
}
