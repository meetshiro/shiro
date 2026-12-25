import type { ModelHandle } from '../agent/harness'
import { complete } from '../types'
import { BUILTIN_ACTION_FILES } from './builtin-actions'
import { BASE_VARIABLES, parseAction, type Action, type ActionProblem } from './format'

/** What came back when the writer described an action: its file, read, or what is wrong with it. */
export type ActionDraft =
  | { ok: true; text: string; action: Action }
  | { ok: false; text: string; problems: ActionProblem[] }

const SYSTEM =
  'You write action files for Shiro, a book-writing app. An action file is Markdown with YAML front matter, then the prompt Shiro sends to the model. Answer with the file only, no code fences, no comment.'

/** Shiro's own files the model reads as examples: one of each kind it is likely to be asked for. */
const EXAMPLES = ['tighter.md', 'continue.md', 'pacing.md', 'brainstorm.md']

/** The prompt that asks for one action file from the writer's words. */
export function draftPrompt(request: string, ids: string[] = []): string {
  const examples = EXAMPLES.map((f) => BUILTIN_ACTION_FILES[f])
    .filter(Boolean)
    .join('\n\n---8<---\n\n')
  return [
    'Write one Shiro action file that does what the writer asks.',
    'The front matter has: id (lowercase words joined by hyphens), kind (write, rewrite, analyze or chat), title and title_fr (short, sentence case, English then French), description and description_fr (one sentence each), surfaces (where it shows: write-bar, slash, selection, analyze, chat, command), input (selection: required, optional or none; scope: cursor, selection, scene or chapter), and for analyze an output (to: comments, fields or report).',
    'A rewrite works on the selection (selection: required, scope: selection, surfaces [selection, command]) and its prompt ends with the passage between <<< and >>>. A write continues from the caret (scope: cursor). An analyze reads a scene or a chapter and leaves comments. A chat answers in the chat.',
    `The prompt is in English, addressed to the model, and uses variables in double braces: ${BASE_VARIABLES.join(', ')}. Filters: words, paragraphs, list, default. It always ends its instructions with "Write in {{language}}." when it writes text, and keeps the writer's meaning, point of view, tense and names.`,
    ids.length ? `These ids are taken: ${ids.join(', ')}. Pick another.` : '',
    `Examples of Shiro's own files:\n\n${examples}`,
    `What the writer asks for:\n<<<\n${request.trim()}\n>>>`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** The file from a model's answer: no fences, no words before the front matter. */
export function draftText(answer: string): string {
  let t = answer.trim()
  const fenced = /^```[\w-]*\n([\s\S]*?)\n```$/.exec(t)
  if (fenced) t = fenced[1]!.trim()
  const start = t.indexOf('---')
  if (start > 0) t = t.slice(start)
  return `${t.trim()}\n`
}

/** Reads a drafted file as the writer's own action. */
export function readDraft(text: string, plugin: 'library' | 'project' = 'library'): ActionDraft {
  const r = parseAction(text, { plugin })
  return r.ok ? { ok: true, text, action: r.action } : { ok: false, text, problems: r.problems }
}

/**
 * Drafts an action from the writer's description (AI spec section 9): the model writes the whole
 * file, which is then read like any action file. Nothing is saved; the writer adds it or edits it.
 */
export async function draftAction(
  m: ModelHandle,
  request: string,
  opts: { ids?: string[]; plugin?: 'library' | 'project'; signal?: AbortSignal } = {},
): Promise<ActionDraft> {
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [{ text: SYSTEM }],
      messages: [
        { role: 'user', content: [{ type: 'text', text: draftPrompt(request, opts.ids) }] },
      ],
      temperature: 0.4,
      maxTokens: 1500,
      effort: 'low',
    },
    opts.signal,
  )
  return readDraft(draftText(res.text), opts.plugin)
}
