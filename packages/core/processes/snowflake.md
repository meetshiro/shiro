---
process: planning
name: Snowflake planning
description: 'Plan a novel step by step, from one sentence to a list of scenes, after Randy Ingermanson.'
for: [fiction]
steps:
  - id: sentence
    name: One sentence
    prompts: ['What is the book about, in one sentence of fifteen words or fewer?']
  - id: paragraph
    name: One paragraph
    prompts: ['How does it start?', 'What are the three disasters?', 'How does it end?']
  - id: characters
    name: The characters
    prompts:
      [
        'Who are the main characters, and what is the storyline of each, in one sentence?',
        'What does each want in the abstract, and what concrete goal comes of it?',
        'What stands in the way of each, and what does each learn?',
      ]
  - id: page
    name: One page
    prompts: ['Turn each sentence of the paragraph into a paragraph of its own.']
  - id: synopses
    name: Character synopses
    prompts: ['Tell the story from each main character’s point of view, in a page.']
  - id: four-pages
    name: Four pages
    prompts: ['Turn each paragraph of the one-page synopsis into a page.']
  - id: charts
    name: Character charts
    prompts:
      [
        'Everything about each character: history, voice, what they want and what they need. Each one can become a World entry.',
      ]
  - id: scenes
    name: Scene list
    prompts:
      [
        'One line per scene: who has the point of view, and what happens. Then add the scenes to the binder and write.',
      ]
---
