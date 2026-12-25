---
template: book
name: 'Essais'
description: 'Un recueil d’essais : un chapitre pour chacun, avec une note pour la thèse qu’il défend.'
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
