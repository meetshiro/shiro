import type { EntryKind } from '@shiro/core'
import {
  BookMarked,
  CalendarClock,
  Calendar,
  EyeOff,
  Gem,
  Image,
  Languages,
  Smartphone,
  Lightbulb,
  MapPin,
  Quote,
  Scroll,
  Shapes,
  UserRound,
  Users,
  Workflow,
  BrainCircuit,
  Presentation,
} from 'lucide-vue-next'
import type { Component } from 'vue'

/** The icon of each kind of World and Research entry, wherever a kind is offered or listed. */
export const KIND_ICONS: Record<EntryKind, Component> = {
  character: UserRound,
  place: MapPin,
  item: Gem,
  group: Users,
  lore: Scroll,
  event: CalendarClock,
  source: BookMarked,
  claim: Quote,
  idea: Lightbulb,
  secret: EyeOff,
  calendar: Calendar,
  language: Languages,
  app: Smartphone,
  diagram: Workflow,
  mindmap: BrainCircuit,
  picture: Image,
  whiteboard: Presentation,
  custom: Shapes,
}

/** The icons a kind of the writer's own can have, by their Lucide names: those Shiro's kinds use. */
const BY_NAME: Record<string, Component> = {
  'user-round': UserRound,
  'map-pin': MapPin,
  gem: Gem,
  users: Users,
  scroll: Scroll,
  'calendar-clock': CalendarClock,
  'book-marked': BookMarked,
  quote: Quote,
  lightbulb: Lightbulb,
  'eye-off': EyeOff,
  calendar: Calendar,
  languages: Languages,
  smartphone: Smartphone,
  workflow: Workflow,
  'brain-circuit': BrainCircuit,
  image: Image,
  presentation: Presentation,
  shapes: Shapes,
}

/** A kind of the writer's own's icon (`icon` in its file): one of the set, else the plain one. */
export const customKindIcon = (k: { icon?: string } | null | undefined): Component =>
  (k?.icon && BY_NAME[k.icon]) || KIND_ICONS.custom
