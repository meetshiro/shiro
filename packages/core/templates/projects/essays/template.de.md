---
template: book
name: 'Essays'
description: 'Eine Essaysammlung: ein Kapitel für jeden Essay, mit einer Notiz zu der These, die er vertritt.'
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
