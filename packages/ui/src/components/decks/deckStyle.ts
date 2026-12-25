import type { DeckPack } from '@shiro/core'

/**
 * The deck's own light as CSS variables (docs/decks.md). The colours come from the pack, never
 * from Shiro's tokens: inside a box, the deck keeps its colours in both themes.
 */
export function deckVars(p: DeckPack): Record<string, string> {
  return {
    '--deck-ink': p.colours.ink,
    '--deck-night': p.colours.night,
    '--deck-glow': p.colours.glow,
    '--deck-deep': p.colours.deep,
  }
}
