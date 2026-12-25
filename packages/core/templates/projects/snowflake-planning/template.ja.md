---
template: book
name: 'スノーフレーク法で構想'
description: '最初のページからスノーフレーク法で。順に埋めていく各ステップのメモ、この方法が求める登場人物、そして3つの災難に沿ったアウトライン。'
fiction: true
structure: three-act
scene_structure: goal-conflict-outcome
target: 90000
start: chapters
# この作品は最初からスノーフレーク法の手順（packages/core/processes/snowflake.md）に沿って進みます。
# 各ステップのメモは作品と一緒に、手順専用のメモフォルダーに作られ、詳細パネルが順番に案内します。
# テンプレートは、メモだけでは扱えないものを加えます。主要な登場人物ごとの世界観のページと、
# 段落が描くアウトラインです。
process: snowflake
subtemplates:
  entries: [snowflake-character, character-interview, goal-motivation-conflict]
defaults:
  role:
    lead: snowflake-character
---
