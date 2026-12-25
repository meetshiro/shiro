import { cloudToolOf, type AgentToolId } from '../settings/agentTools'

/**
 * How an outside agent looks where Shiro shows its work (the strip under a scene's title, the
 * header's presence stack, the card when it makes a take): its maker's mark and colour, from the
 * name it connected with. An agent Shiro does not know keeps Shiro's AI colour and its initial.
 */
export interface AgentBrand {
  /** The mark to draw: a tool AgentMark knows, or OpenAI's for ChatGPT. */
  mark: AgentToolId | 'openai' | null
  /** The `data-agent` the styles colour by. */
  tone: 'claude' | 'openai' | 'gemini' | 'cursor' | 'other'
}

export function agentBrand(name: string): AgentBrand {
  const n = name.toLowerCase()
  if (n.includes('chatgpt') || n.includes('openai')) return { mark: 'openai', tone: 'openai' }
  const tool = cloudToolOf(name)
  switch (tool) {
    case 'claude-code':
    case 'claude-desktop':
      return { mark: 'claude-desktop', tone: 'claude' }
    case 'codex':
      return { mark: 'codex', tone: 'openai' }
    case 'gemini':
      return { mark: 'gemini', tone: 'gemini' }
    case 'cursor':
      return { mark: 'cursor', tone: 'cursor' }
    case 'cline':
      return { mark: 'cline', tone: 'other' }
    default:
      return { mark: null, tone: 'other' }
  }
}
