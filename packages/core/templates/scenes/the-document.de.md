---
template: scene
name: 'Das Dokument'
description: 'Eine Szene, erzählt durch ein Dokument der Zeit: eine Zeitung, eine Akte, ein Tagebuch, ein Aushang.'
for: [historical]
synopsis: 'Was sagt dieses Dokument, und was weiß die Geschichte, das es nicht weiß?'
ask:
  - id: document
    question: 'Was für ein Dokument ist es?'
    into: var.document
    choices:
      - { id: newspaper, label: 'Ein Zeitungsartikel', value: 'diesen Artikel' }
      - { id: record, label: 'Eine amtliche Akte', value: 'diese Akte' }
      - { id: diary, label: 'Ein Tagebuch oder ein Journal', value: 'dieses Tagebuch' }
      - { id: notice, label: 'Ein Aushang, ein Plakat oder eine Liste', value: 'diesen Aushang' }
---

> Wer hat {{document}} geschrieben, wann, und für welchen Leser?

> Welche Wörter und Formen der Zeit verwendet es, über die ein heutiger Leser stolpern würde?

> Was lässt es aus, oder gibt es falsch wieder, das die Geschichte weiß?

> Ist es echt, zitiert oder erfunden, und wo wird das Buch es sagen?
