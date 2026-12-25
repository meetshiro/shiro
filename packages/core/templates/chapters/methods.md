---
template: chapter
name: 'Methods'
description: 'How the research was done, so that someone else could do it again.'
for: [academic]
ask:
  - { id: title, question: 'Chapter title', type: text, into: title, default: 'Methods' }
scenes:
  - {
      title: 'Approach',
      template: section-with-sources,
      label: Method,
      synopsis: 'Which approach does this thesis take, and why this one over the others?',
    }
  - {
      title: 'Data and sources',
      label: Method,
      synopsis: 'What was studied, how was it chosen, and how was it gathered?',
    }
  - { title: 'Analysis', label: Method, synopsis: 'How was the material analysed, step by step?' }
  - {
      title: 'Limits and ethics',
      label: Method,
      synopsis: 'What could this method not see, and which approval did it need?',
    }
---

> Could another researcher repeat this from what is written here?

> Which choice of method will the examiners question first, and where is it defended?
