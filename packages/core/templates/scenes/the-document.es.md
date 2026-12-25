---
template: scene
name: 'El documento'
description: 'Una escena contada a través de un documento de la época: un periódico, un registro, un diario, un aviso.'
for: [historical]
synopsis: '¿Qué dice este documento, y qué sabe la historia que él no sabe?'
ask:
  - id: document
    question: '¿Qué tipo de documento es?'
    into: var.document
    choices:
      - { id: newspaper, label: 'Un artículo de periódico', value: 'este artículo' }
      - { id: record, label: 'Un registro oficial', value: 'este registro' }
      - { id: diary, label: 'Un diario personal', value: 'este diario' }
      - { id: notice, label: 'Un aviso, un cartel o una lista', value: 'este aviso' }
---

> ¿Quién escribió {{document}}, cuándo y para qué lector?

> ¿Qué palabras y giros de la época usa con los que tropezaría un lector de hoy?

> ¿Qué omite, o en qué se equivoca, que la historia sí sabe?

> ¿Es real, citado o inventado, y dónde lo dirá el libro?
