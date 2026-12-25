---
template: chapter
name: 'Literature review'
description: 'What the field knows, where it disagrees, and the gap this thesis fills.'
for: [academic]
ask:
  - { id: title, question: 'Chapter title', type: text, into: title, default: 'Literature review' }
scenes:
  - { title: 'State of the field', template: section-with-sources, label: Literature }
  - {
      title: 'Debates',
      template: section-with-sources,
      label: Literature,
      synopsis: 'Where do the main authors disagree, and on what?',
    }
  - {
      title: 'The gap',
      label: Literature,
      synopsis: 'What has no one yet asked, or answered, that this thesis will?',
    }
---

> Which bodies of work does this review cover, and which does it leave out on purpose?

> How does it lead the reader to the research question?
