---
template: book
name: 'ナラティブ・ノンフィクション'
description: '実話を物語として語る本。実話のアーク、中心に据える人物、拠りどころとする出典、そしてリサーチ記録。'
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
