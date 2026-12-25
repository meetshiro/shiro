---
template: book
name: 'TV hour'
description: 'An episode of about 55 pages: a teaser, five acts that each end on an act out, and a tag.'
genre: tv-hour
start: chapters
subtemplates:
  chapters: [teaser, tv-act]
  scenes: [cold-open, act-out, tag]
defaults:
  chapter: tv-act
  scene: null
---
