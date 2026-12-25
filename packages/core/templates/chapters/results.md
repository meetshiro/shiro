---
template: chapter
name: 'Results'
description: 'What the research found, shown before it is interpreted.'
for: [academic]
ask:
  - { id: title, question: 'Chapter title', type: text, into: title, default: 'Results' }
scenes:
  - {
      title: 'Overview',
      label: Results,
      synopsis: 'What are the main findings, in the order this chapter gives them?',
    }
  - {
      title: 'First finding',
      label: Results,
      synopsis: 'What does the evidence show, with the figure or the quotation that shows it?',
    }
  - {
      title: 'Second finding',
      label: Results,
      synopsis: 'What does the next piece of evidence show, and what does it add to the first?',
    }
  - {
      title: 'Summary',
      label: Results,
      synopsis: 'Which finding answers which part of the research question?',
    }
---

> Which part of the research question does this chapter answer?

> Is anything here already interpretation, which belongs in the discussion?
