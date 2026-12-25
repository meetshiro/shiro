---
process: publishing
name: Book proposal
description: 'The parts of a non-fiction proposal, in the order an agent reads them, then a sample chapter.'
for: [non-fiction]
steps:
  - id: overview
    name: Overview
    prompts:
      [
        'What is the book about, in one sentence?',
        'Why now?',
        'What will the reader know or be able to do by the end?',
      ]
  - id: audience
    name: Audience
    prompts:
      [
        'Who will buy this book, and where do they already go for it?',
        'How many of them are there, and how do you know?',
      ]
  - id: comparables
    name: Comparable titles
    prompts:
      [
        'Which three to five recent books sit next to it on the shelf?',
        'For each: what does it do well, and what does yours do that it does not?',
      ]
  - id: platform
    name: Author platform
    prompts:
      [
        'Why are you the one to write this book?',
        'Who already listens to you, and how many of them?',
      ]
  - id: marketing
    name: Marketing
    prompts:
      [
        'What will you do yourself to reach readers when the book comes out?',
        'Which people, groups or outlets will help, and why?',
      ]
  - id: chapters
    name: Chapter summaries
    prompts: ['What does each chapter do, in a paragraph?']
  - id: sample
    name: Sample chapter
    into: manuscript
    words: 5000
    prompts: ['Write one chapter as it will be in the book.']
---
