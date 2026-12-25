---
template: book
name: 'Récit documentaire'
description: 'Une histoire vraie racontée comme une histoire : l’arc du récit vrai, un sujet en son cœur, les Sources sur lesquelles elle repose et un journal de recherche.'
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
