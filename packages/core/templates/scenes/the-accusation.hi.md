---
template: scene
name: 'इल्ज़ाम'
description: 'किसी पर इल्ज़ाम लगता है, और लगता है कि मामला यहीं ख़त्म हो गया।'
for: [mystery, cozy-mystery]
synopsis: '{{accused}} पर इल्ज़ाम लगाना सही क्यों लगता है?'
plotlines: ['जाँच-पड़ताल']
ask:
  - id: accused
    question: 'इल्ज़ाम किस पर लगता है?'
    into: var.accused
    choices:
      - {
          id: suspect-1,
          label: 'संदिग्ध 1',
          description: 'ग़लत जवाब, और यक़ीन दिलाने वाला।',
          value: '{{cast.suspect-1}}',
        }
      - {
          id: suspect-2,
          label: 'संदिग्ध 2',
          description: 'ग़लत जवाब, और यक़ीन दिलाने वाला।',
          value: '{{cast.suspect-2}}',
        }
      - {
          id: culprit,
          label: 'अपराधी, बहुत जल्दी',
          description: 'सही जवाब, पर बिना सबूत के, और वह टिक नहीं पाता।',
          value: '{{cast.culprit}}',
        }
---

> {{accused}} पर इल्ज़ाम कौन लगाता है, और किस सबूत के आधार पर?

> ऐसा क्या है जिससे लगता है कि मामला ख़त्म हो गया, पाठक को भी?

> {{cast.detective}} ऐसा क्या देखता है जो मेल नहीं खाता?

> इल्ज़ाम झूठा साबित हो जाने के बाद भी, {{accused}} को इसकी क्या क़ीमत चुकानी पड़ती है?
