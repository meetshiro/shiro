---
template: book
name: 'ミステリー'
description: '最初に書く事件、探偵、動機とアリバイを持つ容疑者たち、そして真相の解明より前に読者の目に触れる手がかり。'
genre: mystery
start: beats
subtemplates:
  chapters: [reveal-chapter]
  scenes: [the-body, questioning, the-clue, the-red-herring, the-accusation, the-reveal]
  entries: [detective, suspect, victim, witness, clue]
  notes: [the-crime, crime-timeline, loose-ends]
defaults:
  scene: null
  entry:
    secret: clue
  role:
    lead: detective
steps:
  - id: crime
    title: '事件の真相'
    description: '解決を最初に書きます。作品の残りはそれを隠し、最後に差し出します。'
    tip: '最初の手がかりより前に、誰が、どうやって、なぜやったのかを決めておきましょう。ミステリーは逆向きに書かれます。真相の解明が、第1章に何を置くかを決めるのです。'
  - id: detective
    title: '探偵'
    description: '誰が真相にたどり着くのか。そして、なぜこの事件がその人物のものなのか。'
    tip: '犯人に突かれる盲点を探偵に与えましょう。優れた探偵は一度は間違えます。それも、その人ならではの理由で。'
  - id: suspects
    title: '容疑者たち'
    description: '犯行が可能だったすべての人物。犯人もその中にいます。'
    tip: 'どの容疑者にも、動機、機会、そして事件とは別の秘密が必要です。その秘密こそが、彼らに嘘をつかせます。'
  - id: clues
    title: '手がかりとミスリード'
    description: '読者に見せるもの、そして読者を惑わすもの。'
    tip: 'フェアプレイ：真相の解明で使う手がかりは、すべてそれより前のページに書いておきます。手がかりは、もっと目立つものの隣に置いて隠しましょう。書かずに隠すのは反則です。'
  - id: shape
    title: '視点と長さ'
    tip: '読者を真相に近づけるのは、探偵と同じ距離まで。それより近づけてはいけません。犯人の視点の章では、読者は犯人が誰かを知っています。どうやったのか、あるいはなぜやったのかは伏せておきましょう。'
ask:
  - id: crime
    step: crime
    type: text
    question: '何が起きたかを1行で'
    why: 'メモ「事件の真相」に入ります。すべての手がかりとすべての嘘を照らし合わせる基準となる真実です。'
    placeholder: '薬剤師の姉は、農場を売らせないために、弟の紅茶に毒を盛った。'
    into: note.the-crime
  - id: victim
    step: crime
    type: name
    question: '被害者'
    called: '被害者'
    placeholder: '片桐修'
    into: cast.victim
  - id: culprit
    step: crime
    type: name
    question: '犯人'
    called: '犯人'
    placeholder: '片桐涼子'
    into: cast.culprit
  - id: motive
    step: crime
    type: text
    question: 'なぜやったのか'
    placeholder: '農場は、母の形見として彼女に残された唯一のものだった。'
    into: cast.culprit.motive
  - id: detective
    step: detective
    type: name
    question: '探偵'
    called: '探偵'
    placeholder: '浜田警部'
    into: cast.detective
  - id: stake
    step: detective
    type: text
    question: 'この事件が探偵にとって特別な理由'
    placeholder: '畑を2つ隔てた家で育ち、少年だった頃の被害者を知っている。'
    into: cast.detective.stake
  - id: method
    step: detective
    type: text
    question: 'どうやって真相にたどり着くのか'
    placeholder: '署の誰も相手にしない噂話に、じっと耳を傾ける。'
    into: cast.detective.method
  - id: suspects
    step: suspects
    question: '容疑者'
    why: '犯人はこの中にいます。容疑者はそれぞれ、捜査のレーンで事情聴取を受けます。'
    choices:
      - id: three
        label: '3人'
        description: '小さな輪。犯人と、ほかに2人。'
      - id: five
        label: '5人'
        description: '屋敷に集まった客、村、列車。紛れ込める相手が増えます。'
        cast:
          - { name: '容疑者3', template: suspect, slot: cast.suspect-3 }
          - { name: '容疑者4', template: suspect, slot: cast.suspect-4 }
        beats:
          - {
              id: questioning-suspect-3,
              name: '{{cast.suspect-3}}の事情聴取',
              at: 46,
              lane: investigation,
              template: questioning,
              answers: { who: suspect-3 },
              text: '{{cast.suspect-3}}が隠していること、そしてそれが罪の証のように見える理由。',
            }
          - {
              id: questioning-suspect-4,
              name: '{{cast.suspect-4}}の事情聴取',
              at: 52,
              lane: investigation,
              template: questioning,
              answers: { who: suspect-4 },
              text: '{{cast.suspect-4}}が隠していること、そしてそれが罪の証のように見える理由。',
            }
  - id: suspect-1
    step: suspects
    type: name
    question: '容疑者1'
    called: '1人目の容疑者'
    placeholder: '立石医師'
    into: cast.suspect-1
  - id: suspect-2
    step: suspects
    type: name
    question: '容疑者2'
    called: '2人目の容疑者'
    placeholder: '戸田仁'
    into: cast.suspect-2
  - id: clue
    step: clues
    type: text
    question: '最初の手がかり'
    why: '手がかりの項目に「秘密」として入ります。誰がいつそれを目にするかを、作品が追跡できるようにするためです。'
    placeholder: '水切りかごに2つのカップ。片方だけがすすいである。'
    into: cast.clue-1.statement
  - id: second-crime
    step: clues
    question: '第二の事件は？'
    why: '中盤に起きる2つ目の死は、探偵の最初の推理を崩し、事件の重みを増します。'
    choices:
      - { id: none, label: '事件は1つ', description: '作品全体で1つの死を追います。' }
      - id: second
        label: '2つ目の遺体'
        description: '知りすぎた誰かが、物語の半ばで。'
        beats:
          - {
              id: second-body,
              name: '2つ目の遺体',
              at: 50,
              lane: culprit,
              template: the-body,
              promise: true,
              text: '正体を隠し通すため、犯人は再び殺す。最初の推理は被害者とともに死ぬ。',
              expect: '最初の死の意味を変えてしまう死。',
              trap: '衝撃のためだけの2つ目の遺体。新しい方向を指し示すものでなければなりません。',
            }
  - id: pov
    step: shape
    question: '視点'
    why: '犯人の視点があると、読者は犯人を知ったうえで、その人物が捕まるのを見届けるために読み進めます。'
    choices:
      - id: one
        label: '1つ'
        description: '探偵の視点、またはそばにいる相棒の視点。'
      - id: two
        label: '探偵と犯人'
        pov: [cast.detective, cast.culprit]
        beats:
          - {
              id: culprit-after,
              name: 'その後の{{cast.culprit}}',
              at: 6,
              lane: culprit,
              pov: cast.culprit,
              text: '自分のしたことと独り向き合い、犯人は正体を暴きかねないものを数え上げる。',
              trap: '読者にすべてを語ってしまうこと。どうやったのか、あるいはなぜやったのかは、真相の解明まで取っておきましょう。',
            }
          - {
              id: culprit-watching,
              name: '探偵を見張る{{cast.culprit}}',
              at: 62,
              lane: culprit,
              pov: cast.culprit,
              text: '探偵が迫ってくるのを見て、犯人はどう手を打つかを決める。',
            }
      - id: several
        label: '複数'
---
