import { PROVIDERS, displayName, isFreeCloudModel, type Fallback } from '@shiro/ai'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../stores/ai'
import { useAppStoreStore } from '../stores/appStore'

/**
 * The line for a request that moved to the next model of its chain, in the AI history
 * (Settings › AI, pick 4A): "Ran on Claude Sonnet 5.5 · Shiro. Your Anthropic key hit its
 * limit."
 */
export function useFallbackLine() {
  const text = useFallbackText()
  return (f: Fallback): string => text(f).line
}

/**
 * The line, and its reason alone ("Your OpenRouter key isn’t connected."), which the context
 * inspector shows under Sent to.
 */
export function useFallbackText() {
  const { t } = useI18n()
  const ai = useAiStore()
  const shop = useAppStoreStore()
  const providerName = (id: Fallback['to']['provider']) =>
    (id === 'custom' && ai.providers.custom?.label) || PROVIDERS[id].name
  return (f: Fallback): { line: string; why: string } => {
    const source =
      f.to.route === 'local'
        ? t('fallback.local')
        : f.to.provider === 'shiro'
          ? 'Shiro'
          : t('fallback.key', { provider: providerName(f.to.provider) })
    const model = displayName(f.from.provider, f.from.modelId)
    // What the free allowance did not run: a model outside its list, or else it was Max.
    const needsPlan = isFreeCloudModel(f.from.modelId)
      ? t('fallback.shiroMax')
      : t('fallback.onShiro', { model })
    const who =
      f.from.route === 'key'
        ? t('fallback.yourKey', { provider: providerName(f.from.provider) })
        : f.from.provider === 'shiro' && f.why === 'credits'
          ? t('fallback.shiroCredits')
          : f.from.provider === 'shiro' && f.why === 'plan'
            ? needsPlan
            : model
    const why = t(`fallback.why.${f.why === 'plan' && !shop.offersPlans ? 'planStore' : f.why}`, {
      who,
    })
    return {
      line: t('fallback.line', { model: displayName(f.to.provider, f.to.modelId), source, why }),
      why,
    }
  }
}
