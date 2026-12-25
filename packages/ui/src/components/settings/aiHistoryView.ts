import type { AiCall } from '@shiro/core'
import { displayName, type ProviderId } from '@shiro/ai'
import {
  BookOpen,
  Clapperboard,
  Image,
  MessageCircle,
  Moon,
  PenLine,
  ScanText,
  Search,
  Sparkles,
  Type,
  WandSparkles,
  Zap,
} from 'lucide-vue-next'
import type { Component } from 'vue'

// Shared by Settings › Requests and its drawer: what a call did, its icon, its model's name.

/** The places a call can run, in the order the page lists them. */
export const PLACES = ['local', 'key', 'cloud'] as const
export type Place = (typeof PLACES)[number]

const TASKS = [
  'write',
  'long',
  'rewrite',
  'analyze',
  'chat',
  'suggest',
  'open',
  'title',
  'picture',
  'background',
  'max',
] as const

/** What a call did, as a key of `settings.aiHistory.task`. */
export function taskKey(c: AiCall): string {
  // Dictation is kept as kind `speech`, task `dictation`: it has its own name.
  if (c.kind === 'speech') return 'dictation'
  if (c.kind !== 'chat') return c.kind
  return (TASKS as readonly string[]).includes(c.task ?? '') ? c.task! : 'other'
}

const ICONS: Record<string, Component> = {
  write: PenLine,
  long: BookOpen,
  rewrite: WandSparkles,
  analyze: ScanText,
  chat: MessageCircle,
  suggest: Sparkles,
  open: Sparkles,
  title: Type,
  picture: Image,
  background: Moon,
  max: Zap,
  embeddings: Search,
  image: Image,
  video: Clapperboard,
}
export const taskIcon = (key: string): Component => ICONS[key] ?? Sparkles

/** A model as people name it: "Gemma 4 E2B", not its file. */
export const modelName = (c: AiCall) => displayName(c.provider as ProviderId, c.model)

/** A provider as people name it, for the drawer's "through" line. */
const PROVIDER_NAMES: Record<string, string> = {
  llamacpp: 'llama.cpp',
  ollama: 'Ollama',
  lmstudio: 'LM Studio',
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google',
  mistral: 'Mistral',
  openrouter: 'OpenRouter',
  fal: 'fal',
  replicate: 'Replicate',
  siray: 'Siray',
  shiro: 'Shiro',
}
export const providerName = (id: string) => PROVIDER_NAMES[id] ?? id
