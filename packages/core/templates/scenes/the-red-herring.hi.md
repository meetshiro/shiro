---
template: scene
name: 'भटकाने वाला सुराग'
description: 'एक झूठी राह, जिस पर पाठक यक़ीन कर सके, और जिसे अंत समझा दे।'
for: [mystery, cozy-mystery]
synopsis: 'सब कुछ {{framed}} की ओर ही इशारा क्यों करता है?'
label: 'भटकाने वाला सुराग'
plotlines: ['जाँच-पड़ताल']
ask:
  - id: framed
    question: 'यह किसकी ओर इशारा करता है?'
    into: var.framed
    choices:
      - { id: suspect-1, label: 'संदिग्ध 1', value: '{{cast.suspect-1}}' }
      - { id: suspect-2, label: 'संदिग्ध 2', value: '{{cast.suspect-2}}' }
      - { id: suspect-3, label: 'संदिग्ध 3', value: '{{cast.suspect-3}}' }
      - { id: suspect-4, label: 'संदिग्ध 4', value: '{{cast.suspect-4}}' }
---

> एक सावधान पाठक क्यों मानेगा कि यह {{framed}} ने किया?

> यह राह किसने बिछाई: अपराधी ने, संयोग ने, या {{framed}} के छिपाए किसी राज़ ने?

> यह कौन-सा सच्चा सुराग छिपाता है, या जासूस को उससे दूर रखता है?

> {{framed}} किस बात से बेगुनाह साबित होगा, और किस अध्याय में?
