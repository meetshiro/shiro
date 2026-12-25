---
trope: fake-dating
name: 'दिखावे का रिश्ता'
for: [romance, romantasy]
description: 'वे जोड़ा होने का दिखावा करते हैं, जब तक कि दिखावे की ज़रूरत ही न रहे।'
expect: 'खुलकर कही गई शर्तें, एक नियम जो टूटेगा, और ऐसे दर्शक जिन्हें बेवकूफ़ बनाना है।'
fresh: 'दोनों को झूठ की एक असली ज़रूरत दें, और दर्शकों को बाहरी कहानी के लिए अहम बनाएँ।'
cast:
  - {
      name: 'दर्शक',
      template: the-audience,
      slot: cast.audience,
      relations:
        [{ to: cast.lead-1, kind: 'के झाँसे में' }, { to: cast.lead-2, kind: 'के झाँसे में' }],
    }
notes:
  - { title: 'नियम', template: the-rules, slot: note.the-rules }
beats:
  - {
      id: the-deal,
      name: 'सौदा',
      at: 14,
      lane: romance,
      text: 'वे दिखावा करने पर राज़ी होते हैं, हर एक किसी ऐसी वजह से जो वह पूरी तरह नहीं बताता।',
      expect: 'खुलकर कही गई शर्तें, और एक नियम जो टूटेगा।',
      trap: 'ऐसा सौदा जिसे कोई समझदार इंसान न माने।',
      pivot: 'किसी और को उनके लिए यह प्रस्ताव रखने दें।',
      promise: true,
    }
  - {
      id: forgetting-its-fake,
      name: 'भूल जाना कि यह दिखावा है',
      at: 45,
      lane: romance,
      text: 'एक कोमल पल, जब कोई दर्शक नहीं देख रहा।',
      promise: true,
    }
  - {
      id: deal-revealed,
      name: 'सौदे का भंडा फूटता है',
      at: 76,
      lane: romance,
      text: 'दर्शकों को सच पता चल जाता है, सबसे बुरे वक़्त पर।',
    }
group: secret
pairs: [grumpy-sunshine, workplace, forced-proximity]
clashes:
  - {
      with: marriage-of-convenience,
      why: 'एक साथ दो इंतज़ाम: दूसरा, पहले के नियमों को धुंधला कर देता है।',
    }
  - {
      with: secret-identity,
      why: 'एक साथ दो झूठ: पाठक दोनों में से किसी भी मुख्य पात्र पर भरोसा करना छोड़ सकते हैं।',
    }
---
