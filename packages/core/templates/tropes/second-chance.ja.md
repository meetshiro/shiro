---
trope: second-chance
name: 'やり直しの恋'
for: [romance, romantasy]
description: 'かつて愛し合い、そして終わった2人。今、再び出会う。'
expect: '今も痛む過去、再会、そしてなぜ終わったのかという真実。'
fresh: '別れについて、2人ともそれぞれ違うかたちで思い違いをしていたことにしましょう。'
notes:
  - { title: '2人の過去', template: the-past, slot: note.the-past }
beats:
  - {
      id: meeting-again,
      beat: 'ミートキュート',
      name: '再会',
      at: 10,
      lane: romance,
      text: '2人は再会し、過去も一緒に入り込んでくる。',
      expect: '昔のときめきと昔の痛みが、同時に。',
      trap: '最初のシーンで過去を説明してしまうこと。',
      pivot: '互いに知らないふりをさせましょう。',
      template: the-reunion,
      promise: true,
    }
  - {
      id: what-went-wrong,
      name: '何がいけなかったのか',
      at: 55,
      lane: romance,
      text: '最初の別れの本当のいきさつが、ついに言葉にされる。',
      promise: true,
    }
group: past
pairs: [single-parent, slow-burn, forced-proximity]
subtemplates: { scenes: [the-reunion] }
---
