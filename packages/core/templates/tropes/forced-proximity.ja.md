---
trope: forced-proximity
name: '強制的な接近'
for: [romance, romantasy]
description: '雪に閉じ込められ、離れられず、どちらも出ていけない空間を分け合う。'
expect: '逃げ出せない場所、気持ちを隠す余地のなさ、そしてささやかな暮らしの親密さ。'
fresh: '分け合う場所に、2人それぞれについて何かを語らせましょう。'
cast:
  - { name: '分け合う場所', template: place, kind: place, slot: cast.shared-place }
beats:
  - {
      id: stuck-together,
      name: '閉じ込められる',
      at: 20,
      lane: romance,
      text: '扉が閉まり、道が断たれ、賃貸契約にサインする。2人はもう逃げられない。',
      promise: true,
    }
  - {
      id: close-quarters,
      name: '狭い空間で',
      at: 35,
      lane: romance,
      text: '肌が触れ合うほど近くで暮らすうちに、家での相手の素顔が見えてくる。',
    }
group: closeness
pairs: [grumpy-sunshine, enemies-to-lovers, only-one-bed]
---
