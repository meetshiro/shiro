---
template: book
name: '恋愛小説'
description: '心の傷を抱えた2人の主人公、4つのレーンに並ぶラブストーリーのビート、取り入れる定番展開、そして読者が待ち望むシーン。'
genre: romance
start: beats
# 恋愛小説で「新しい章」「新しいシーン」「新しい項目」「新しいメモ」が提供するもの
# (docs/templates/README.md、「Subtemplates」)：読者が待ち望むシーン、その後のリアクション、
# 恋愛の主人公と、追加するすべての主人公のための8つのアーキタイプ。恋愛小説の章がデフォルトに
# なるのは、両方の視点を選んだ場合だけです(`pov`の質問)。
subtemplates:
  chapters: [romance-chapter]
  scenes:
    [meet-cute, first-kiss, the-fight, confession, grand-gesture, first-night, epilogue, reaction]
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
      best-friend,
      the-ex,
      rival-suitor,
      meddling-family,
      place,
    ]
  notes: [premise, outside-plot, tropes]
defaults:
  scene: null
  entry:
    place: place
  role:
    lead: romance-lead
steps:
  - id: story
    title: '物語'
    description: 'この本を一行で。何度でも書き換えられます。'
    tip: '裏表紙の一文のように書きましょう。誰が、何を望み、何が立ちはだかるのか。きっと10回は書き直すことになりますが、それこそが大事なのです。'
  - id: leads
    title: '主人公'
    description: '誰が恋に落ちるのか、そして2人それぞれを恋から遠ざけているものは何か。'
    tip: '心の傷は過去、誤った思い込みはそのせいで守っているルールです。恋の相手を、そのルールを守り通せなくする唯一の人にしましょう。'
  - id: together
    title: '2人を結びつけるもの'
    description: '2人を何度も同じ場所に引き戻す、外側のプロット。'
    tip: '優れた外側のプロットは、勝つことと愛することのどちらかを選ばせます。2人とも望みをかなえられるなら、物語は生まれません。'
  - id: tropes
    title: '定番展開'
    description: 'それぞれが、読者の待ち望むシーンをあるべき位置に加えます。'
    tip: '読者は定番展開を求めてやって来て、それをどう料理したかで読み続けます。期待されているものは守りつつ、「自分らしく」の欄を使って、それでも読者を驚かせましょう。'
  - id: heat
    title: '描写の濃さと結末'
    description: 'どこまでをページ上で描くか、そしてどう終わるか。'
    tip: '描写の濃さは信頼についていきます。最初のキスには何かを支払わせ、最初の夜には何かを変えさせましょう。'
  - id: shape
    title: '視点と長さ'
    tip: '章ごとに視点を切り替えるのが、このジャンルのリズムです。どの章も、もう一方の側を読みたくなる理由で締めくくりましょう。'
ask:
  - id: premise
    step: story
    type: text
    question: '物語を一行で'
    why: 'この本の前提のメモに入ります。シーンが迷子になったときに立ち返る一行です。'
    placeholder: 'ウェディングケーキ職人が店を守るため、隣の店の不機嫌なライバルと恋人のふりをする。'
    into: note.premise
  - id: lead-1
    step: leads
    type: name
    question: '主人公1'
    called: '主人公1'
    placeholder: 'Nell'
    into: cast.lead-1
  - id: lead-1-type
    step: leads
    question: '主人公1のタイプ'
    choices:
      - { id: open, label: '書きながら見つける' }
      - {
          id: grumpy,
          label: 'ぶっきらぼう',
          description: '心を閉ざし、口が悪く、ただ1人にだけ甘い。',
          variant: { cast.lead-1: lead-grumpy },
        }
      - {
          id: sunshine,
          label: '天真爛漫',
          description: '温かく、開けっぴろげで、明るさの陰に傷を隠している。',
          variant: { cast.lead-1: lead-sunshine },
        }
      - {
          id: rogue,
          label: '遊び人',
          description: '魅力的で、気ままで、決してひとところにとどまらない。',
          variant: { cast.lead-1: lead-rogue },
        }
      - {
          id: wallflower,
          label: '壁の花',
          description: '見過ごされがちで、静かに鋭く、選ばれることはめったにない。',
          variant: { cast.lead-1: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'ワンコ系',
          description: '一途で、ひたむきで、気持ちがすぐ顔に出る。',
          variant: { cast.lead-1: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: '冷徹',
          description: '感情を抑え、距離を置き、かつて手痛く傷ついた。',
          variant: { cast.lead-1: lead-ice-cold },
        }
      - {
          id: protector,
          label: '守護者',
          description: '自分以外の全員の面倒を見る。',
          variant: { cast.lead-1: lead-protector },
        }
      - {
          id: overachiever,
          label: '頑張り屋',
          description: '野心的で、几帳面で、恋愛は予定にない。',
          variant: { cast.lead-1: lead-overachiever },
        }
  - id: lead-1-wound
    step: leads
    type: text
    question: '何が恋から遠ざけていますか？'
    placeholder: '結婚式の祭壇に置き去りにされ、大げさな愛情表現を信じなくなった。'
    into: cast.lead-1.wound
  - id: lead-1-lie
    step: leads
    type: text
    question: 'そこから学んだ誤った思い込み'
    placeholder: '大げさな愛情表現は嘘。何も期待しないほうがいい。'
    into: cast.lead-1.lie
  - id: lead-2
    step: leads
    type: name
    question: '主人公2'
    called: '主人公2'
    placeholder: 'Theo'
    into: cast.lead-2
  - id: lead-2-type
    step: leads
    question: '主人公2のタイプ'
    choices:
      - { id: open, label: '書きながら見つける' }
      - {
          id: grumpy,
          label: 'ぶっきらぼう',
          description: '心を閉ざし、口が悪く、ただ1人にだけ甘い。',
          variant: { cast.lead-2: lead-grumpy },
        }
      - {
          id: sunshine,
          label: '天真爛漫',
          description: '温かく、開けっぴろげで、明るさの陰に傷を隠している。',
          variant: { cast.lead-2: lead-sunshine },
        }
      - {
          id: rogue,
          label: '遊び人',
          description: '魅力的で、気ままで、決してひとところにとどまらない。',
          variant: { cast.lead-2: lead-rogue },
        }
      - {
          id: wallflower,
          label: '壁の花',
          description: '見過ごされがちで、静かに鋭く、選ばれることはめったにない。',
          variant: { cast.lead-2: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'ワンコ系',
          description: '一途で、ひたむきで、気持ちがすぐ顔に出る。',
          variant: { cast.lead-2: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: '冷徹',
          description: '感情を抑え、距離を置き、かつて手痛く傷ついた。',
          variant: { cast.lead-2: lead-ice-cold },
        }
      - {
          id: protector,
          label: '守護者',
          description: '自分以外の全員の面倒を見る。',
          variant: { cast.lead-2: lead-protector },
        }
      - {
          id: overachiever,
          label: '頑張り屋',
          description: '野心的で、几帳面で、恋愛は予定にない。',
          variant: { cast.lead-2: lead-overachiever },
        }
  - id: lead-2-wound
    step: leads
    type: text
    question: '何が恋から遠ざけていますか？'
    placeholder: 'みんなが出ていったとき、ひとり家に残った。'
    into: cast.lead-2.wound
  - id: lead-2-lie
    step: leads
    type: text
    question: 'そこから学んだ誤った思い込み'
    placeholder: '人は去っていく。頼れるのは自分だけ。'
    into: cast.lead-2.lie
  - id: together
    step: together
    question: '何が2人を同じ場所に留めていますか？'
    why: '読者は多くを許してくれますが、さっさと立ち去れるはずの2人は許してくれません。外側のプロットのレーンに4枚のカードが加わり、恋愛がこじれるとき、それも一緒に崩れます。'
    choices:
      - id: competition
        label: 'コンテスト'
        description: '競技、レース、1人しか手にできない賞。'
        example: 'どちらも負けるわけにはいかない製菓コンテスト。'
        beats:
          - {
              id: outside-start,
              name: 'コンテストの開催',
              at: 8,
              lane: outside,
              text: '賞品とルール、そして2人それぞれが勝たなければならない理由。',
            }
          - {
              id: outside-rise,
              name: '抜きつ抜かれつ',
              at: 45,
              lane: outside,
              text: '手を組んで、あるいは競い合って勝ち進み、賭けられたものが大きくなる。',
            }
          - {
              id: outside-fall,
              name: '妨害',
              at: 72,
              lane: outside,
              text: 'コンテストが2人に牙をむき、片方がもう片方を裏切ったように見える。',
            }
          - {
              id: outside-end,
              name: '決勝',
              at: 93,
              lane: outside,
              text: 'コンテストが終わり、誰が勝つかより、2人が何を選ぶかが大切になる。',
            }
      - id: project
        label: 'プロジェクト'
        description: '一緒に仕上げなければならない仕事。改装、事件、結婚式。'
        example: '町に売られてしまう前に、古い灯台を修復する。'
        beats:
          - {
              id: outside-start,
              name: '仕事が舞い込む',
              at: 8,
              lane: outside,
              text: 'プロジェクトとその期限、そしてどちらも手を引けない理由。',
            }
          - {
              id: outside-rise,
              name: 'うまく回り始める',
              at: 45,
              lane: outside,
              text: '2人がうまくいっているからプロジェクトもうまくいき、それが2人を怖がらせる。',
            }
          - {
              id: outside-fall,
              name: '崩壊',
              at: 72,
              lane: outside,
              text: 'プロジェクトが破綻し、互いに相手のせいにする。',
            }
          - {
              id: outside-end,
              name: '完成',
              at: 93,
              lane: outside,
              text: 'プロジェクトが完成し、2人で築き上げたものが姿を現す。',
            }
      - id: journey
        label: '旅'
        description: 'ロードトリップ、長い道のり、逃げ場のない航海。'
        example: '亡き叔母の遺灰を、借りたワゴン車1台で国の端から端まで運ぶ。'
        beats:
          - {
              id: outside-start,
              name: '目の前の道',
              at: 8,
              lane: outside,
              text: 'どこへ行かなければならないのか、そしてなぜ一緒に行かなければならないのか。',
            }
          - {
              id: outside-rise,
              name: '道半ば',
              at: 45,
              lane: outside,
              text: '日常から遠く離れた旅が、2人の心を開いていく。',
            }
          - {
              id: outside-fall,
              name: '立ち往生',
              at: 72,
              lane: outside,
              text: '旅が止まり、2人の間のすべても止まる。',
            }
          - {
              id: outside-end,
              name: '到着',
              at: 93,
              lane: outside,
              text: '変わった2人がたどり着き、道の終わりが1つの問いを投げかける。',
            }
      - id: secret
        label: '秘密'
        description: 'どちらか、あるいは2人ともが、守るか見つけるかしなければならない隠しごと。'
        example: '彼女の家族を破滅させた手紙を誰が書いたのか、彼は知っている。'
        beats:
          - {
              id: outside-start,
              name: '秘密',
              at: 8,
              lane: outside,
              text: '何が隠されているのか、そしてそれが明るみに出たら誰が失うのか。',
            }
          - {
              id: outside-rise,
              name: '真実に近づく',
              at: 45,
              lane: outside,
              text: '2人は秘密に近づき、互いにも近づいていく。',
            }
          - {
              id: outside-fall,
              name: '暴露',
              at: 72,
              lane: outside,
              text: '最悪のタイミングで秘密が明るみに出る。',
            }
          - {
              id: outside-end,
              name: '真実の代償',
              at: 93,
              lane: outside,
              text: '真実の代償が支払われ、愛はその代価の一部にも、報いの一部にもなる。',
            }
      - id: own
        label: 'その他'
        example: '12月のあいだずっと、同じ宿で雪に閉じ込められる。'
        beats:
          - {
              id: outside-start,
              name: '外側のプロットの始まり',
              at: 8,
              lane: outside,
              text: '何が2人を引き合わせるのか、そしてなぜどちらも離れられないのか。',
            }
          - {
              id: outside-rise,
              name: '高まる緊張',
              at: 45,
              lane: outside,
              text: '外側のプロットが厳しさを増し、2人はいっそう互いを必要とする。',
            }
          - {
              id: outside-fall,
              name: 'すべてが狂う',
              at: 72,
              lane: outside,
              text: '恋愛がこじれるのと同時に、外側のプロットも崩れる。',
            }
          - {
              id: outside-end,
              name: '決着',
              at: 93,
              lane: outside,
              text: '外側のプロットが終わり、その終わり方をラブストーリーが決める。',
            }
  - id: outside
    step: together
    type: text
    after: together
    question: '一行で'
    placeholder: 'どちらも負けるわけにはいかない製菓コンテスト。'
    into: note.outside-plot
  - id: tropes
    step: tropes
    into: note.tropes
    type: tropes
    question: '定番展開'
    why: '2つか3つで十分です。1つひとつが読者への約束であり、多すぎると本がぼやけてしまいます。'
  - id: heat
    step: heat
    into: note.tropes
    question: '描写の濃さ'
    why: '下のカーブで描写の濃さの線がどこまで上がるかが決まり、最初のページから読者に何を期待すればいいかを伝えます。'
    default: closed
    choices:
      - {
          id: sweet,
          label: 'ピュア',
          description: 'せいぜいキスまで。緊張感はすべて視線と言葉の中に。',
        }
      - {
          id: closed,
          label: '扉を閉ざす',
          description: '欲望はページ上に描き、その先は扉の向こうに。',
        }
      - id: open
        label: '扉を開く'
        description: 'ラブシーンをページ上で、感情を軸に描く。'
        beats:
          - {
              id: first-night,
              name: '最初の夜',
              at: 55,
              lane: romance,
              text: '2人は互いを選び、そのシーンはそれによって何が変わるかを描く。',
              expect: '同意、欲望、そして身体的な転機の中にある感情の転機。',
              trap: '削っても物語が何も変わらないシーン。',
              template: first-night,
            }
      - id: explicit
        label: '露骨'
        description: '扉の向こうに隠すものは何もなく、それでもどのシーンも物語を前に進める。'
        beats:
          - {
              id: first-night,
              name: '最初の夜',
              at: 55,
              lane: romance,
              text: '2人は互いを選び、そのシーンはそれによって何が変わるかを描く。',
              expect: '同意、欲望、そして身体的な転機の中にある感情の転機。',
              trap: '削っても物語が何も変わらないシーン。',
              template: first-night,
            }
  - id: ending
    step: heat
    into: note.tropes
    question: '結末'
    why: '恋愛小説の読者は、最後に2人が結ばれることを当てにしています。「今のところ幸せに」なら、シリーズ化の余地が残ります。'
    choices:
      - id: hea
        label: '末永く幸せに'
        beats:
          - {
              id: epilogue,
              name: 'エピローグ',
              at: 100,
              lane: romance,
              text: 'その後の2人の暮らしをのぞき見て、それが続いていく証を示す。',
              expect: '果たされた約束。2人は一緒にいて、それでも自分らしさを失っていない。',
              template: epilogue,
              promise: true,
            }
      - {
          id: hfn,
          label: '今のところ幸せに',
          description: '最後には結ばれ、未来はまだ開かれている。',
        }
  - id: pov
    step: shape
    question: '視点'
    why: '視点が2つあれば、読者は2人それぞれが恋に落ちていく様子を見届けられます。1つなら、もう1人は謎のままです。'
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
