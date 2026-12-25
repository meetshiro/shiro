import { parseBookTemplate, type BookTemplate } from '../../src'

/**
 * A small book template with subtemplates (docs/templates/README.md, “Subtemplates”): its own
 * chapter, scenes, entry and note in both languages (the chapter naming one of the scenes and the
 * note), one scene of its own that clashes with the library's Meet cute, a binder that names three
 * of the library's templates, and an answer with a subtemplate and a default of its own.
 */
export const HARBOUR: Record<string, string> = {
  'template.md': `---
template: book
name: Harbour
genre: romance
start: chapters
subtemplates:
  chapters: [harbour-chapter]
  scenes: [storm, meet-cute]
  entries: [keeper]
  notes: [tide-table]
defaults:
  chapter: harbour-chapter
  scene: storm
  note: null
  entry:
    character: keeper
  role:
    lead: keeper
ask:
  - id: timeline
    question: One timeline or two?
    choices:
      - id: one
        label: One
      - id: two
        label: Two
        subtemplates:
          scenes: [then]
        defaults:
          scene: then
---
`,
  'binder.yaml': `chapters:
  - title: Chapter 1
    scenes:
      - { title: The letter, template: letter }
notes:
  - { title: Premise, template: premise }
cast:
  - { name: Lead 1, template: romance-lead, role: lead, slot: cast.lead-1 }
`,
  'chapters/harbour-chapter.md': `---
template: chapter
name: Harbour chapter
description: Two scenes, one for each of them.
for: [romance]
scenes:
  - { title: 'Scene 1', pov: cast.lead-1, label: Harbour, synopsis: 'Why is {{cast.lead-1}} back?' }
  - title: Scene 2
    pov: Mara
    template: storm
    values: { tension: 3 }
    field_defs:
      - { key: tension, name: Tension, type: number }
notes:
  - { title: Loose ends, template: tide-table, slot: note.loose-ends }
---

> What does {{pov}} want from {{chapter}}?

> What has changed by its end?
`,
  'chapters/harbour-chapter.fr.md': `---
template: chapter
name: Chapitre du port
for: [romance]
scenes:
  - { title: 'Scène 1', pov: cast.lead-1, label: Port }
  - { title: 'Scène 2', pov: Mara, template: storm }
---

> Que veut {{pov}} dans {{chapter}} ?
`,
  'scenes/storm.md': `---
template: scene
name: Storm
label: Storm
status: To write
---

> What does the storm keep them from?
`,
  'scenes/storm.fr.md': `---
template: scene
name: Tempête
label: Tempête
status: À écrire
---

> Qu’est-ce que la tempête les empêche de faire ?
`,
  'scenes/then.md': `---
template: scene
name: Then
label: Then
---

> What year is it, and who are they then?
`,
  'scenes/meet-cute.md': `---
template: scene
name: Meet cute
---

> Who sees the other first, in the rain?
`,
  'entries/keeper.md': `---
template: entry
name: Lighthouse keeper
kind: character
fields:
  light: What does the light mean to them?
---
`,
  'entries/keeper.fr.md': `---
template: entry
name: Gardien de phare
kind: character
fields:
  light: Que représente le phare pour cette personne ?
---
`,
  'notes/tide-table.md': `---
template: note
name: Tide table
---

> When is high water, and what does it cover?
`,
}

/** Harbour, read in `language`. */
export function harbour(language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en'): BookTemplate {
  const r = parseBookTemplate(HARBOUR, 'harbour', language)
  if (!r.template || r.problems.length) throw new Error(r.problems.join('; '))
  return r.template
}
