import { Gem, Shapes, Users } from 'lucide-vue-next'
import { describe, expect, it } from 'vitest'
import { customKindIcon, KIND_ICONS } from '../src/components/world/kindIcons'

// A kind of the writer's own shows its icon wherever a kind does (docs/templates/README.md,
// “Kinds”): Fantasy's Magic and Faction come with theirs, from the set Shiro's kinds use.

describe('the icon of a kind of the writer’s own', () => {
  it('is the one its file names, from the set Shiro’s kinds use, else the plain one', () => {
    expect(customKindIcon({ icon: 'gem' })).toBe(Gem)
    expect(customKindIcon({ icon: 'users' })).toBe(Users)
    expect(customKindIcon({ icon: 'rocket' })).toBe(Shapes)
    expect(customKindIcon({})).toBe(KIND_ICONS.custom)
    expect(customKindIcon(null)).toBe(Shapes)
  })
})
