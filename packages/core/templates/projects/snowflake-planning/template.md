---
template: book
name: 'Snowflake planning'
description: 'The Snowflake method from the first page: a note for each of its steps to fill in order, the characters it asks for, and an outline on its three disasters.'
fiction: true
structure: three-act
scene_structure: goal-conflict-outcome
target: 90000
start: chapters
# The book follows the Snowflake process (packages/core/processes/snowflake.md) from the start:
# the note of each of its steps is made with the book, in the process's own folder of Notes,
# and the drawer walks them in order. The template adds what the notes alone cannot hold: a
# page in the World for each main character, and the outline the paragraph sketches.
process: snowflake
subtemplates:
  entries: [snowflake-character, character-interview, goal-motivation-conflict]
defaults:
  role:
    lead: snowflake-character
---
