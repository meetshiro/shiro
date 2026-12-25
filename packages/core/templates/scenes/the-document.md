---
template: scene
name: 'The document'
description: 'A scene told through a document of the period: a newspaper, a record, a diary, a notice.'
for: [historical]
synopsis: 'What does this document say, and what does the story know that it does not?'
ask:
  - id: document
    question: 'What kind of document is it?'
    into: var.document
    choices:
      - { id: newspaper, label: 'A newspaper article', value: 'this article' }
      - { id: record, label: 'An official record', value: 'this record' }
      - { id: diary, label: 'A diary or a journal', value: 'this diary' }
      - { id: notice, label: 'A notice, a poster or a list', value: 'this notice' }
---

> Who wrote {{document}}, when, and for which reader?

> Which words and forms of the period does it use that a reader today would stumble on?

> What does it leave out, or get wrong, that the story knows?

> Is it real, quoted or invented, and where will the book say so?
