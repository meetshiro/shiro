---
template: book
name: 'ホラー'
description: '怪物より先に戦慄を。脅威のルール、幕ごとのエスカレート、そしてどこかおかしな細部。'
genre: horror
start: beats
subtemplates:
  scenes: [the-first-wrong-thing, the-warning, the-dread, the-monster-seen]
  entries: [place]
  notes: [threat-rules]
defaults:
  scene: null
  entry:
    place: place
steps:
  - id: rules
    title: 'ルール'
    description: '作品に取り憑くものは何か、誰に取り憑くのか、そして何ができて何ができないのか。'
    tip: '最初の脅かしの前にルールを書き、それを守りましょう。恐怖は読者が半分知っているルールから生まれ、戦慄はまだ知らないひとつのルールから生まれます。'
  - id: wrong
    title: '最初の異変'
    description: 'おかしなことが始まる場所。気のせいで片づけられるくらい小さなもの。'
    tip: '分別のある人なら見過ごすくらい小さくしましょう。読者は見過ごしません。'
  - id: dread
    title: '戦慄'
    description: '恐怖がどう高まるか、そして怪物がどれだけ長く姿を見せずにいるか。'
    tip: '怪物が姿を見せないページが続くほど、読者は頭の中で怪物を作り上げ、しかもより恐ろしく作り上げます。見せるのは遅く、そして読者の予想より少なく。'
  - id: reveal
    title: '真相'
    description: 'その背後にあるもの。そして、最初にそこを指し示す手がかり。'
    tip: '真相はルールを説明するものであって、恐怖を説明で消すものではありません。誰にも説明のつかないことをひとつ残しましょう。'
  - id: ending
    title: '結末と長さ'
    tip: 'ホラーの読者は暗い結末は許しても、安っぽい結末は決して許しません。生き残るものは、その代償を払っているべきです。'
ask:
  - id: premise
    step: rules
    type: text
    question: '物語を1行で'
    why: '作品の前提メモに入ります。シーンが怖がらせることを忘れたときに立ち返る1行です。'
    placeholder: '夜勤の看護師が、すべての時計が同じ時刻で止まる屋敷で働き始める。'
    into: note.premise
  - id: lead
    step: rules
    type: name
    question: '誰の身に起こるのか'
    called: '主人公'
    placeholder: '綾'
    into: cast.lead
  - id: threat
    step: rules
    type: name
    question: '何が取り憑くのか'
    called: '脅威'
    placeholder: '下宿人'
    into: cast.threat
  - id: rules
    step: rules
    type: text
    question: 'できること、できないこと'
    why: '「ルール」メモに入ります。読者は怪物の何でも許しますが、自らのルールを破ることだけは許しません。'
    placeholder: '招かれた場所にしか入れず、そして招かれたことをすべて覚えている。'
    into: note.threat-rules
  - id: wrong
    step: wrong
    question: '異変はどこから始まる？'
    why: '最初の異変のカードと、作品がどんな種類のホラーになるかが決まります。'
    choices:
      - id: place
        label: '場所に'
        description: '家、道、町。その中の何かが動いている。'
        beats:
          - {
              id: first-wrong-thing,
              name: '最初の異変',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'その場所の何かがおかしい。動いている、開いている、なかったはずのものがある。',
              expect: '恐怖の前の不安。小さく、肌で感じ、気のせいで片づけられる何か。',
              trap: 'バタンと閉まる扉。うるさすぎるし、早すぎます。',
              pivot: '主人公に元に戻させ、翌日またおかしくなっているのを見つけさせます。',
            }
      - id: someone
        label: '誰かに'
        description: '大切な人が、決して言わないこと、しないことをする。'
        beats:
          - {
              id: first-wrong-thing,
              name: '最初の異変',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: '身近な人が決してしないはずのことをし、しかもそれを覚えていない。',
              expect: '恐怖の前の不安。小さく、肌で感じ、気のせいで片づけられる何か。',
              trap: '明らかに取り憑かれている人。否定できる余地を残しましょう。',
              pivot: '優しさから出た行動を、どこか間違ったやり方でさせます。',
            }
      - id: world
        label: '世界に'
        description: '動物、天気、ニュース。すべてが一度に少しずつずれている。'
        beats:
          - {
              id: first-wrong-thing,
              name: '最初の異変',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'すべてが一度に少しずつずれている。鳥、潮、隣の住人。',
              expect: '恐怖の前の不安。小さく、肌で感じ、気のせいで片づけられる何か。',
              trap: '世界が変わったと語ってしまうこと。誰も口にしないひとつのことを見せましょう。',
              pivot: '子どもか動物に最初に気づかせます。',
            }
      - id: mind
        label: '自分自身に'
        description: '失われた時間、辻褄の合わない記憶。自分自身が信じられない。'
        beats:
          - {
              id: first-wrong-thing,
              name: '最初の異変',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: '自分の1日にぽっかり空いた穴。失われた時間、あるいは辻褄の合わない記憶。',
              expect: '恐怖の前の不安。小さく、肌で感じ、気のせいで片づけられる何か。',
              trap: '主人公は信用できないと読者に告げること。空白を見せ、読者にも一緒に疑わせましょう。',
              pivot: '別の誰かに、それを違うふうに覚えていさせます。',
            }
  - id: dread
    step: dread
    question: '戦慄はどう高まる？'
    why: '下の曲線で戦慄の線がどこまで高まるか、そして怪物がいつ姿を見せるかが決まります。怪物のカードは後ろへドラッグしましょう。姿を見せない時間が長いほど、恐ろしくなります。'
    default: creeping
    choices:
      - id: quiet
        label: '静か'
        description: '不安と疑念。脅威の全身は最後まで見えないかもしれない。'
        moves: { monster-seen: 86 }
      - id: creeping
        label: 'じわじわ'
        description: 'ゆっくりと積み上げ、やがて恐怖が襲いかかり、襲いかかり続ける。'
      - id: relentless
        label: '容赦なし'
        description: '最初の数章から恐怖が続き、ページの上で死体が出る。'
        moves: { monster-seen: 60 }
        beats:
          - {
              id: first-death,
              name: '最初の死',
              at: 33,
              lane: threat,
              text: '誰かが死に、脅威が本物になる。',
              expect: '誰も安全ではないという、早い段階での証拠。',
              trap: '読者が一度も会ったことのない人物の死。読者が好きになり始めた人物を選びましょう。',
              pivot: '真っ昼間に起こします。',
            }
  - id: reveal
    step: reveal
    question: 'その背後にあるものは？'
    why: '過去の出来事のレーンに2枚のカードが加わります。早い段階で仕込む痕跡と、それを回収する真相です。'
    choices:
      - id: past
        label: '遠い昔の出来事'
        description: 'この場所で起きた犯罪、埋葬、破られた約束。'
        beats:
          - {
              id: trace,
              name: '出来事の痕跡',
              at: 35,
              lane: past,
              text: '1枚の写真、墓、削り取られた名前。過去が透けて見えているのに、誰も尋ねない。',
              trap: 'それ自体で意味がわかってしまう手がかり。まだ何の意味もないままにしておきましょう。',
            }
          - {
              id: the-reveal,
              beat: 'プロットポイント2',
              name: 'ここで起きたこと',
              at: 75,
              lane: past,
              promise: true,
              text: '昔の犯罪が明るみに出て、ようやくルールの意味がわかる。',
              expect: 'ルールを説明し、事態をさらに悪くする真実。',
              trap: '恐怖を説明で消してしまうこと。「なぜ」には答え、「何か」は残しましょう。',
              pivot: '主人公自身の筆跡の中や、自分の家族の中に見つけさせます。',
            }
      - id: them
        label: '主人公がしたこと'
        description: '主人公がそれを持ち込み、ずっと隠してきた。'
        beats:
          - {
              id: trace,
              name: '主人公が語らないこと',
              at: 35,
              lane: past,
              text: '主人公が話題を変え、読者はそれに気づく。',
              trap: 'トリックで読者から隠すこと。主人公が隠すのと同じやり方で隠しましょう。',
            }
          - {
              id: the-reveal,
              beat: 'プロットポイント2',
              name: '主人公がしたこと',
              at: 75,
              lane: past,
              promise: true,
              text: '主人公の秘密が明るみに出る。それをここに持ち込んだのは主人公だった。',
              expect: 'ルールを説明し、事態をさらに悪くする真実。',
              trap: '主人公を別人に変えてしまう秘密。読者が知っていた同じ人物の、全体像であるべきです。',
              pivot: 'それを語るのを、脅威自身にします。',
            }
      - id: chosen
        label: '選ばれていた'
        description: 'それは最初から主人公を狙っていた。主人公が憎むことになる理由で。'
        beats:
          - {
              id: trace,
              name: 'なぜ主人公なのか',
              at: 35,
              lane: past,
              text: 'それが主人公だけを狙って来たというしるし。だが、偶然として受け取られる。',
              trap: '予言。小さく、人間的なものにしましょう。名前、日付、面影。',
            }
          - {
              id: the-reveal,
              beat: 'プロットポイント2',
              name: 'それが主人公を狙った理由',
              at: 75,
              lane: past,
              promise: true,
              text: 'それが最初から何を望んでいたのかを知り、その理由を憎む。',
              expect: 'ルールを説明し、事態をさらに悪くする真実。',
              trap: '主人公を特別な存在にする理由。罪のある者にするか、ただ運が悪かっただけにしましょう。',
              pivot: 'その理由を、主人公が愛しているものにします。',
            }
      - id: none
        label: '説明はつかない'
        description: '理由も治す方法もない。意味をなさないものの恐怖。'
        beats:
          - {
              id: trace,
              name: 'ひとつの仮説',
              at: 35,
              lane: past,
              text: '誰かが説明を持ち出し、それはほとんど辻褄が合う。',
              trap: '読者がすぐに退ける仮説。読者が信じたかった仮説であるべきです。',
            }
          - {
              id: the-reveal,
              beat: 'プロットポイント2',
              name: '答えはない',
              at: 75,
              lane: past,
              text: '説明は崩れる。理解することはできず、生き延びることしかできない。',
              expect: '足元をすくわれる。唯一すがれたものが間違っていた。',
              trap: '肩をすくめて終わること。答えがないことが、主人公に何かを失わせなければなりません。',
              pivot: '仮説を一度だけ通用させ、それきり二度と通用させないようにします。',
            }
  - id: ending
    step: ending
    question: 'どう終わる？'
    why: '最後のカードが決まり、作品の最後のページにもうひとつ異変を残すかどうかも決まります。'
    default: sting
    choices:
      - id: survive
        label: '逃げ延びる'
        description: '終わった。だが主人公は、もう以前の自分ではない。'
        beats:
          - {
              id: daylight,
              beat: '結末',
              name: '夜明け',
              at: 97,
              lane: lead,
              text: 'すべてが終わったとき、主人公とその場所に残っているもの。',
              expect: '安堵と、払った代償の勘定。',
              trap: '元どおりに戻ること。1ページ目の自分には、もう戻れません。',
            }
      - id: sting
        label: 'まだ終わらない'
        description: '逃げ延びる。だが、最後のページはそうではないと告げる。'
        beats:
          - {
              id: daylight,
              beat: '結末',
              name: '夜明け',
              at: 97,
              lane: lead,
              text: 'すべてが終わったように見えるとき、主人公とその場所に残っているもの。',
              expect: '安堵と、払った代償の勘定。',
              trap: '元どおりに戻ること。1ページ目の自分には、もう戻れません。',
            }
          - {
              id: last-wrong-thing,
              name: 'もうひとつの異変',
              at: 99,
              lane: threat,
              promise: true,
              text: '最後の小さな異変。まだ終わっていない。',
              expect: '読者が待っている最後のひと刺し。最初の異変の残響。',
              trap: '安っぽい衝撃のために結末を台無しにするひと刺し。意味のあるものにしましょう。',
            }
      - id: lost
        label: 'それが勝つ'
        description: '誰も逃げられない。あるいは、無事に逃げられる者はいない。'
        beats:
          - {
              id: daylight,
              beat: '結末',
              name: 'それが残したもの',
              at: 97,
              lane: threat,
              text: 'それは望んだものを手に入れ、読者はその代償を目にする。',
              expect: '作品が約束したとおりの暗さで、それ以上は暗くない結末。',
              trap: '意味のない絶望。失ったものが、この物語が何についての物語だったのかを示すようにしましょう。',
            }
---
