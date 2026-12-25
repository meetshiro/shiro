---
template: book
name: 'निबंध'
description: 'निबंधों का एक संग्रह: हर निबंध के लिए एक अध्याय, और उसके मुख्य तर्क के लिए एक नोट।'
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
