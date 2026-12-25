import { SETUP_KIND_ICON, type SetupIcon } from '@shiro/core'
import type { Setup } from '@shiro/ai'
import {
  Coffee,
  Compass,
  Feather,
  Flame,
  Gem,
  Laptop,
  Leaf,
  Lightbulb,
  Moon,
  Mountain,
  PenLine,
  Scale,
  Shield,
  Sparkles,
  Star,
  Zap,
} from 'lucide-vue-next'
import type { Component } from 'vue'

/** The icon an AI Setup can show (SETUP_ICONS), drawn. */
export const SETUP_ICON_COMPONENTS: Record<SetupIcon, Component> = {
  laptop: Laptop,
  scale: Scale,
  gem: Gem,
  sparkles: Sparkles,
  feather: Feather,
  'pen-line': PenLine,
  leaf: Leaf,
  moon: Moon,
  flame: Flame,
  zap: Zap,
  shield: Shield,
  coffee: Coffee,
  star: Star,
  mountain: Mountain,
  compass: Compass,
  lightbulb: Lightbulb,
}

/** The icon a setup shows: the writer's, else its kind's (a laptop for Local, scales, a gem). */
export function setupIconOf(s: Pick<Setup, 'kind' | 'icon'> | null | undefined): SetupIcon {
  return s?.icon ?? SETUP_KIND_ICON[s?.kind ?? 'balanced']
}

/** The drawn icon of a setup. */
export function setupIconComponent(s: Pick<Setup, 'kind' | 'icon'> | null | undefined): Component {
  return SETUP_ICON_COMPONENTS[setupIconOf(s)]
}
