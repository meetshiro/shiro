---
template: book
name: 'ファンタジー'
description: 'ヒーローズ・ジャーニー、ルールと代償のある魔法、勢力、そして地図に描きたくなる場所。'
genre: fantasy
start: beats
subtemplates:
  chapters: [part-opener]
  scenes: [the-call, the-threshold, the-price-of-magic, the-battle, the-return]
  entries: [magic, faction]
  notes: [quest]
defaults:
  scene: null
  entry:
    faction: faction
    magic: magic
steps:
  - id: world
    title: '世界とその魔法'
    description: 'この世界で魔法に何ができ、何を代償とするのか。作品の残りすべてがこれを土台にします。'
    tip: '魔法を面白くするのは力ではなく制約です。主人公が初めて魔法を使う前に、決してできないことと、使うたびに払う代償を決めておきましょう。読者は多くを許してくれますが、プロットを救うために破られたルールだけは許しません。'
  - id: hero
    title: '主人公'
    description: '故郷を離れるのは誰か。そして、旅を通して見つけることになる、その人物に欠けているものは何か。'
    tip: '主人公には、口に出して言える欲求と、本人には見えない必要を与えましょう。クエストが前者に答え、内面の弧が後者に答えます。たいていは前者を犠牲にして。'
  - id: quest
    title: 'クエスト'
    description: '見つけるべきもの、たどり着くべき場所、止めるべきもの。そして、行く手を阻むのは誰か。'
    tip: '目標は地図に書き込めるほど具体的に、懸かっているものは痛みを感じるほど身近にしましょう。危機に瀕した世界は背景にすぎません。危機に瀕した主人公の故郷こそが物語です。'
  - id: mentor
    title: 'メンター'
    description: '旅立つために必要なものを主人公に与えるのは誰か。そして、その人物はどうなるのか。'
    tip: '最後まで残るメンターは、主人公の仕事をしてしまいます。多くの旅では試練の前にメンターが去り、主人公は教わったことだけを頼りに試練に挑みます。'
  - id: shape
    title: '視点と長さ'
    tip: '作品は旅の幕ごとに1つずつ、部に分かれます。故郷、クエストの世界、帰路。敵の陣営を描く章があれば、主人公にはまだ見えない危険を読者に示せます。'
ask:
  - id: rule
    step: world
    type: text
    question: '魔法に何ができ、誰が使えるのか'
    why: '項目「魔法」に、その制約と代償と並べて入ります。作品全体が守るルールです。'
    placeholder: '歌い手は、かつて燃えたことのあるものなら何からでも火を呼び出せる。'
    into: cast.magic.rule
  - id: price
    step: world
    type: text
    question: '代償は何か'
    placeholder: '歌うたびに記憶が1つ失われる。どの記憶かは歌い手にもわからない。'
    into: cast.magic.costs
  - id: cost
    step: world
    question: '代償はどれほど重い？'
    why: '下のカーブで代償のラインがどこまで上がるかが決まります。作品の転換点ごとに、魔法がどれだけの犠牲を払わせてきたかを示すラインです。'
    default: dear
    choices:
      - {
          id: small,
          label: '使うたびに少しずつ',
          description: '疲労、ささやかな捧げ物、ゆっくりと積み重なる負担。代償よりも制約のほうが重要です。',
        }
      - id: dear
        label: '重い'
        description: '歳月、記憶、血。使うたびに選択を迫られます。'
        beats:
          - {
              id: someone-who-paid,
              name: '代償を払った者',
              at: 21,
              lane: quest,
              pov: cast.lead,
              text: '魔法を使い、その代償を払った者が、代償が人をどう変えるかを{{cast.lead}}に見せる。',
              expect: '主人公が初めて代償を払う前に、魔法の代償を目にする。',
              trap: '主人公が理由もなく無視する警告。',
            }
      - id: everything
        label: '最後にはすべて'
        description: '代償の支払いの時が来て、主人公がそれを払う。'
        beats:
          - {
              id: someone-who-paid,
              name: '代償を払った者',
              at: 21,
              lane: quest,
              pov: cast.lead,
              text: '魔法を使い、その代償を払った者が、代償が人をどう変えるかを{{cast.lead}}に見せる。',
              expect: '主人公が初めて代償を払う前に、魔法の代償を目にする。',
              trap: '主人公が理由もなく無視する警告。',
            }
          - {
              id: the-full-price,
              name: 'すべての代償',
              at: 92,
              lane: inner,
              pov: cast.lead,
              template: the-price-of-magic,
              answers: { payer: lead },
              promise: true,
              text: '{{cast.lead}}は、魔法が初めから告げていた代償を払う。',
              expect: '作品が約束していた代償が、最も痛い瞬間に支払われる。',
              trap: '最後に帳消しにされる代償。ルールは約束だったはずです。',
            }
  - id: languages
    step: world
    question: '架空の言語'
    choices:
      - id: none
        label: '今はなし'
      - id: some
        label: 'いくつか独自の言語を'
        extensions: [languages]
  - id: hero
    step: hero
    type: name
    question: '主人公'
    called: '主人公'
    placeholder: 'レン'
    into: cast.lead
  - id: wants
    step: hero
    type: text
    question: '物語の始まりで望んでいること'
    placeholder: '鍛冶場で放っておいてもらうこと。'
    into: cast.lead.wants
  - id: needs
    step: hero
    type: text
    question: '本当に必要なこと'
    why: '内面の弧のレーンになります。試練が強いる変化であり、帰還がそれを証明します。'
    placeholder: '自分以外の誰かを信じること。'
    into: cast.lead.needs
  - id: goal
    step: quest
    type: text
    question: '見つけるべきもの、たどり着くべき場所、止めるべきもの'
    why: 'メモ「クエスト」に入ります。どの章もこの目標に近づくか、遠ざかるかのどちらかです。'
    placeholder: '長い冬がすべての火を消してしまう前に、最後の燠火を山まで運ぶ。'
    into: note.quest
  - id: enemy
    step: quest
    type: name
    question: '敵'
    called: '敵'
    placeholder: '蒼白の王'
    into: cast.antagonist
  - id: enemy-wants
    step: quest
    type: text
    question: '敵が望んでいること'
    placeholder: '火のない世界。二度と何も変わらない世界。'
    into: cast.antagonist.wants
  - id: mentor
    step: mentor
    type: name
    question: 'メンター'
    called: 'メンター'
    placeholder: 'モード婆'
    into: cast.mentor
  - id: gift
    step: mentor
    type: text
    question: '主人公に与えるもの'
    placeholder: '最初の歌と、それに伴う警告。'
    into: cast.mentor.teaches
  - id: fate
    step: mentor
    question: 'メンターはどうなるのか'
    why: 'メンターを失うことは、多くの場合、主人公にとって初めての本当の喪失です。それが起きる位置にカードを追加します。'
    default: falls
    choices:
      - id: falls
        label: '倒れる'
        description: '試練の前に死ぬか、連れ去られる。'
        beats:
          - {
              id: mentor-lost,
              name: '{{cast.mentor}}の喪失',
              at: 44,
              lane: inner,
              pov: cast.lead,
              text: '{{cast.mentor}}はもういない。{{cast.lead}}は教わったことだけを頼りに進まなければならない。',
              expect: '試練を前に主人公をひとりにする喪失。',
              trap: '悲しませるためだけの死。主人公が頼っていた助けを奪うものでなければなりません。',
              pivot: 'メンターの最後の教えを、主人公が拒んだ教えにしてみましょう。',
            }
      - id: leaves
        label: '去る'
        description: '境界で別の道を行き、主人公はひとりで先へ進む。'
        beats:
          - {
              id: mentor-leaves,
              name: '{{cast.mentor}}のいない旅',
              at: 28,
              lane: inner,
              pov: cast.lead,
              text: '{{cast.mentor}}はここから先へは行かない。{{cast.lead}}はひとりで進む。',
              expect: '試練でもある別れ。主人公は先へ進むことを自ら選ばなければならない。',
              trap: '自分なりの理由もなく去るメンター。',
            }
      - id: betrays
        label: '裏切る'
        description: '初めから別の者に仕えていた。'
        beats:
          - {
              id: mentor-betrays,
              name: '{{cast.mentor}}の裏切り',
              at: 46,
              lane: quest,
              pov: cast.lead,
              promise: true,
              text: '{{cast.mentor}}は{{cast.antagonist}}に、あるいは自らの大義に仕えていた。クエストは売り渡された。',
              expect: '振り返れば、すべての教えの中に潜んでいた裏切り。',
              trap: '何の前触れもない裏切り。疑いの種は早めにまいておきましょう。',
              pivot: '裏切りこそが主人公を救うのだと、メンター自身に信じさせてみましょう。',
            }
      - id: stays
        label: '最後まで残る'
        description: '最後まで主人公のそばにいる。それでも足りない。'
  - id: pov
    step: shape
    question: '視点'
    why: '敵の視点があれば、読者は迫りくる危険を先に知り、主人公がそれにどう立ち向かうかを見届けようと読み進めます。'
    choices:
      - id: one
        label: '1つ'
        description: '最初から最後まで主人公の視点。'
      - id: two
        label: '主人公と魔王'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: the-enemy-stirs,
              name: '{{cast.antagonist}}が動き出す',
              at: 4,
              lane: quest,
              pov: cast.antagonist,
              text: '主人公の故郷から遠く離れた場所で、敵が最初の一手を打つ。',
              trap: '計画を説明してしまう悪役。何をするか、そして何を恐れているかを見せましょう。',
            }
          - {
              id: the-enemy-closes,
              name: '{{cast.antagonist}}が迫る',
              at: 40,
              lane: quest,
              pov: cast.antagonist,
              text: '敵がクエストのことを知り、その矛先を向ける。',
            }
          - {
              id: the-enemy-wins,
              name: '{{cast.antagonist}}の勝利',
              at: 72,
              lane: quest,
              pov: cast.antagonist,
              text: '敵は主人公が取り戻せない何かを手に入れ、戦争は終わったと信じる。',
            }
      - id: several
        label: '複数'
        description: '一行の仲間たち。それぞれが旅路の一部を担う。'
---
