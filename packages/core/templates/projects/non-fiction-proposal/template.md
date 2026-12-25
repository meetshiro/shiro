---
template: book
name: 'Non-fiction with a proposal'
description: 'A non-fiction book sold on proposal: the proposal’s parts in the order an agent reads them, then the sample chapter.'
fiction: false
target: 60000
start: chapters
# The book follows the Book proposal process (packages/core/processes/book-proposal.md) from the
# start: the note of each part is made with the book, in the process's own folder of Notes, and
# the sample chapter is the manuscript's first. What kind of book it is brings the sections
# that kind is written in.
process: book-proposal
ask:
  - id: kind
    question: 'The book'
    why: 'It brings the section templates that kind of book is written in.'
    default: teaches
    choices:
      - id: teaches
        label: 'Teaches how'
        description: 'Steps, methods, exercises: the reader comes away able to do something.'
        subtemplates: { scenes: [how-to-section, case-study, exercise, key-points] }
      - id: tells
        label: 'Tells a true story'
        description: 'Events from the record, told as a story.'
        subtemplates: { scenes: [scene-from-the-record, the-context, reflection] }
      - id: argues
        label: 'Argues an idea'
        description: 'A claim, its evidence, and what follows from it.'
        subtemplates: { scenes: [the-argument, case-study, reflection] }
---
