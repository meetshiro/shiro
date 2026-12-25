---
trope: fake-dating
name: '偽装恋愛'
for: [romance, romantasy]
description: '恋人同士のふりをする2人。ふりをする必要がなくなるまでは。'
expect: '口に出して決めた条件、いずれ破られる1つのルール、そしてだますべき観客。'
fresh: '2人それぞれに嘘をつく本当の理由を与え、観客を外側のプロットにとって重要な存在にしましょう。'
cast:
  - {
      name: '観客',
      template: the-audience,
      slot: cast.audience,
      relations:
        [{ to: cast.lead-1, kind: 'だまされている' }, { to: cast.lead-2, kind: 'だまされている' }],
    }
notes:
  - { title: 'ルール', template: the-rules, slot: note.the-rules }
beats:
  - {
      id: the-deal,
      name: '取り決め',
      at: 14,
      lane: romance,
      text: '2人はふりをすることに合意する。それぞれ、すべては口にしない理由から。',
      expect: '口に出して決めた条件と、いずれ破られる1つのルール。',
      trap: 'まともな人なら誰も乗らない取り決め。',
      pivot: '2人の代わりに、別の誰かに提案させましょう。',
      promise: true,
    }
  - {
      id: forgetting-its-fake,
      name: 'ふりだということを忘れる',
      at: 45,
      lane: romance,
      text: '見ている観客が誰もいない、優しいひととき。',
      promise: true,
    }
  - {
      id: deal-revealed,
      name: '取り決めが露見する',
      at: 76,
      lane: romance,
      text: '観客が、最悪のタイミングで真実を知る。',
    }
group: secret
pairs: [grumpy-sunshine, workplace, forced-proximity]
clashes:
  - {
      with: marriage-of-convenience,
      why: '2つの取り決めが同時に進むと、2つ目が1つ目のルールをぼやけさせます。',
    }
  - {
      with: secret-identity,
      why: '2つの嘘が同時に進むと、読者はどちらの主人公も信じられなくなるかもしれません。',
    }
---
