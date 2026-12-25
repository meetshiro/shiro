---
template: book
name: 'ロマンタジー'
description: 'クエストと編み合わされた恋の物語。世界の敵同士の側にいる2人の主人公、代償のある魔法、生かしたい定番展開、そして恋愛とクエストを並べたレーン。'
genre: romantasy
start: beats
# 恋愛のシーン、その後の反応、そしてクエストに必要なもの：取引、肩を並べての戦い、支払われる魔法の
# 代償、裏切り。恋愛の主人公と、追加する主人公ごとのそのアーキタイプ。魔法と勢力は、このテンプレート
# 独自の entries/ と kinds/ から来ます。
subtemplates:
  chapters: [romance-chapter]
  scenes:
    [
      meet-cute,
      first-kiss,
      the-fight,
      confession,
      grand-gesture,
      first-night,
      epilogue,
      reaction,
      the-bargain,
      side-by-side,
      the-price-paid,
      the-betrayal,
    ]
  entries:
    [
      romance-lead,
      lead-grumpy,
      lead-sunshine,
      lead-rogue,
      lead-wallflower,
      lead-golden-retriever,
      lead-ice-cold,
      lead-protector,
      lead-overachiever,
      couple,
      place,
    ]
  notes: [tropes, quest]
defaults:
  scene: null
  entry:
    faction: faction
    magic: magic
    place: place
  role:
    lead: romance-lead
steps:
  - id: leads
    title: '2人の主人公'
    description: '恋に落ちるのは誰か。そしてそれぞれを恋から遠ざけているものは何か。'
    tip: 'ロマンタジーでは、心の傷はしばしば世界がもたらしたものです。戦争、喪失、誰も望まなかった力。世界がその思い込みを信じられるものにし、もう1人の主人公がそれを抱え続けられなくするのです。'
  - id: apart
    title: '2人を隔てるもの'
    description: '2人が結ばれることについて、世界は何と言っているか。'
    tip: '障害は誤解ではなく、世界のものにしましょう。敵対する陣営、絆、命令、生まれ持った本性。恋が勝ったとき、世界も少し変わるべきです。'
  - id: world
    title: '世界とその魔法'
    description: '魔法が従うルールと、魔法が奪う代償。'
    tip: '読者は、作品が守り続けるルールならどんなものでも受け入れます。代償は早めに、まだ大切でない誰かの身に示しましょう。そうすれば後で、大切な誰かの身に起きたときに痛みます。'
  - id: quest
    title: 'クエスト'
    description: '2人が外の世界で成し遂げなければならないこと。そして、なぜ2人そろって必要なのか。'
    tip: '2本の糸を編み合わせましょう。クエストが転じるたびに、恋も転じるべきです。どちらかが3章も黙り込めば、読者は気づきます。'
  - id: tropes
    title: '定番展開'
    description: 'それぞれが、読者の待つシーンを、あるべき位置に加えます。'
    tip: 'ロマンタジーの読者は定番展開で本を選びます。約束は守り、そのうえで世界にひねらせましょう。クエスト中の「強制的な接近」は、アパートでの「強制的な接近」とは別物です。'
  - id: heat
    title: '官能度と結末'
    description: 'どこまでページに描くか。そして作品が2人をどこに残すか。'
    tip: '読者は買う前に官能度を確かめます。シリーズなら巻末で戦争を終わらせずにおけますが、恋の物語を宙ぶらりんのまま終えて許されることはまずありません。'
  - id: shape
    title: '視点と長さ'
    tip: '視点が2つあれば、読者は2人それぞれの世界を生きられます。各章を、もう一方の側を読みたくなる理由で終えましょう。'
ask:
  - id: lead-1
    step: leads
    type: name
    question: '主人公1'
    called: '主人公1'
    placeholder: 'イゾルデ'
    into: cast.lead-1
  - id: lead-1-type
    step: leads
    question: '主人公1のタイプ'
    choices:
      - { id: open, label: '書きながら見つける' }
      - {
          id: grumpy,
          label: 'ぶっきらぼう',
          description: '心を閉ざし、無愛想で、ただ1人にだけ優しい。',
          variant: { cast.lead-1: lead-grumpy },
        }
      - {
          id: sunshine,
          label: '太陽のような人',
          description: '温かく、開けっぴろげで、明るさの陰に傷を隠している。',
          variant: { cast.lead-1: lead-sunshine },
        }
      - {
          id: rogue,
          label: '遊び人',
          description: '魅力的で、気ままで、ひとところに留まらない。',
          variant: { cast.lead-1: lead-rogue },
        }
      - {
          id: wallflower,
          label: '壁の花',
          description: '見過ごされがちで、ひそかに鋭く、選ばれることはめったにない。',
          variant: { cast.lead-1: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'わんこ系',
          description: '一途で、ひたむきで、気持ちがすべて顔に出る。',
          variant: { cast.lead-1: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: '氷のように冷たい',
          description: '自制的で、よそよそしく、かつて傷ついたことがある。',
          variant: { cast.lead-1: lead-ice-cold },
        }
      - {
          id: protector,
          label: '守り手',
          description: '自分以外の全員の面倒を見る。',
          variant: { cast.lead-1: lead-protector },
        }
      - {
          id: overachiever,
          label: '頑張り屋',
          description: '野心的で、ひたすら前へ進み、恋は計画に入っていない。',
          variant: { cast.lead-1: lead-overachiever },
        }
  - id: lead-1-wound
    step: leads
    type: text
    question: '恋から遠ざけているものは？'
    placeholder: '村でただ1人、戦争から生きて帰ってきた。'
    into: cast.lead-1.wound
  - id: lead-1-lie
    step: leads
    type: text
    question: 'そこから信じ込んだ嘘'
    placeholder: '死んでいった人たちに見合う自分でなければならない。'
    into: cast.lead-1.lie
  - id: lead-2
    step: leads
    type: name
    question: '主人公2'
    called: '主人公2'
    placeholder: 'ケイル'
    into: cast.lead-2
  - id: lead-2-type
    step: leads
    question: '主人公2のタイプ'
    choices:
      - { id: open, label: '書きながら見つける' }
      - {
          id: grumpy,
          label: 'ぶっきらぼう',
          description: '心を閉ざし、無愛想で、ただ1人にだけ優しい。',
          variant: { cast.lead-2: lead-grumpy },
        }
      - {
          id: sunshine,
          label: '太陽のような人',
          description: '温かく、開けっぴろげで、明るさの陰に傷を隠している。',
          variant: { cast.lead-2: lead-sunshine },
        }
      - {
          id: rogue,
          label: '遊び人',
          description: '魅力的で、気ままで、ひとところに留まらない。',
          variant: { cast.lead-2: lead-rogue },
        }
      - {
          id: wallflower,
          label: '壁の花',
          description: '見過ごされがちで、ひそかに鋭く、選ばれることはめったにない。',
          variant: { cast.lead-2: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'わんこ系',
          description: '一途で、ひたむきで、気持ちがすべて顔に出る。',
          variant: { cast.lead-2: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: '氷のように冷たい',
          description: '自制的で、よそよそしく、かつて傷ついたことがある。',
          variant: { cast.lead-2: lead-ice-cold },
        }
      - {
          id: protector,
          label: '守り手',
          description: '自分以外の全員の面倒を見る。',
          variant: { cast.lead-2: lead-protector },
        }
      - {
          id: overachiever,
          label: '頑張り屋',
          description: '野心的で、ひたすら前へ進み、恋は計画に入っていない。',
          variant: { cast.lead-2: lead-overachiever },
        }
  - id: lead-2-wound
    step: leads
    type: text
    question: '恋から遠ざけているものは？'
    placeholder: 'かつて自分の力を制御できなくなり、人が死んだ。'
    into: cast.lead-2.wound
  - id: lead-2-lie
    step: leads
    type: text
    question: 'そこから信じ込んだ嘘'
    placeholder: '感じすぎれば、人が燃える。'
    into: cast.lead-2.lie
  - id: apart
    step: apart
    question: '2人を隔てるものは？'
    why: '恋には、話し合えば済むことではなく、世界から突きつけられる「否」が必要です。どの答えも、世界がそれを告げる位置にカードを加えます。'
    choices:
      - id: sides
        label: '敵対する陣営'
        description: '2つの宮廷、2つの王国、そしてその間の戦争。'
        cast:
          - { name: '相手の陣営', template: faction, slot: cast.faction-2 }
        beats:
          - {
              id: whose-side,
              name: 'どちらの側か',
              at: 20,
              lane: outside,
              text: '互いに、相手がどの陣営に仕えているのか、そしてその陣営が自分の側に何をしてきたのかを知る。',
              trap: '歴史のない陣営。どちらにも、読者が信じられる恨みを持たせましょう。',
            }
          - {
              id: choosing-a-side,
              name: '陣営を選ぶ',
              at: 82,
              lane: romance,
              text: 'どちらかが、自分の陣営と相手の側のどちらかを選ばなければならず、その選択は帰る場所を失わせる。',
            }
      - id: bond
        label: '絆、あるいは取引'
        description: '互いを選ぶより先に、魔法や契約が2人を結びつける。'
        beats:
          - {
              id: the-bargain,
              name: '取引',
              at: 24,
              lane: romance,
              text: '2人を縛る契約や絆と、どちらかが後悔することになる条項。',
              expect: '声に出して告げられる条件と、2人より先に読者が気づく抜け穴。',
              trap: 'すべてを絆任せにすること。それでも2人は互いを選ばなければなりません。',
              template: the-bargain,
              promise: true,
            }
          - {
              id: the-bond-pulls,
              name: '絆が引き寄せる',
              at: 62,
              lane: romance,
              text: '絆のせいで、一方が他方の隠しているものを感じ取ってしまう。あるいはどちらも望まない選択を迫られる。',
            }
      - id: hunt
        label: '一方が他方を狩る'
        description: '暗殺者、捕縛者、やがて愛することになる相手のもとへ送られた狩人。'
        beats:
          - {
              id: the-order,
              name: '命令',
              at: 6,
              lane: outside,
              text: '誰が一方を他方のもとへ差し向けるのか。そして失敗すれば何を失うのか。',
            }
          - {
              id: the-order-comes-due,
              name: '命令の期限',
              at: 72,
              lane: outside,
              text: '命令を下した者たちが今すぐの遂行を求め、命令を負う者は選ばなければならない。',
              trap: '恋に落ちたとたんに立ち消える命令。むしろ声高になるべきです。',
            }
      - id: nature
        label: '一方の正体'
        description: '世界が狩り立て、あるいは禁じる力、血筋、種族。'
        beats:
          - {
              id: what-they-are,
              name: '正体',
              at: 58,
              lane: romance,
              text: '一方の本当の正体と、世界がその同族に何をしているのかを、もう一方が知る。',
              expect: '明かされた真実と、それでもそばに残るという選択。あるいは、まだ選べないこと。',
              promise: true,
            }
      - id: own
        label: 'その他'
  - id: magic-rule
    step: world
    type: text
    question: '魔法に何ができ、誰が使えるのか'
    why: 'これは「魔法」の項目に入ります。ルールがあるからこそ、読者は主人公たちの身を案じられます。何が2人を救え、何が救えないのかを知っているからです。'
    placeholder: '古の炎に触れられるのは絆を結んだ者だけ。それも、互いを通してのみ。'
    into: cast.magic.rule
  - id: magic-price
    step: world
    type: text
    question: '代償は何か'
    why: '大きな愛の表明が大きいのは、代償があるからです。誰かが愛のためにそれを払う前に、読者は代償を知っていなければなりません。'
    placeholder: '呪文を使うたびに記憶が1つ失われる。どの記憶かは誰にも選べない。'
    into: cast.magic.costs
  - id: languages
    step: world
    question: '架空の言語'
    choices:
      - id: none
        label: '今はなし'
      - id: some
        label: '独自の言語をいくつか'
        extensions: [languages]
  - id: quest
    step: quest
    question: 'クエストは何か'
    why: 'クエストのレーンに4枚のカードを加えます。恋が壊れるときにクエストも崩れ、恋が終わる場所でクエストも終わるように。'
    choices:
      - id: find
        label: '見つけ出すもの'
        description: '聖遺物、治療薬、行方知れずの世継ぎ。ほかの誰かより先に。'
        example: '枯れた森に残った最後の種。女王が残りを焼き払う前に。'
        beats:
          - {
              id: quest-start,
              name: 'クエストの始まり',
              at: 8,
              lane: outside,
              text: '何を見つけなければならないのか、ほかに誰がそれを狙っているのか、そしてなぜこの2人が送り出されるのか。',
            }
          - {
              id: quest-rise,
              name: '手がかりを追って',
              at: 45,
              lane: outside,
              text: '2人は目当てのものに近づき、旅路がそれぞれに相手の本当の姿を見せる。',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: '喪失',
              at: 72,
              lane: outside,
              text: 'それは失われるか、奪われるか、思っていたものではなかった。しかも、どちらかが手放したように見える。',
            }
          - {
              id: quest-end,
              name: '発見',
              at: 93,
              lane: outside,
              text: '2人はそれを見つけ、それをどうするかが世界と2人の行方を決める。',
            }
      - id: curse
        label: '解くべき呪い'
        description: '土地に、民に、あるいは2人のどちらかに。'
        example: '冬が来るたびに、王子を少しずつ石に変えていく呪い。'
        beats:
          - {
              id: quest-start,
              name: '呪い',
              at: 8,
              lane: outside,
              text: '誰が呪われているのか、呪いはどう働くのか、そして解けるかもしれないただ1つの方法。',
            }
          - {
              id: quest-rise,
              name: '解呪に近づく',
              at: 45,
              lane: outside,
              text: '最初の解き方が少しだけ効き、思った以上の代償を払うことになる。',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: '広がる呪い',
              at: 72,
              lane: outside,
              text: '呪いが強まるか、解こうとする者に牙をむく。',
            }
          - {
              id: quest-end,
              name: '解呪',
              at: 93,
              lane: outside,
              text: '呪いは解けるか、代償によって贖われる。そして愛がその鍵となるか、代償の一部となる。',
            }
      - id: war
        label: '勝つか止めるべき戦争'
        description: '軍勢、宮廷、条約、そしてその真ん中にいる2人。'
        example: '開戦まであと1か月の2つの王国と、2人にしか結べない条約。'
        beats:
          - {
              id: quest-start,
              name: '迫る戦争',
              at: 8,
              lane: outside,
              text: '誰が誰と戦うのか、なぜ今なのか、そして2人はそれぞれどちらの側にいるのか。',
            }
          - {
              id: quest-rise,
              name: '勝ち取った戦い',
              at: 45,
              lane: outside,
              text: '2人は力を合わせて何かを勝ち取り、それぞれの陣営が気づき始める。',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: '敗れた戦い',
              at: 72,
              lane: outside,
              text: 'ある戦いに敗れ、その責めが2人に向けられる。',
            }
          - {
              id: quest-end,
              name: '最後の戦い',
              at: 93,
              lane: outside,
              text: '戦争は勝利か、阻止か、終結を迎える。そしてその形は、2人が互いにとって何者なのかで決まる。',
            }
      - id: trial
        label: '生き延びるべき試練'
        description: '学院、トーナメント、全員が生き残れるわけではない試験。'
        example: '敗者が魔法を失う、魔法使いたちのトーナメント。'
        beats:
          - {
              id: quest-start,
              name: '試練の始まり',
              at: 8,
              lane: outside,
              text: 'ルール、褒賞、そして負けることの意味が、初日に告げられる。',
            }
          - {
              id: quest-rise,
              name: '折り返し地点',
              at: 45,
              lane: outside,
              text: '2人は互いのおかげで1つの試合を切り抜け、周りの者たちがそれを目にする。',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: '2人を引き裂く試合',
              at: 72,
              lane: outside,
              text: 'ある試合が2人を敵同士にするか、2人の愛する誰かを奪う。',
            }
          - {
              id: quest-end,
              name: '最後の試練',
              at: 93,
              lane: outside,
              text: '最後の試合。そして相手を失わないために、それぞれが何を手放す覚悟があるのか。',
            }
      - id: own
        label: 'その他'
        example: '盗み出された神を連れて、凍てついた海を渡る。'
        beats:
          - {
              id: quest-start,
              name: 'クエストの始まり',
              at: 8,
              lane: outside,
              text: 'クエストとは何か。そしてなぜこの2人が一緒に挑まなければならないのか。',
            }
          - {
              id: quest-rise,
              name: '険しくなる道',
              at: 45,
              lane: outside,
              text: 'クエストは厳しさを増し、2人はますます互いを必要とする。',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'すべてが崩れる',
              at: 72,
              lane: outside,
              text: '恋が壊れるのと同時に、クエストも崩れ去る。',
            }
          - {
              id: quest-end,
              name: '旅の終わり',
              at: 93,
              lane: outside,
              text: 'クエストが終わる。その終わり方を決めるのは恋の物語だ。',
            }
  - id: quest-line
    step: quest
    type: text
    after: quest
    question: 'ひとことで'
    placeholder: '枯れた森に残った最後の種。女王が残りを焼き払う前に。'
    into: note.quest
  - id: tropes
    step: tropes
    into: note.tropes
    type: tropes
    question: '定番展開'
    why: '2つか3つで十分です。どれも読者への約束であり、世界はそれだけでもう十分に騒がしいのですから。'
  - id: heat
    step: heat
    into: note.tropes
    question: '官能度'
    why: 'ロマンタジーの読者はこれを「スパイス」と呼び、買う前に確かめます。下のカーブで官能度の線がどこまで上がるかが、これで決まります。'
    default: closed
    choices:
      - {
          id: sweet,
          label: 'スイート',
          description: 'せいぜいキスまで。緊張感は、視線や誓い、すんでのところで起きない出来事に宿る。',
        }
      - {
          id: closed,
          label: '扉を閉ざす',
          description: '欲望はページに描き、その先は扉の向こうへ。',
        }
      - id: open
        label: '扉を開く'
        description: 'ラブシーンをページに描く。感情を伝えるために。'
        beats:
          - {
              id: first-night,
              name: '初めての夜',
              at: 55,
              lane: romance,
              text: '2人は互いを選び、そのシーンが、2人が互いにとって、そしてそれぞれの陣営にとって何者なのかを変える。',
              expect: '同意と欲望、そして身体の転換点の内側にある感情の転換点。',
              trap: 'クエストにとってなくても困らないシーン。',
              template: first-night,
            }
      - id: explicit
        label: '露骨に描く'
        description: '扉の向こうに隠すものは何もない。それでも、どのシーンも物語を前に進める。'
        beats:
          - {
              id: first-night,
              name: '初めての夜',
              at: 55,
              lane: romance,
              text: '2人は互いを選び、そのシーンが、2人が互いにとって、そしてそれぞれの陣営にとって何者なのかを変える。',
              expect: '同意と欲望、そして身体の転換点の内側にある感情の転換点。',
              trap: 'クエストにとってなくても困らないシーン。',
              template: first-night,
            }
  - id: ending
    step: heat
    into: note.tropes
    question: '結末'
    why: '読者は、恋の物語が幸せに終わること、あるいはそこへ向かう途中であることを当てにしています。シリーズなら、クエストは続けられます。'
    choices:
      - id: hea
        label: 'いつまでも幸せに'
        beats:
          - {
              id: epilogue,
              name: 'エピローグ',
              at: 100,
              lane: romance,
              text: 'その後の2人の暮らしと、2人が築いた世界を垣間見せる。',
              expect: '果たされた約束。一緒にいて、それでも自分らしいままの2人。',
              template: epilogue,
              promise: true,
            }
      - {
          id: hfn,
          label: 'ひとまずの幸せ',
          description: '最後には一緒にいるが、世界はまだ落ち着かない。',
        }
      - id: series
        label: 'シリーズ第1巻'
        description: 'クエストは次の巻へ続く。恋の物語はこの巻を、約束か傷で締めくくる。'
        beats:
          - {
              id: what-comes-next,
              name: 'この先に待つもの',
              at: 99,
              lane: outside,
              text: 'クエストはひとまず果たされ、最後のページが、それによって何が目覚めたのかを見せる。',
              expect: '次の巻を開く理由。2人はまだ立っている。寄り添っているか、痛むほどに壊れているか。',
              trap: '作品全体を台無しにするクリフハンガー。',
            }
  - id: pov
    step: shape
    question: '視点'
    why: '視点が2つあれば、読者は世界のそれぞれの側を見て、2人が恋に落ちていく様子を見届けられます。視点が1つなら、もう一方は謎のままです。'
    default: two
    choices:
      - id: one
        label: '1つ'
      - id: two
        label: '主人公2人が交互に'
        pov: [cast.lead-1, cast.lead-2]
        subtemplates: { chapters: [romance-chapter] }
        defaults: { chapter: romance-chapter }
      - id: several
        label: '複数'
---
