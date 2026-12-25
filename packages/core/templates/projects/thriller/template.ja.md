---
template: book
name: 'スリラー'
description: '刻々と迫るタイムリミット、独自の計画を持つ敵、そして幕ごとに高まっていく懸かっているもの。'
genre: thriller
start: beats
subtemplates:
  chapters: [countdown-chapter]
  scenes: [the-attack, the-clock, the-chase, the-twist, the-showdown]
  notes: [the-stakes]
defaults:
  scene: null
steps:
  - id: threat
    title: '脅威'
    description: '作品を1行で。そして、迫りくるものの背後にいるのは誰か。'
    tip: '悪役が何を望み、それを手に入れたら何が起きるのかから始めましょう。主人公はその後です。目をそらすことのできない、ただ1人の人物です。'
  - id: clock
    title: 'タイムリミット'
    description: 'それが起きるまでの時間と、起きてしまったら失われるもの。'
    tip: '残り時間を、読者が常にわかっているようにしましょう。ページの上ではっきり書き、それから少し奪います。'
  - id: hero
    title: '主人公'
    description: '行く手に立ちはだかるのは誰か。そして、その隣に立つのは誰か。'
    tip: '主人公には、この脅威が求めるたった1つの技能と、脅威が見つけ出すたった1つの恐れを与えましょう。'
  - id: twist
    title: 'どんでん返し'
    description: '読者が何を思い違いしているか。そして、作品がそれをどこでフェアに見せるか。'
    tip: 'どんでん返しの出来は、手がかりの出来で決まります。別のことで忙しいシーンの中に、目に見える形で仕込みましょう。'
  - id: shape
    title: '視点と長さ'
    tip: '短い章はタイムリミットの音を大きく保ちます。どの章も、始まりより時間か希望を減らして終えましょう。'
ask:
  - id: premise
    step: threat
    type: text
    question: '物語を1行で'
    why: '作品の前提メモに入ります。章がテンポを失ったときに立ち返る1行です。'
    placeholder: '人質交渉人に残された時間は夜明けまで。それまでに、実の兄が作った爆弾を見つけなければならない。'
    into: note.premise
  - id: villain
    step: threat
    type: name
    question: '悪役'
    called: '悪役'
    placeholder: '書記'
    into: cast.antagonist
  - id: villain-wants
    step: threat
    type: text
    question: '悪役が望むもの'
    why: '何かについて正しい悪役は、2倍恐ろしいものです。創作ノートの悪役のページに入ります。'
    placeholder: '隠蔽した火事の代償を、街に払わせること。'
    into: cast.antagonist.wants
  - id: clock
    step: clock
    question: 'タイムリミットはどれくらい？'
    why: '専用のレーンに、タイムリミットのカードが4枚加わります。どのカードにも残り時間が示されます。下で作品に沿ってドラッグしましょう。'
    default: days
    choices:
      - id: hours
        label: '数時間'
        description: '一夜、あるいは一日。作品全体をひと息で。'
        example: '夜明けになれば、フェリーの人質が死にはじめる。'
        beats:
          - {
              id: clock-start,
              name: 'カウントダウン開始',
              at: 14,
              lane: clock,
              template: the-clock,
              text: '期限がはっきりと告げられる。誰も止めなければ、何が、いつ起きるのか。',
              expect: '読者が一緒に数えられる時刻。',
              trap: 'あいまいな期限。「もうすぐ」はタイムリミットではありません。',
              pivot: '悪役に、主人公の目の前で期限を告げさせましょう。',
            }
          - {
              id: clock-half,
              name: '残り6時間',
              at: 40,
              lane: clock,
              template: the-clock,
              text: '時間の半分が過ぎ、主人公は始まりよりも遠ざかっている。',
              expect: 'あらためて口にされる残り時間と、失った時間の代償。',
              trap: '何章にもわたってタイムリミットを忘れること。読者には1時間ごとに感じさせましょう。',
              pivot: '登場人物ではなく、部屋の時計に告げさせましょう。',
            }
          - {
              id: clock-late,
              name: '残り1時間',
              at: 64,
              lane: clock,
              template: the-clock,
              text: '期限が早まる。当てにしていた時間は消えた。',
              expect: '時計が跳び、すべての計画が変更を迫られる。',
              trap: '唐突な繰り上げ。悪役か、主人公自身の失敗に引き起こさせましょう。',
              pivot: '主人公の直前の勝利を、期限を早めた原因にしましょう。',
            }
          - {
              id: clock-last,
              name: '残り数分',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: '最後の数分を、ほぼリアルタイムで。',
              expect: '秒単位のカウントダウンと、一瞬の余裕もなく間に合う主人公。',
              trap: '時間を余らせてタイムリミットに勝つこと。',
              pivot: '時計と主人公を交互に切り替え、両者が重なるまで続けましょう。',
            }
      - id: days
        label: '数日'
        description: '数日と数夜。一日ごとに短くなっていく。'
        example: 'サミットでウイルスが放出されるまで、あと72時間。'
        beats:
          - {
              id: clock-start,
              name: 'カウントダウン開始',
              at: 14,
              lane: clock,
              template: the-clock,
              text: '期限がはっきりと告げられる。誰も止めなければ、何が、いつ起きるのか。',
              expect: '読者が一緒に数えられる時刻。',
              trap: 'あいまいな期限。「もうすぐ」はタイムリミットではありません。',
              pivot: '悪役に、主人公の目の前で期限を告げさせましょう。',
            }
          - {
              id: clock-half,
              name: '残り2日',
              at: 40,
              lane: clock,
              template: the-clock,
              text: '時間の半分が過ぎ、主人公は始まりよりも遠ざかっている。',
              expect: 'あらためて口にされる残り時間と、失った1日の代償。',
              trap: '何章にもわたってタイムリミットを忘れること。章の冒頭で時刻を示しましょう。',
              pivot: 'ページの上で一夜を過ぎさせ、主人公を眠らせないようにしましょう。',
            }
          - {
              id: clock-late,
              name: '最後の1日',
              at: 64,
              lane: clock,
              template: the-clock,
              text: '期限が早まる。当てにしていた時間は消えた。',
              expect: '時計が跳び、すべての計画が変更を迫られる。',
              trap: '唐突な繰り上げ。悪役か、主人公自身の失敗に引き起こさせましょう。',
              pivot: '主人公の直前の勝利を、期限を早めた原因にしましょう。',
            }
          - {
              id: clock-last,
              name: '最後の1時間',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: '最後の1時間を、ほぼリアルタイムで。',
              expect: '分単位のカウントダウンと、一瞬の余裕もなく間に合う主人公。',
              trap: '時間を余らせてタイムリミットに勝つこと。',
              pivot: '時計と主人公を交互に切り替え、両者が重なるまで続けましょう。',
            }
      - id: weeks
        label: '数週間'
        description: 'ゆっくり燃える導火線。裁判、選挙、発売日。'
        example: '3週間後に裁判が始まるのに、ただ1人の証人が行方不明だ。'
        beats:
          - {
              id: clock-start,
              name: 'カウントダウン開始',
              at: 14,
              lane: clock,
              template: the-clock,
              text: '期限がはっきりと告げられる。誰も止めなければ、何が、いつ起きるのか。',
              expect: '読者がカウントダウンできる日付。',
              trap: '遠すぎて誰も実感できない日付。最初の1週間で何かを失わせましょう。',
              pivot: '悪役に、主人公の目の前で期日を告げさせましょう。',
            }
          - {
              id: clock-half,
              name: '残り2週間',
              at: 40,
              lane: clock,
              template: the-clock,
              text: '時間は過ぎていき、主人公は始まりよりも遠ざかっている。',
              expect: 'あらためて口にされる日付と、失った1週間の代償。',
              trap: '何も失わないまま、ページの外で過ぎていく日々。',
              pivot: '主人公が毎朝目にする場所に、その日付を置きましょう。',
            }
          - {
              id: clock-late,
              name: '最後の数日',
              at: 64,
              lane: clock,
              template: the-clock,
              text: '期限が早まる。当てにしていた時間は消えた。',
              expect: '時計が跳び、数週間が数日になる。',
              trap: '唐突な繰り上げ。悪役か、主人公自身の失敗に引き起こさせましょう。',
              pivot: '主人公の直前の勝利を、期限を早めた原因にしましょう。',
            }
          - {
              id: clock-last,
              name: '最後の1日',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: '最後の1日を、1時間ずつ。',
              expect: 'ゆっくり燃えてきた導火線が残り1時間まで燃え進み、主人公は一瞬の余裕もなく間に合う。',
              trap: '時間を余らせてタイムリミットに勝つこと。',
              pivot: '最後の1日を時間単位で、それから分単位で数えましょう。',
            }
  - id: deadline
    step: clock
    type: text
    after: clock
    question: '期限を1行で'
    placeholder: 'サミットでウイルスが放出されるまで、あと72時間。'
    into: note.ticking-clock
  - id: stakes
    step: clock
    question: '何が懸かっている？'
    why: '下のカーブで「懸かっているもの」のラインがどこまで上がるかが決まります。タイムリミットのカードごとに1段ずつ上がります。'
    default: many
    choices:
      - id: someone
        label: '愛する人'
        description: '1つの命。それを失うのは主人公自身。'
        example: '日曜日までに身代金が払われなければ、彼女の息子が。'
      - id: many
        label: '大勢の命'
        description: '1つの建物、1つの街、見知らぬ人々を乗せた飛行機。'
        example: '朝のラッシュ時に地下鉄に乗っているすべての人。'
        beats:
          - {
              id: make-it-personal,
              name: '個人的な問題にする',
              at: 45,
              lane: hero,
              text: '脅威が、主人公の愛する人に及ぶ。見知らぬ人々は多すぎて実感がわかない。',
              trap: '一度も目を向けない街を救う主人公。',
            }
      - id: everyone
        label: 'すべての人'
        description: '1つの国、世界、物事のあり方そのもの。'
        example: '選挙、そしてそれとともに国が。'
        beats:
          - {
              id: make-it-personal,
              name: '個人的な問題にする',
              at: 45,
              lane: hero,
              text: '脅威が、主人公の愛する人に及ぶ。世界は大きすぎて実感がわかない。',
              trap: '大きすぎて抽象的になった懸かっているもの。1人の顔を見せましょう。',
            }
  - id: stakes-line
    step: clock
    type: text
    after: stakes
    question: '1行で'
    placeholder: '朝のラッシュ時に地下鉄に乗っているすべての人。'
    into: note.the-stakes
  - id: hero
    step: hero
    type: name
    question: '主人公'
    called: '主人公'
    placeholder: '水野律子'
    into: cast.lead
  - id: hero-fears
    step: hero
    type: text
    question: '主人公が最も恐れるもの'
    why: '悪役はそれを見つけ出します。創作ノートの主人公のページに入ります。'
    placeholder: 'また間に合わないこと。'
    into: cast.lead.fears
  - id: ally
    step: hero
    type: name
    question: '主人公を助けるのは誰か'
    called: '協力者'
    placeholder: '佐伯'
    into: cast.ally
  - id: twist
    step: twist
    question: 'どんでん返しは何？'
    why: 'どれを選んでも2枚のカードが加わります。早い段階で目に見える形で仕込む手がかりと、それを回収するどんでん返しです。'
    choices:
      - id: open
        label: '書きながら見つける'
        description: '手がかりとどんでん返しを1つずつ。それが何なのかを作品が教えてくれたら埋めます。'
        beats:
          - {
              id: plant,
              name: '目の前にある手がかり',
              at: 30,
              lane: hero,
              text: '読者が目にしながらも重く受け止めないもの。別のことで忙しいシーンの中に。',
              expect: 'フェアプレイ。読み返せば、それはずっとそこにあった。',
              trap: '目立ちすぎてどんでん返しを見抜かれる手がかり。あるいは、隠しすぎて反則に感じられる手がかり。',
            }
          - {
              id: twist,
              name: 'どんでん返し',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: '主人公も読者も、ずっと思い違いをしていたこと。',
              expect: '未来だけでなく、過去までも変えてしまう転換。',
              trap: '作品が積み上げてこなかったどんでん返し。',
              pivot: '告白ではなく、手がかりを通して明かしましょう。',
            }
      - id: ally
        label: '協力者こそが敵'
        description: '助けてくれる人物が、実は相手側のために動いている。'
        beats:
          - {
              id: plant,
              name: '{{cast.ally}}の違和感',
              at: 30,
              lane: hero,
              text: '{{cast.ally}}の言葉や知識に、つじつまの合わないものがある。示されながら、見過ごされる。',
              expect: 'フェアプレイ。読み返せば、それはずっとそこにあった。',
              trap: '親切すぎ、しかも早すぎる協力者。読者はそのパターンを見慣れています。',
            }
          - {
              id: twist,
              name: '{{cast.ally}}は敵側だった',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: '主人公が信じていた人物は、ずっと相手側に情報を流していた。',
              expect: '{{cast.ally}}が登場するすべてのシーンが、今では違って読める。',
              trap: '理由のない裏切り者。読者が半ば共感できる理由を与えましょう。',
              pivot: '最後にもう一度その人物を信じることで、主人公に真実を知らせましょう。',
            }
      - id: trap
        label: '勝利こそが計画だった'
        description: '主人公の勝利こそ、悪役が最初から望んでいたものだった。'
        beats:
          - {
              id: plant,
              name: 'うまく行きすぎる',
              at: 45,
              lane: hero,
              text: '思った以上にうまく運ぶ一手。安堵した主人公は、その理由を問わない。',
              expect: 'フェアプレイ。読み返せば、それはずっとそこにあった。',
              trap: 'それを指し示すこと。安堵の陰に隠しましょう。',
            }
          - {
              id: twist,
              name: '罠だった',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: '勝利は悪役の計画だった。主人公は悪役の仕事を代わりにやっていたのだ。',
              expect: '中盤の転換点が裏返る。',
              trap: 'すべてを見越していた悪役。見落としたことを1つ残しておきましょう。',
              pivot: '悪役に、主人公へ礼を言わせましょう。',
            }
      - id: wrong
        label: '見当違いの脅威'
        description: '主人公は、ずっと見当違いのものを止めようとしていた。'
        beats:
          - {
              id: plant,
              name: 'つじつまの合わない細部',
              at: 30,
              lane: hero,
              text: 'どの仮説にも当てはまらない事実。後で考えようと脇に置かれる。',
              expect: 'フェアプレイ。読み返せば、それはずっとそこにあった。',
              trap: '誰にも読み解けなかった細部。どこかを指し示していなければなりません。',
            }
          - {
              id: twist,
              name: '本当の標的',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: '脅威は探していた場所には最初からなく、タイムリミットは別の何かのためのものだった。',
              expect: '主人公のしてきたことはすべて見当違いの方向への一歩だったが、それでも意味があった。',
              trap: '作品全体を無にすること。見当違いの追跡からも何かを学ばせましょう。',
              pivot: '脇に置いた細部を、謎を解く鍵にしましょう。',
            }
      - id: inside
        label: '主人公も当事者'
        description: '脅威の根は、主人公がかつてしたこと、あるいはかつての主人公自身にある。'
        beats:
          - {
              id: plant,
              name: '古い名前',
              at: 30,
              lane: hero,
              text: '主人公の過去にまつわるものが現れ、軽く流される。',
              expect: 'フェアプレイ。読み返せば、それはずっとそこにあった。',
              trap: '読者が一度も聞いたことのない過去。重要になる前に見せておきましょう。',
            }
          - {
              id: twist,
              name: '最初から{{cast.lead}}が狙いだった',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: '脅威の根は主人公にある。昔の事件、昔の過ち、昔の自分。',
              expect: '悪役の計画は、最初のページから主人公に向けられていた。',
              trap: '主人公の問題にしてしまい、懸かっているものを忘れること。',
              pivot: '悪役に、主人公のしたことを語らせましょう。しかも、その言い分は正しいのです。',
            }
  - id: pov
    step: shape
    question: '視点'
    why: '悪役の視点があれば、読者は主人公の知らないことを知り、それを恐れながら読み進めます。'
    choices:
      - id: one
        label: '1つ'
      - id: two
        label: '主人公と悪役'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: villain-inside,
              name: '{{cast.antagonist}}の目を通して',
              at: 30,
              lane: villain,
              pov: cast.antagonist,
              text: '内側から見た計画。何を望み、なぜそれが本人にとって筋が通っているのか。',
              trap: '計画を説明する悪役。1つの精確な行動と、その代償を見せましょう。',
            }
          - {
              id: villain-learns,
              name: '{{cast.antagonist}}が{{cast.lead}}を知る',
              at: 42,
              lane: villain,
              pov: cast.antagonist,
              text: '相手側が、行く手を阻む者の存在を知り、計画を変える。',
              trap: '反応するだけの悪役。より上手の一手を打たせましょう。',
            }
          - {
              id: villain-ahead,
              name: '勝利目前の{{cast.antagonist}}',
              at: 76,
              lane: villain,
              pov: cast.antagonist,
              text: '頂点に立ち、結末を確信している悪役。そして、見落としているたった1つのこと。',
              trap: '勝ち誇ること。落ち着かせ、誰かに優しくさせましょう。',
            }
      - id: several
        label: '複数'
---
