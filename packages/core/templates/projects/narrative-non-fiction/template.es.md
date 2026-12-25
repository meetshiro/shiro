---
template: book
name: 'No ficción narrativa'
description: 'Una historia real contada como una historia: el arco de la historia real, un protagonista en su centro, las Fuentes en que se apoya y un diario de investigación.'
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
