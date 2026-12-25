---
template: book
name: 'SF'
description: '1つの「もしも」とその帰結、限界を持つテクノロジー、そしてそれが形づくる社会。'
genre: science-fiction
start: beats
subtemplates:
  chapters: [part-opener]
  scenes: [the-everyday-future, first-contact, the-cost-of-technology, the-discovery, the-battle]
  entries: [technology, faction]
  notes: [what-if]
defaults:
  scene: null
  entry:
    faction: faction
    technology: technology
steps:
  - id: what-if
    title: '「もしも」'
    description: 'この世界の土台となる、たった1つの変化。'
    tip: '変えるのは1つだけにして、それをとことん突き詰めましょう。読者はありえない前提は許してくれますが、作品が忘れてしまった帰結は許しません。'
  - id: technology
    title: 'テクノロジーとその代償'
    description: '「もしも」を可能にするもの、それにできないこと、そしてその代償を払うのは誰か。'
    tip: 'テクノロジーは、ルールを持つ登場人物のように扱いましょう。非日常の場面で働く前に、ありふれた瞬間で働く姿を見せ、その代償は読者が出会う誰かに降りかかるようにします。'
  - id: world
    title: 'それが変える世界'
    description: 'この世界を動かしているのは誰か、変化で利益を得るのは誰か、そして取り残されるのは誰か。'
    tip: 'テクノロジーは、何よりも先に、誰が権力を握るかを変えます。それを守るために戦うのは誰か、それを止めるためにすべてを賭けるのは誰かを考えましょう。'
  - id: lead
    title: '主人公'
    description: '変化の中で生きているのは誰か。そして、なぜその人物が向き合わなければならないのか。'
    tip: '主人公はテクノロジーの近くに置きましょう。それを作る人、売る人、取り締まる人、それで生計を立てている人。ただ眺めているだけの主人公は、観光ガイドになってしまいます。'
  - id: shape
    title: '視点と長さ'
    tip: '作品はミッドポイントの前と後の2部に分かれます。ミッドポイントで、主人公は世界に反応するのをやめ、世界に働きかけ始めます。'
ask:
  - id: what-if
    step: what-if
    type: text
    question: 'この世界は何が違うのか、一言で'
    why: 'メモ「もしも」に入ります。すべての章が突き詰めなければならない変化です。'
    placeholder: '記憶はコピーして売ることができ、貧しい人々は食べるために自分の記憶を売る。'
    into: note.what-if
  - id: technology
    step: technology
    type: name
    question: 'テクノロジー'
    called: 'テクノロジー'
    placeholder: 'レテ・タップ'
    into: cast.technology
  - id: does
    step: technology
    type: text
    question: '何をするのか'
    why: 'テクノロジーの項目に、その限界と代償と並べて入ります。作品が守るルールです。'
    placeholder: '耳の後ろに刺した針が記憶をコピーし、元の記憶を消し去る。'
    into: cast.technology.rule
  - id: costs
    step: technology
    type: text
    question: '代償を払うのは誰か'
    placeholder: '売り手たち。売るたびに、名前のつけられない空白が残る。'
    into: cast.technology.costs
  - id: society
    step: world
    type: name
    question: '権力を握っているのは誰か'
    called: '権力者'
    placeholder: '取引所'
    into: cast.society
  - id: keeps
    step: world
    type: text
    question: '何を守りたいのか'
    placeholder: 'どんな暴動も朝までに忘れてしまう街。'
    into: cast.society.purpose
  - id: contact
    step: world
    question: '人間ではない誰か、あるいは何かは？'
    why: 'ファーストコンタクトは約束です。読者はその出会いを待ち続けます。該当する位置にカードが追加されます。'
    choices:
      - { id: none, label: 'いない', description: 'これは人間だけの物語。' }
      - id: alien
        label: '異星人'
        description: '独自の理由を持つ、どこか別の場所から来た知性。'
        beats:
          - {
              id: first-contact,
              name: 'ファーストコンタクト',
              at: 30,
              lane: plot,
              pov: cast.lead,
              template: first-contact,
              answers: { other: alien },
              promise: true,
              text: '{{cast.lead}}は異星人と出会うが、どちらも自分が何を見つけたのかを理解できない。',
              expect: 'この作品において人間であることの意味を変える出会い。',
              trap: '着ぐるみを着た人間のような異星人。読者が推し量れない望みを与えましょう。',
            }
      - id: machine
        label: '機械の知性'
        description: '人間が作ったものの、もはや作られた目的だけには従わない何か。'
        beats:
          - {
              id: first-contact,
              name: 'ファーストコンタクト',
              at: 30,
              lane: plot,
              pov: cast.lead,
              template: first-contact,
              answers: { other: machine },
              promise: true,
              text: '{{cast.lead}}は初めて、機械を「何か」ではなく「誰か」として出会う。',
              expect: 'この作品において人間であることの意味を変える出会い。',
              trap: '金属的な声をした人間のような機械。読者が推し量れない望みを与えましょう。',
            }
  - id: lead
    step: lead
    type: name
    question: '主人公'
    called: '主人公'
    placeholder: 'イネス・ヴァルガ'
    into: cast.lead
  - id: wants
    step: lead
    type: text
    question: '物語の始まりで望んでいること'
    placeholder: '16歳のときに売ってしまった、母についての唯一の記憶を買い戻すこと。'
    into: cast.lead.wants
  - id: antagonist
    step: lead
    type: name
    question: '立ちはだかるのは誰か'
    called: '敵対者'
    placeholder: 'オセイ長官'
    into: cast.antagonist
  - id: believes
    step: lead
    type: text
    question: '自分が正しいと確信している理由'
    placeholder: '忘却は慈悲だ。記憶する街は燃える。'
    into: cast.antagonist.believes
  - id: pov
    step: shape
    question: '視点'
    why: '敵対者の視点があれば、読者は世界を上から眺め、なぜそれが変わってはならないのかを知ることができます。'
    choices:
      - id: one
        label: '1つ'
        description: '最初から最後まで主人公の視点。'
      - id: two
        label: '主人公と敵対者'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: the-view-from-above,
              name: '上からの眺め',
              at: 20,
              lane: world,
              pov: cast.antagonist,
              text: '世界を動かす者たちの目に映る世界と、それが今のままでなければならない理由。',
              trap: '自分が間違っていると知っている敵対者。本人は人々を守っていると信じています。',
            }
          - {
              id: the-antagonist-moves,
              name: '{{cast.antagonist}}が動く',
              at: 70,
              lane: plot,
              pov: cast.antagonist,
              text: '敵対者は{{cast.lead}}を止めなければならないと決意し、それを実行する手段も持っている。',
            }
      - id: several
        label: '複数'
        description: '同じ世界の、さまざまな高さで営まれる人生。'
  - id: languages
    step: shape
    question: '架空の言語'
    choices:
      - id: none
        label: '今はなし'
      - id: some
        label: '独自の言語をいくつか'
        extensions: [languages]
---
