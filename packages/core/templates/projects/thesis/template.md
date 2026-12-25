---
template: book
name: 'Thesis'
description: 'The chapters of a thesis, sources and claims, and the statuses of supervision.'
genre: academic
extensions: [sources, ideas, people]
subtemplates:
  chapters: [literature-review, methods, results, discussion]
  scenes: [section-with-sources]
  entries: [source]
defaults:
  scene: null
  entry:
    source: source
---
