---
process: drafting
name: एक महीने में पहला ड्राफ़्ट
description: '30 दिनों में 50,000 शब्द: हर दिन थोड़ा-सा, पीछे मुड़कर देखे बिना।'
steps:
  - id: plan
    name: यह किस बारे में है
    prompts:
      ['कौन क्या चाहता है, और रास्ते में क्या खड़ा है? शुरुआत के लिए तीन पंक्तियाँ काफ़ी हैं।']
  - id: quarter
    name: 12,500 शब्द
    into: manuscript
    words: 12500
    prompts: ['आगे लिखते जाएँ। अभी कुछ भी ठीक न करें।']
  - id: half
    name: 25,000 शब्द
    into: manuscript
    words: 25000
    prompts: ['बीच का हिस्सा: दाँव बढ़ाएँ।']
  - id: three-quarters
    name: 37,500 शब्द
    into: manuscript
    words: 37500
    prompts: ['उस अंत की ओर बढ़ें जो आप जानते हैं, या उसे खोज लें।']
  - id: done
    name: 50,000 शब्द
    into: manuscript
    words: 50000
    prompts: ['ड्राफ़्ट पूरा करें। संशोधन बाद में आता है, दौरों के साथ।']
---
