import { RATING_MAX, type SceneFieldDef, type SceneFieldValue } from '@shiro/core'
import { useI18n } from 'vue-i18n'

/** A custom field's value as Board cards and List mode show it (docs/fields). */
export function useFieldFormat() {
  const { t, n, d } = useI18n()
  return (def: SceneFieldDef, value: SceneFieldValue): string => {
    switch (def.type) {
      case 'checkbox':
        return value ? t('fields.yes') : ''
      case 'rating':
        return t('fields.ratingValue', { n: Number(value), max: RATING_MAX })
      case 'number':
        return n(Number(value))
      case 'date': {
        const at = new Date(`${String(value)}T00:00:00`)
        return Number.isNaN(at.getTime()) ? String(value) : d(at, 'day')
      }
      default:
        return Array.isArray(value) ? value.join(', ') : String(value)
    }
  }
}
