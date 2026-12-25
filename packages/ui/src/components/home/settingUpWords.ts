import type { ProjectSummary } from '@shiro/core'
import { stageOf } from '../../stores/start'

/**
 * What Home says of a book being set up: "Setting up · Characters", the step's own title, else,
 * where none was kept (an encrypted book, a book just started From an idea), With AI's stage named
 * from the step.
 */
export function settingUpWords(
  s: NonNullable<ProjectSummary['settingUp']>,
  t: (key: string, values?: Record<string, unknown>) => string,
) {
  if (s.label) return t('home.settingUp.step', { step: s.label })
  if (s.by === 'ai')
    return t('home.settingUp.step', { step: t(`start.flow.stage.${stageOf(s.step)}`) })
  return t('home.settingUp.plain')
}
