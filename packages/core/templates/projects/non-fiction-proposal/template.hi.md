---
template: book
name: 'प्रस्ताव के साथ नॉन-फ़िक्शन'
description: 'प्रस्ताव के आधार पर बिकने वाली नॉन-फ़िक्शन किताब: प्रस्ताव के हिस्से उसी क्रम में जिसमें एजेंट उन्हें पढ़ता है, फिर नमूना अध्याय।'
fiction: false
target: 60000
start: chapters
# किताब शुरू से ही “किताब का प्रस्ताव” प्रक्रिया (packages/core/processes/book-proposal.md) पर
# चलती है: हर हिस्से का नोट किताब के साथ बनता है, प्रक्रिया के अपने नोट फ़ोल्डर में, और
# नमूना अध्याय पांडुलिपि का पहला अध्याय होता है। किताब किस तरह की है, उससे वे खंड आते हैं
# जिनमें उस तरह की किताब लिखी जाती है।
process: book-proposal
ask:
  - id: kind
    question: 'किताब'
    why: 'इससे उन खंडों के टेम्पलेट आते हैं जिनमें इस तरह की किताब लिखी जाती है।'
    default: teaches
    choices:
      - id: teaches
        label: 'तरीक़ा सिखाती है'
        description: 'चरण, विधियाँ, अभ्यास: पढ़कर पाठक कुछ कर पाता है।'
        subtemplates: { scenes: [how-to-section, case-study, exercise, key-points] }
      - id: tells
        label: 'सच्ची कहानी कहती है'
        description: 'दर्ज घटनाएँ, कहानी की तरह कही गईं।'
        subtemplates: { scenes: [scene-from-the-record, the-context, reflection] }
      - id: argues
        label: 'एक विचार के पक्ष में तर्क देती है'
        description: 'एक दावा, उसके सबूत, और उससे क्या निकलता है।'
        subtemplates: { scenes: [the-argument, case-study, reflection] }
---
