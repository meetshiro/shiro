---
process: drafting
name: Un primer borrador en un mes
description: '50 000 palabras en 30 días: un poco cada día, sin volver atrás.'
steps:
  - id: plan
    name: De qué trata
    prompts: ['¿Quién quiere qué, y qué se lo impide? Con tres líneas basta para empezar.']
  - id: quarter
    name: 12 500 palabras
    into: manuscript
    words: 12500
    prompts: ['Avanza. No corrijas nada todavía.']
  - id: half
    name: 25 000 palabras
    into: manuscript
    words: 25000
    prompts: ['La mitad: sube lo que está en juego.']
  - id: three-quarters
    name: 37 500 palabras
    into: manuscript
    words: 37500
    prompts: ['Ve hacia el final que conoces, o encuéntralo.']
  - id: done
    name: 50 000 palabras
    into: manuscript
    words: 50000
    prompts: ['Termina el borrador. La revisión vendrá después, con las pasadas.']
---
