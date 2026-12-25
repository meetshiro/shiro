---
template: book
name: 'エッセイ集'
description: 'エッセイを集めた一冊。エッセイごとに1章を立て、それぞれが論じる論旨をメモに残します。'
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
