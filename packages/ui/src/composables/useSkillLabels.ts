import { skillDescription, skillTitle, type Skill } from '@shiro/ai'
import { useI18n } from 'vue-i18n'
import { useShiroStore } from '../stores/shiro'

/**
 * How a skill is shown: by its SKILL.md title (`title_fr` when the interface is in French), else
 * its folder name in sentence case. Built-in skills carry both languages in their SKILL.md.
 */
export function useSkillLabels() {
  const { locale } = useI18n()
  const shiro = useShiroStore()

  function title(s: Pick<Skill, 'name' | 'title' | 'titleFr'> | string): string {
    const skill =
      typeof s === 'string' ? (shiro.skills.find((x) => x.name === s) ?? { name: s }) : s
    return skillTitle(skill, locale.value)
  }
  function description(s: Pick<Skill, 'description' | 'descriptionFr'>): string {
    return skillDescription(s, locale.value)
  }
  /** Skill names (as a turn or a plan stores them) as one list for a sentence. */
  function titles(names: string[]): string {
    return names.map(title).join(', ')
  }
  return { title, description, titles }
}
