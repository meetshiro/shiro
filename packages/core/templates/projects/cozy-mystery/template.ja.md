---
template: book
name: 'コージーミステリー'
description: '素人探偵と、どの巻にも顔を出す常連たちのいる町。そして、血なまぐさい描写なしに解かれる事件。'
genre: cozy-mystery
start: beats
subtemplates:
  chapters: [reveal-chapter]
  scenes: [the-body, questioning, the-clue, the-red-herring, the-accusation, the-reveal]
  entries: [detective, suspect, victim, witness, clue]
  notes: [the-town, the-crime, crime-timeline, loose-ends]
defaults:
  scene: null
  entry:
    secret: clue
  role:
    lead: detective
steps:
  - id: town
    title: '町'
    description: '読者が一冊ごとに帰ってくる場所。'
    tip: '町こそがシリーズです。読者が当てにできる習慣を持つ常連を何人か置き、誰も決着をつけていない揉め事を1つ用意しましょう。'
  - id: sleuth
    title: '素人探偵'
    description: '本業を持つアマチュアと、首を突っ込む理由。'
    tip: '本業がそのまま探偵の手法になります。パン屋は店先ですべてを耳にし、図書館員は誰が何を借りたかを知っています。'
  - id: crime
    title: '事件'
    description: '本当は何が起きたのか。手がかりより先に書いておきます。事件そのものは紙面の外で起こります。'
    tip: '町の誰もが何かしら言いたくなる人物を殺しましょう。事件は衝撃を与えますが、遺体は描写しません。'
  - id: life
    title: '事件の外の暮らし'
    description: '謎の下を流れ続け、次の巻にも戻ってくるもの。'
    tip: '町の暮らしに手がかりを運ばせましょう。お祭り、料理コンテスト、店先の噂話。'
ask:
  - id: town
    step: town
    type: text
    question: '町を1行で'
    why: 'メモ「町」に入ります。シリーズのどの巻も帰ってくる場所です。'
    placeholder: '海辺の小さな町。夕方6時を過ぎて開いているのはパン屋だけ。'
    into: note.the-town
  - id: detective
    step: sleuth
    type: name
    question: '素人探偵'
    called: '素人探偵'
    placeholder: '三浦まどか'
    into: cast.detective
  - id: day-job
    step: sleuth
    type: text
    question: '本業'
    placeholder: '港のパン屋を営み、誰がいつも何を買うかを知っている。'
    into: cast.detective.role
  - id: best-friend
    step: sleuth
    type: name
    question: '親友'
    called: '親友'
    why: '手を貸し、心配し、探偵には聞けないことを聞いてくれる人物です。'
    placeholder: '早苗'
    into: cast.best-friend
  - id: crime
    step: crime
    type: text
    question: '何が起きたかを1行で'
    why: 'メモ「事件の真相」に入ります。すべての手がかりを照らし合わせる基準となる真実です。'
    placeholder: '新任の町議会議員が、秋祭りの宴で、かつて彼に捨てられた女に毒を盛られた。'
    into: note.the-crime
  - id: victim
    step: crime
    type: name
    question: '被害者'
    called: '被害者'
    placeholder: '坂井議員'
    into: cast.victim
  - id: culprit
    step: crime
    type: name
    question: '犯人'
    called: '犯人'
    placeholder: '高木典子'
    into: cast.culprit
  - id: suspect-1
    step: crime
    type: name
    question: '警察が疑っている人物'
    called: '容疑者'
    why: '探偵が無実だと確信している人物。素人が事件に関わる理由になります。'
    placeholder: '森本健'
    into: cast.suspect-1
  - id: romance
    step: life
    question: '恋愛も添える？'
    why: 'コージーミステリーのシリーズの多くは、巻をまたいでゆっくり進む恋愛を描きます。そのカードは町のレーンに加わります。'
    choices:
      - { id: none, label: '恋愛なし', description: '探偵と友人たち、そして町。' }
      - id: slow
        label: 'ゆっくり進む恋愛'
        description: 'この巻で火花が散り、結末でもまだ決着しない。'
        cast:
          - { name: '恋のお相手', template: love-interest, slot: cast.love-interest }
        beats:
          - {
              id: the-spark,
              name: '火花',
              at: 28,
              lane: town,
              pov: cast.detective,
              text: '{{cast.detective}}と{{cast.love-interest}}は事件をめぐって対立しながら、互いを意識し始める。',
              trap: '謎を止めてしまう恋愛。2人は手がかりを挟んで出会わせましょう。',
            }
          - {
              id: closer,
              name: '近づく距離',
              at: 70,
              lane: town,
              pov: cast.detective,
              text: '心が近づく瞬間。けれど事件に邪魔される。',
              trap: 'ここで決着をつけること。シリーズには開いたままの問いが必要です。',
            }
  - id: love-interest
    step: life
    type: name
    question: '恋のお相手'
    called: '恋のお相手'
    placeholder: '佐伯湊'
    into: cast.love-interest
---
