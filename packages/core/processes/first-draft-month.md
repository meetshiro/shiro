---
process: drafting
name: A first draft in a month
description: '50,000 words in 30 days: a little every day, no going back.'
steps:
  - id: plan
    name: What it is about
    prompts: ['Who wants what, and what stands in the way? Three lines are enough to start.']
  - id: quarter
    name: 12,500 words
    into: manuscript
    words: 12500
    prompts: ['Write forward. Fix nothing yet.']
  - id: half
    name: 25,000 words
    into: manuscript
    words: 25000
    prompts: ['The middle: raise the stakes.']
  - id: three-quarters
    name: 37,500 words
    into: manuscript
    words: 37500
    prompts: ['Head for the end you know, or find it.']
  - id: done
    name: 50,000 words
    into: manuscript
    words: 50000
    prompts: ['Finish the draft. Revision comes later, with the passes.']
---
