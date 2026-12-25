---
template: book
name: 'ヤングアダルト'
description: '大人が与えてくれないものを望む10代の主人公、主人公が抗う世界、そして主人公だけのものである最初の選択。'
fiction: true
audience: young-adult
structure: save-the-cat
scene_structure: goal-conflict-outcome
target: 70000
start: chapters
# ジャンルなし：ヤングアダルトの本は恋愛小説にも、ファンタジーにも、ミステリーにもなれます。この
# テンプレートが用意するのは、そのどれにも必要なものです。読者と同じ年頃の主人公、その周りの大人、
# そして主人公が初めてひとりで選ぶ瞬間（docs/templates/README.md、「Built-ins」）。
subtemplates:
  entries: [young-lead, adult-in-charge, best-friend]
  notes: [premise, adult-world, first-choice]
defaults:
  role:
    lead: young-lead
steps:
  - id: story
    title: '物語'
    description: '作品を1行で。'
    tip: '若い読者は、上から目線で語りかけてくる本をすぐに見抜きます。主人公が口にするような言葉で、この1行を書きましょう。'
  - id: lead
    title: '主人公'
    description: '何歳で、何を望んでいるのか。'
    tip: '主人公は読者と同じ年頃か、少し年上です。その望みはいま切実なもの。来月なんて、永遠の先です。'
  - id: adults
    title: '大人の世界'
    description: '主人公に対して力を持つのは誰か、そして主人公が破ることになる規則。'
    tip: 'こうした本に出てくる優れた大人は、何かについて正しいものです。主人公には、読者が許せるような間違いをさせましょう。'
  - id: choice
    title: '最初の選択'
    description: '誰にも聞かずに、自分で選ぶ瞬間。'
    tip: '大人は手を貸せても、作品を締めくくる選択は主人公が下さなければなりません。クライマックスで主人公を救う人はいません。'
  - id: shape
    title: '視点と長さ'
    tip: '一人称と三人称一元視点が、この読者層が期待する語りです。語り手はその瞬間の中に置き、大人になってから振り返る語りにはしないようにしましょう。'
ask:
  - id: premise
    step: story
    type: text
    question: '物語を1行で'
    why: '作品のメモ「前提」に入ります。章が迷子になったときに立ち返る1行です。'
    placeholder: '16歳の少女が、町がお金をもらって忘れることにした手紙の束を見つけ、ひと夏のうちに誰かに読ませようとする。'
    into: note.premise
  - id: lead
    step: lead
    type: name
    question: '主人公'
    called: '主人公'
    into: cast.lead
  - id: age
    step: lead
    question: '主人公は何歳ですか？'
    why: '読者は背伸びして読みます。15歳の主人公の本は12歳から読まれます。作品の目標の長さもこれで決まります。'
    default: middle
    choices:
      - id: younger
        label: '13歳か14歳'
        description: '低めのヤングアダルト。初めての自由、家族はまだ身近。'
        target: 55000
      - id: middle
        label: '15歳か16歳'
        description: 'ヤングアダルトの中心。友達、初めての経験、そして合わなくなった規則。'
        target: 70000
      - id: older
        label: '17歳か18歳'
        description: '高めのヤングアダルト。家を出る日が見えてきて、大人の世界も見えてくる。'
        target: 80000
  - id: wants
    step: lead
    type: text
    question: '望んでいること'
    placeholder: '署名があってもなくても、都会の学校に進むこと。'
    into: cast.lead.wants
  - id: power
    step: adults
    question: '主人公に対して力を持つのは誰ですか？'
    why: '主人公を管理する大人を登場人物に加え、その大人が主人公に何を望んでいるかを問いかけます。'
    default: family
    choices:
      - id: family
        label: '家族'
        description: '親、保護者、独自の決まりがある家庭。'
        cast:
          - { name: '親', template: adult-in-charge, slot: cast.adult }
      - id: school
        label: '学校'
        description: '先生、コーチ、成績をつける場所。'
        cast:
          - { name: '先生', template: adult-in-charge, slot: cast.adult }
      - id: community
        label: '共同体'
        description: '町、信仰、チーム。誰もが主人公を知っている。'
        cast:
          - { name: '長老', template: adult-in-charge, slot: cast.adult }
      - id: society
        label: '社会全体'
        description: '国家、制度、主人公たちを従わせるために作られた世界。'
        cast:
          - { name: '権力者たち', template: adult-in-charge, slot: cast.adult }
  - id: rule
    step: adults
    type: text
    question: '最初に破る規則'
    placeholder: '暗くなってから、古い採石場の向こうへ行ってはいけない。'
    into: note.adult-world
  - id: choice
    step: choice
    type: text
    question: '主人公だけのものである最初の選択'
    why: 'メモ「最初の選択」に入ります。アウトラインができたら、作品の中に配置しましょう。'
    placeholder: '手紙を家族ではなく、新聞社に渡すこと。'
    into: note.first-choice
  - id: pov
    step: shape
    question: '視点'
    default: one
    choices:
      - id: one
        label: '語り手は1人'
      - id: two
        label: '語り手は2人、交互に'
        cast:
          - { name: '2人目の語り手', template: young-lead, role: lead, slot: cast.lead-2 }
        pov: [cast.lead, cast.lead-2]
      - id: several
        label: '複数'
---
