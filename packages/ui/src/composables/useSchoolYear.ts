import { readingBand, readProse } from '@shiro/core'
import { useI18n } from 'vue-i18n'

/**
 * Reading grades as school years (the prose report's scale): US grades in English, French
 * classes in French. `level` reads a project's reading level as a phrase: "Grade 9 or lower",
 * "Grade 3 to 6".
 */
export function useSchoolYear() {
  const { t } = useI18n()
  function schoolYear(grade: number) {
    const g = Math.max(1, Math.round(grade))
    if (g >= 17) return t('prose.school.graduate')
    if (g >= 13) return t('prose.school.college')
    return t(`prose.school.g${g}`)
  }
  function levelOf(floor: number, target: number) {
    return floor > 0
      ? t('book.levelBand', { from: schoolYear(floor), to: schoolYear(target) })
      : t('book.levelMax', { to: schoolYear(target) })
  }
  /** The level the project's prose settings aim at: the readers', or the writer's own. */
  function level(project: object) {
    const s = readProse(project)
    return levelOf(s.floorGrade, s.targetGrade)
  }
  /** The level the project's readers alone set. */
  function readersLevel(project: { audience?: unknown }) {
    const b = readingBand(project)
    return levelOf(b.min ?? 0, b.max)
  }
  return { schoolYear, levelOf, level, readersLevel }
}
