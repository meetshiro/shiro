import { serializeFile } from '@shiro/core'
import { builtinAction } from '../actions/builtin'

/**
 * "Filled by Shiro" (docs/analysis 6.4): a copy of Shiro's `rate` analyzer that fills one field
 * from the writer's question, with the schema taken from the field's type. It is an ordinary
 * analyzer file the writer can open and edit; the field names it in `filledBy`. The field's help
 * (what it is for) goes along with the question, so the scale or the rule the writer set is kept.
 */
export const filledById = (key: string) =>
  `rate-${key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'field'}`

export function filledBySource(
  field: { key: string; name: string; help?: string },
  question: string,
): { id: string; file: string; text: string } {
  const base = builtinAction('rate')
  const id = filledById(field.key)
  const help = field.help?.trim()
  const asked = question.trim()
  const full = help && !asked.includes(help) ? `${asked}\n\n${field.name}: ${help}` : asked
  const data: Record<string, unknown> = {
    id,
    extends: `shiro/rate@${base.version ?? 1}`,
    title: field.name,
    description: question,
    run: { on: 'settle', scope: 'scene' },
    settings: [
      {
        id: 'question',
        type: 'longtext',
        label: 'Question',
        label_fr: 'Question',
        default: full,
      },
    ],
    output: { to: 'fields', fields: [field.key], write: 'fill' },
  }
  return { id, file: `${id}.md`, text: serializeFile(data, '') }
}
