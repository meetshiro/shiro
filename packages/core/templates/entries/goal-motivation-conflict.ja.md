---
template: entry
name: '目標・動機・葛藤'
description: '何を望み、なぜ望むのか、そしてなぜ手に入らないのか。外面と内面の両面から。デブラ・ディクソンの手法に基づきます。'
kind: character
fields:
  # 外面：読者が勝ち取るのか失うのかを見届けられるもの
  outer_goal: '読者がその成否を見届けられるものとして、何を望んでいますか？'
  outer_motivation: 'なぜ1年前ではなく、今それが必要なのですか？'
  outer_conflict: '外の世界で、何が行く手を阻んでいますか？'
  opponent:
    {
      type: entry,
      kinds: [character],
      name: '敵対者',
      prompt: 'いちばん大きく立ちはだかるのは誰ですか？',
    }
  # 内面：口には出さずに望んでいるもの
  inner_goal: '口には出さずに、内心で何を望んでいますか？'
  inner_motivation: '過去の何が、それを必要とさせているのですか？'
  inner_conflict: '本人の中の何が、それを妨げていますか？'
  stakes: '失敗したら何を失いますか？'
  in_one_line: '何を望み、それはなぜで、何に阻まれているのか？1行で書いてください。'
---
