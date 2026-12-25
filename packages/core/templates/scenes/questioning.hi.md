---
template: scene
name: 'पूछताछ'
description: 'जासूस किसी संदिग्ध या गवाह से पूछताछ करता है, और कोई झूठ बोलता है।'
for: [mystery, cozy-mystery]
synopsis: '{{cast.detective}} को {{questioned}} से क्या चाहिए?'
pov: cast.detective
plotlines: ['जाँच-पड़ताल']
ask:
  - id: who
    question: 'किससे पूछताछ होती है?'
    into: var.questioned
    choices:
      - { id: suspect-1, label: 'संदिग्ध 1', value: '{{cast.suspect-1}}' }
      - { id: suspect-2, label: 'संदिग्ध 2', value: '{{cast.suspect-2}}' }
      - { id: suspect-3, label: 'संदिग्ध 3', value: '{{cast.suspect-3}}' }
      - { id: suspect-4, label: 'संदिग्ध 4', value: '{{cast.suspect-4}}' }
      - {
          id: culprit,
          label: 'अपराधी',
          description: 'बाक़ियों की तरह पूछताछ होती है, और वह बड़ी सफ़ाई से झूठ बोलता है।',
          value: '{{cast.culprit}}',
        }
      - { id: witness, label: 'एक गवाह', value: 'गवाह' }
---

> {{questioned}} जासूस को किस बात का यक़ीन दिलाना चाहता है?

> झूठ क्या है, और कौन-सा छोटा-सा सच्चा ब्योरा बाद में उसकी पोल खोल देगा?

> {{questioned}} के मुँह से किसी और के बारे में क्या निकल जाता है?

> {{cast.detective}} क्या नहीं पूछता, और क्यों?
