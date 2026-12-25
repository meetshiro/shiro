---
template: book
name: 'Erzählendes Sachbuch'
description: 'Eine wahre Geschichte, als Geschichte erzählt: der Bogen der wahren Geschichte, eine Hauptperson im Mittelpunkt, die Quellen, auf die sie sich stützt, und ein Recherchetagebuch.'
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
