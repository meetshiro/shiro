---
template: chapter
name: 'Discussion'
description: 'What the results mean beside the literature, and what they cannot show.'
for: [academic]
ask:
  - { id: title, question: 'Chapter title', type: text, into: title, default: 'Discussion' }
scenes:
  - {
      title: 'What the findings mean',
      template: section-with-sources,
      label: Discussion,
      synopsis: 'How do the findings answer the research question?',
    }
  - {
      title: 'Against the literature',
      template: section-with-sources,
      label: Discussion,
      synopsis: 'Which earlier work do the findings confirm, and which do they challenge?',
    }
  - { title: 'Limits', label: Discussion, synopsis: 'What can these findings not claim, and why?' }
  - {
      title: 'Implications',
      label: Discussion,
      synopsis: 'What follows for research, or for practice?',
    }
---

> Does every claim here go back to a result, and is every result discussed?

> What would make an examiner say the thesis overreaches?
