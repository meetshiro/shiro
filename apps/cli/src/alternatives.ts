// `shiro alternatives`: a scene's alternatives from the command line (docs/alternatives/README.md),
// the same actions as the app and the agents' `alternatives` tool.
import {
  createAlternative,
  deleteAlternative,
  findAlternative,
  listAlternatives,
  readAlternative,
  settleAlternative,
  updateAlternative,
  useAlternative,
  type Vault,
} from '@shiro/core'
import type { Io } from './run.js'

export const ALTERNATIVES_HELP = `  alternatives <project> <scene>                The scene's alternatives
      --json            Print JSON
  alternatives <project> <scene> show <name>    Print an alternative's text
  alternatives <project> <scene> new <name>     Add one, not in the book: a copy of the scene's text
      --from <name>     Copy another alternative instead (or "empty")
      --note <text>     What it tries
  alternatives <project> <scene> use <name>     Put one in the book
  alternatives <project> <scene> rename <name> <new name>
  alternatives <project> <scene> delete <name>  Delete one that is not in the book
  alternatives <project> <scene> settle <name>  Keep one; the others become kept snapshots
      --drop            Delete the others instead`

export async function alternativesCommand(
  v: Vault,
  args: string[],
  values: { json?: boolean; from?: string; note?: string; drop?: boolean },
  io: Io,
): Promise<number> {
  const [sceneRef, action = 'list', name, more] = args
  if (!sceneRef) {
    io.err('Which scene? Usage: shiro alternatives <project> <scene>')
    return 2
  }
  const t = sceneRef.trim().toLowerCase()
  const scene = v.node(sceneRef) ?? v.scenes().find((s) => s.title.toLowerCase() === t)
  if (!scene || scene.kind !== 'scene') {
    io.err(`No scene "${sceneRef}"`)
    return 1
  }
  const list = await listAlternatives(v, scene.id)
  if (action === 'list') {
    if (values.json) {
      io.out(JSON.stringify(list, null, 2))
      return 0
    }
    if (!list.length) io.out(`${scene.title} has no alternatives`)
    for (const a of list)
      io.out(`${a.inBook ? '*' : ' '} ${a.name}  ${a.words} words${a.note ? `  ${a.note}` : ''}`)
    return 0
  }
  if (!name) {
    io.err(`Which alternative? Usage: shiro alternatives <project> <scene> ${action} <name>`)
    return 2
  }
  const need = () => {
    const a = findAlternative(list, name)
    if (!a) throw new Error(`${scene.title} has no alternative "${name}"`)
    return a
  }
  switch (action) {
    case 'show':
      io.out((await readAlternative(v, scene.id, need().id)).trimEnd())
      return 0
    case 'new': {
      const a = await createAlternative(v, scene.id, {
        name,
        ...(values.from ? { from: values.from } : {}),
        ...(values.note ? { note: values.note } : {}),
        currentName: 'Original',
      })
      io.out(`Made ${a.name}, not in the book`)
      return 0
    }
    case 'use': {
      const a = await useAlternative(v, scene.id, need().id)
      io.out(`${a.name} is in the book`)
      return 0
    }
    case 'rename': {
      if (!more) {
        io.err(
          'Rename to what? Usage: shiro alternatives <project> <scene> rename <name> <new name>',
        )
        return 2
      }
      await updateAlternative(v, scene.id, need().id, { name: more })
      io.out(`Renamed ${name} to ${more}`)
      return 0
    }
    case 'delete':
      await deleteAlternative(v, scene.id, need().id)
      io.out(`Deleted ${name}`)
      return 0
    case 'settle': {
      const r = await settleAlternative(v, scene.id, need().id, { keep: !values.drop })
      io.out(`${scene.title} is settled on ${name}${r.kept ? `; ${r.kept} kept as snapshots` : ''}`)
      return 0
    }
    default:
      io.err(`Unknown action: ${action}. Use show, new, use, rename, delete or settle.`)
      return 2
  }
}
