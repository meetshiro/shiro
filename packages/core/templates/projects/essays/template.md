---
template: book
name: 'Essays'
description: 'A collection of essays: one chapter for each, with a note for the thesis it argues.'
genre: essays
shape: collection
start: chapters
subtemplates:
  chapters: [essay]
  scenes: [scene-from-the-record, the-argument, reflection]
  entries: [source]
  notes: [essay-thesis, research-log]
defaults:
  chapter: essay
  scene: null
  entry:
    source: source
  note: essay-thesis
---
