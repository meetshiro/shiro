---
trope: second-chance
name: 'दूसरा मौक़ा'
for: [romance, romantasy]
description: 'कभी वे एक-दूसरे से प्यार करते थे, और वह ख़त्म हो गया। अब वे फिर मिलते हैं।'
expect: 'एक अतीत जो अब भी चुभता है, दोबारा मुलाक़ात, और यह सच कि वह क्यों ख़त्म हुआ।'
fresh: 'दोनों को ब्रेकअप के बारे में ग़लत होने दें, अपने-अपने तरीक़े से।'
notes:
  - { title: 'अतीत', template: the-past, slot: note.the-past }
beats:
  - {
      id: meeting-again,
      beat: 'मीट क्यूट',
      name: 'फिर से मुलाक़ात',
      at: 10,
      lane: romance,
      text: 'वे फिर मिलते हैं, और अतीत भी उनके साथ चला आता है।',
      expect: 'पुरानी चिंगारी और पुराना दर्द, एक साथ।',
      trap: 'पहले ही दृश्य में अतीत समझा देना।',
      pivot: 'उन्हें ऐसा दिखाने दें मानो वे एक-दूसरे को जानते ही नहीं।',
      template: the-reunion,
      promise: true,
    }
  - {
      id: what-went-wrong,
      name: 'क्या ग़लत हुआ',
      at: 55,
      lane: romance,
      text: 'पहले ब्रेकअप की असली कहानी, आख़िरकार खुलकर कही गई।',
      promise: true,
    }
group: past
pairs: [single-parent, slow-burn, forced-proximity]
subtemplates: { scenes: [the-reunion] }
---
