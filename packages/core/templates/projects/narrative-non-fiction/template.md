---
template: book
name: 'Narrative non-fiction'
description: 'A true story told as a story: the true story arc, a subject at its heart, the Sources it rests on and a research log.'
genre: narrative
structure: true-story
start: chapters
subtemplates:
  scenes: [scene-from-the-record, the-context, reflection]
  entries: [subject, source]
  notes: [research-log]
defaults:
  scene: null
  entry:
    source: source
  role:
    lead: subject
---
