---
trope: single-parent
name: 'シングルペアレント'
for: [romance]
description: 'ほかの誰かを最優先にしなければならないときに、恋をする。'
expect: '自分の意見を持った子ども、危険を冒せない親、そして形になっていく家族。'
fresh: '子どもにも、その子自身の成長の軌跡を与えましょう。'
cast:
  - {
      name: '子ども',
      template: the-child,
      slot: cast.child,
      relations: [{ to: cast.lead-1, kind: '子' }],
    }
beats:
  - {
      id: meeting-the-child,
      name: '子どもとの出会い',
      at: 28,
      lane: romance,
      text: 'もう一人の主人公が子どもと出会い、誰も思っていなかった展開になる。',
      promise: true,
    }
group: past
pairs: [second-chance, grumpy-sunshine, slow-burn]
---
