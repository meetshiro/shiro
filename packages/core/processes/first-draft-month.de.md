---
process: drafting
name: Eine Rohfassung in einem Monat
description: '50.000 Wörter in 30 Tagen: jeden Tag ein bisschen, ohne zurückzublicken.'
steps:
  - id: plan
    name: Worum es geht
    prompts: ['Wer will was, und was steht im Weg? Drei Zeilen reichen für den Anfang.']
  - id: quarter
    name: 12.500 Wörter
    into: manuscript
    words: 12500
    prompts: ['Schreib weiter nach vorn. Korrigiere noch nichts.']
  - id: half
    name: 25.000 Wörter
    into: manuscript
    words: 25000
    prompts: ['Die Mitte: Erhöhe den Einsatz.']
  - id: three-quarters
    name: 37.500 Wörter
    into: manuscript
    words: 37500
    prompts: ['Steuere auf das Ende zu, das du kennst, oder finde es.']
  - id: done
    name: 50.000 Wörter
    into: manuscript
    words: 50000
    prompts:
      ['Schreib die Rohfassung zu Ende. Die Überarbeitung kommt später, mit den Durchgängen.']
---
