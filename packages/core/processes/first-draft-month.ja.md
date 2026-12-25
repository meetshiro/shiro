---
process: drafting
name: 1か月で初稿を書く
description: '30日で50,000語。毎日少しずつ、後戻りせずに。'
steps:
  - id: plan
    name: 何についての話か
    prompts: ['誰が何を望み、何がそれを阻んでいますか？始めるには3行あれば十分です。']
  - id: quarter
    name: 12,500語
    into: manuscript
    words: 12500
    prompts: ['先へ先へと書き進めてください。まだ何も直さないでください。']
  - id: half
    name: 25,000語
    into: manuscript
    words: 25000
    prompts: ['中盤です。懸かっているものを大きくしましょう。']
  - id: three-quarters
    name: 37,500語
    into: manuscript
    words: 37500
    prompts: ['見えている結末に向かうか、結末を見つけてください。']
  - id: done
    name: 50,000語
    into: manuscript
    words: 50000
    prompts: ['初稿を書き上げてください。改稿は後で、見直しとともに行います。']
---
