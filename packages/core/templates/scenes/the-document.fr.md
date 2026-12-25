---
template: scene
name: 'Le document'
description: 'Une scène racontée par un document d’époque : un journal, un registre, un carnet, une affiche.'
for: [historical]
synopsis: 'Que dit ce document, et que sait l’histoire qu’il ignore ?'
ask:
  - id: document
    question: 'De quel document s’agit-il ?'
    into: var.document
    choices:
      - { id: newspaper, label: 'Un article de journal', value: 'cet article' }
      - { id: record, label: 'Un acte ou un registre officiel', value: 'cet acte' }
      - { id: diary, label: 'Un journal intime ou un carnet', value: 'ce carnet' }
      - { id: notice, label: 'Une affiche, un avis ou une liste', value: 'cette affiche' }
---

> Qui a écrit {{document}}, quand, et pour quel lecteur ?

> Quels mots, quelles tournures de l’époque arrêteraient un lecteur d’aujourd’hui ?

> Que tait {{document}}, ou que rapporte-t-on de travers, que l’histoire sait ?

> Le document est-il réel, cité ou inventé, et où le livre le dira-t-il ?
