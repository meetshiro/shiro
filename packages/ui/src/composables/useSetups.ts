import { isShiroSetup, type Setup } from '@shiro/ai'
import { useI18n } from 'vue-i18n'

/**
 * How an AI Setup is named (docs/ai/setups.md): the writer's name, else Shiro's own in the
 * interface language, so Balanced reads Équilibrée in French until it is renamed.
 */
export function useSetupName() {
  const { t } = useI18n()
  return (s: Pick<Setup, 'id' | 'kind' | 'name'> | null | undefined): string =>
    !s ? '' : s.name || (isShiroSetup(s) ? t(`setups.names.${s.kind}`) : t('setups.names.balanced'))
}
