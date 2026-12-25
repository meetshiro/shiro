---
template: scene
name: 'L’accusation'
description: 'Quelqu’un est accusé, et l’affaire semble close.'
for: [mystery, cozy-mystery]
synopsis: 'Pourquoi accuser {{accused}} paraît-il juste ?'
plotlines: [L’enquête]
ask:
  - id: accused
    question: 'Qui est accusé ?'
    into: var.accused
    choices:
      - {
          id: suspect-1,
          label: 'Suspect 1',
          description: 'La mauvaise réponse, et une réponse convaincante.',
          value: '{{cast.suspect-1}}',
        }
      - {
          id: suspect-2,
          label: 'Suspect 2',
          description: 'La mauvaise réponse, et une réponse convaincante.',
          value: '{{cast.suspect-2}}',
        }
      - {
          id: culprit,
          label: 'Le coupable, trop tôt',
          description: 'La bonne réponse, sans la preuve, et tout s’effondre.',
          value: '{{cast.culprit}}',
        }
---

> Qui accuse {{accused}}, et sur quelles preuves ?

> Qu’est-ce qui donne le sentiment que l’affaire est close, au lecteur aussi ?

> Que remarque {{cast.detective}} qui ne colle pas ?

> Que coûte l’accusation à {{accused}}, même une fois tombée ?
