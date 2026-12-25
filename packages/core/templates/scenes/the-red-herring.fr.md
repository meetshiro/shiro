---
template: scene
name: 'La fausse piste'
description: 'Une fausse piste à laquelle le lecteur peut croire, et que la fin explique.'
for: [mystery, cozy-mystery]
synopsis: 'Pourquoi tout accuse-t-il {{framed}} ?'
label: Fausse piste
plotlines: [L’enquête]
ask:
  - id: framed
    question: 'Qui accuse-t-elle ?'
    into: var.framed
    choices:
      - { id: suspect-1, label: 'Suspect 1', value: '{{cast.suspect-1}}' }
      - { id: suspect-2, label: 'Suspect 2', value: '{{cast.suspect-2}}' }
      - { id: suspect-3, label: 'Suspect 3', value: '{{cast.suspect-3}}' }
      - { id: suspect-4, label: 'Suspect 4', value: '{{cast.suspect-4}}' }
---

> Pourquoi un lecteur attentif croirait-il que {{framed}} est coupable ?

> Qui a tracé la piste : le coupable, le hasard, ou un secret que garde {{framed}} ?

> Quel vrai indice cache-t-elle, ou fait-elle manquer à l’enquêteur ?

> Qu’est-ce qui innocentera {{framed}}, et dans quel chapitre ?
