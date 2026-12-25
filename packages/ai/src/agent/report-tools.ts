import { compareReports, listReports, pacingMap, type ReportRun } from '@shiro/core'
import { z } from 'zod'
import { findChapter, outline, type Book } from './book'
import { fail, ok, tool } from './toolkit'

/**
 * The manuscript report for agents (agent/manuscript.ts): the runs the writer made, a run's
 * letter, findings and pacing map, and what changed between two runs. Reading only: a report
 * costs credits and reads the whole book, so the writer starts one in the app, where its estimate
 * shows first.
 */

const SECTIONS = ['premise', 'structure', 'pacing', 'arcs', 'setups', 'holes', 'stops'] as const

function sceneName(b: Book) {
  const rows = new Map(outline(b).map((r) => [r.id, r]))
  return (id: string) => {
    const r = rows.get(id)
    return r ? `${r.n}. ${r.title}` : id
  }
}

function runLine(r: ReportRun): string {
  const what = r.scope.kind === 'book' ? 'whole book' : `${r.scope.ids.length} chapters`
  const readers = r.readers.length ? `, readers: ${r.readers.join(', ')}` : ''
  return `[${r.id}] ${r.at.slice(0, 10)} · ${what} · ${r.state}${readers} · ${r.chapters.length} chapters read, ${r.findings.length} findings`
}

export function reportText(b: Book, r: ReportRun, section?: string): string {
  const name = sceneName(b)
  const out = [runLine(r)]
  if (r.letter) {
    for (const s of SECTIONS) if (!section || section === s) out.push(`## ${s}\n${r.letter[s]}`)
    if (!section || section === 'priorities')
      out.push(
        `## priorities\n${r.letter.priorities
          .map(
            (p, i) =>
              `${i + 1}. ${p.text}${p.scenes.length ? ` (${p.scenes.map(name).join('; ')})` : ''}`,
          )
          .join('\n')}`,
      )
  } else out.push('The letter is not written yet.')
  if (!section || section === 'findings')
    out.push(
      `## findings\n${
        r.findings
          .map(
            (f) =>
              `- [${f.id}] ${f.kind}${f.checked ? ' (checked)' : ''}: ${f.message} · ${f.passages
                .map((p) => `${name(p.scene)}${p.quote ? ` "${p.quote}"` : ''}`)
                .join(' / ')}`,
          )
          .join('\n') || 'None.'
      }`,
    )
  if (!section || section === 'pacing')
    out.push(
      `## pacing map\n${pacingMap(r)
        .map(
          (p) =>
            `${p.title}: tension ${p.tension ?? '?'}, engagement ${p.engagement ?? '?'}${p.stop ? ', readers would stop' : ''}${p.readersStop.length ? `, stops for ${p.readersStop.join(', ')}` : ''}`,
        )
        .join('\n')}`,
    )
  return out.join('\n\n')
}

const report = tool({
  name: 'report',
  description:
    "The manuscript report: Shiro's whole-book developmental read, with an editorial letter (premise, structure, pacing, arcs, setups and payoffs, plot holes, where readers stop), findings tied to passages, a pacing map and reader personas' reactions. list: the writer's runs, newest first. read: a run's letter, findings and pacing (the newest when no id; section narrows it to premise, structure, pacing, arcs, setups, holes, stops, priorities or findings). compare: what changed between two runs (the two newest by default). start: opens Read the book in the app for the writer, the whole book or the chapters named, where its cost shows first and the writer starts it; nothing runs or costs anything until they do.",
  schema: z.object({
    action: z.enum(['list', 'read', 'compare', 'start']),
    chapters: z
      .array(z.string())
      .optional()
      .describe('For start: the chapters to read, by title; the whole book when left out.'),
    id: z.string().optional().describe('For read: the run; for compare: the newer run.'),
    older: z.string().optional().describe('For compare: the older run.'),
    section: z
      .enum([...SECTIONS, 'priorities', 'findings'])
      .optional()
      .describe('For read: one part of the run.'),
  }),
  async run(i, ctx) {
    const b = ctx.book
    if (i.action === 'start') {
      const ids: string[] = []
      for (const ref of i.chapters ?? []) {
        const c = findChapter(b, ref)
        if (!c) return fail(`No chapter "${ref}".`)
        ids.push(c.folderId ?? c.id)
      }
      const scope = ids.length ? { kind: 'chapters' as const, ids } : { kind: 'book' as const }
      if (!b.hooks?.openReport?.(scope))
        return fail('Only the writer can start a report, from Read the book in the app.')
      return ok(
        'Read the book is open for the writer, with what it reads and costs. Nothing runs until they start it; say so, and that the letter will be in the report when it is done.',
        'Opened Read the book',
      )
    }
    const runs = await listReports(b.vault.fs)
    if (!runs.length)
      return ok(
        'No manuscript report yet. The writer starts one in the app (Read the book), where its cost shows first.',
        'No report yet',
      )
    if (i.action === 'list')
      return ok(
        runs.map(runLine).join('\n'),
        `Listed ${runs.length} ${runs.length === 1 ? 'report' : 'reports'}`,
      )
    if (i.action === 'read') {
      const r = i.id ? runs.find((x) => x.id === i.id) : runs[0]
      if (!r) return fail(`No report "${i.id}". List them first.`)
      return ok(reportText(b, r, i.section), `Read the report of ${r.at.slice(0, 10)}`)
    }
    const done = runs.filter((r) => r.state === 'done')
    const newer = i.id ? runs.find((x) => x.id === i.id) : done[0]
    const older = i.older ? runs.find((x) => x.id === i.older) : done.find((r) => r !== newer)
    if (!newer || !older) return fail('Two finished reports are needed to compare.')
    const c = compareReports(older, newer)
    const lines = [
      `${older.at.slice(0, 10)} → ${newer.at.slice(0, 10)}`,
      `Fixed (${c.fixed.length}): ${c.fixed.map((f) => f.message).join('; ') || 'none'}`,
      `New (${c.added.length}): ${c.added.map((f) => f.message).join('; ') || 'none'}`,
      `Still there (${c.kept.length}): ${c.kept.map((f) => f.message).join('; ') || 'none'}`,
      c.paid.length ? `Setups now paid off: ${c.paid.join('; ')}` : '',
      ...c.chapters.map(
        (x) =>
          `${x.title}: ${x.changed ? 'revised' : 'same text'}, tension ${x.tension[0] ?? '?'} → ${x.tension[1] ?? '?'}, engagement ${x.engagement[0] ?? '?'} → ${x.engagement[1] ?? '?'}`,
      ),
    ]
    return ok(lines.filter(Boolean).join('\n'), 'Compared two reports')
  },
})

export const REPORT_TOOLS = [report] as const
