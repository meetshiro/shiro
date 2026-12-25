---
template: book
name: 'Ensayos'
description: 'Una colección de ensayos: un capítulo para cada uno, con una nota para la tesis que defiende.'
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
