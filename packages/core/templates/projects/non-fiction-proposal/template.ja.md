---
template: book
name: '企画書付きノンフィクション'
description: '企画書で売り込むノンフィクション。企画書の各部をエージェントが読む順に並べ、その後にサンプル章を置きます。'
fiction: false
target: 60000
start: chapters
# この本は最初から手順「ノンフィクションの企画書」（packages/core/processes/book-proposal.md）に
# 沿って進む。各部のメモは本と同時に、手順専用のメモフォルダに作られ、サンプル章が原稿の最初の章に
# なる。どんな種類の本かによって、その種類の本を書くための節が決まる。
process: book-proposal
ask:
  - id: kind
    question: 'この本は'
    why: 'その種類の本を書くための節テンプレートが用意されます。'
    default: teaches
    choices:
      - id: teaches
        label: 'やり方を教える'
        description: '手順、方法、練習問題。読み終えた読者が何かをできるようになる本。'
        subtemplates: { scenes: [how-to-section, case-study, exercise, key-points] }
      - id: tells
        label: '実話を語る'
        description: '記録に残る出来事を、物語として語る本。'
        subtemplates: { scenes: [scene-from-the-record, the-context, reflection] }
      - id: argues
        label: '考えを論じる'
        description: '1つの主張と、その根拠、そしてそこから導かれること。'
        subtemplates: { scenes: [the-argument, case-study, reflection] }
---
