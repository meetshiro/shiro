---
trope: bodyguard
name: 'बॉडीगार्ड'
for: [romance, romantasy]
description: 'एक को दूसरे की हिफ़ाज़त के लिए पैसे मिलते हैं।'
expect: 'एक असली ख़तरा, एक रक्षक जिसे लगाव नहीं होना चाहिए, और एक पल जब फ़र्ज़ और प्यार टकराते हैं।'
fresh: 'एक बार, जिसकी हिफ़ाज़त हो रही है, उसे ही रक्षक को बचाने दें।'
beats:
  - {
      id: the-assignment,
      name: 'ज़िम्मेदारी',
      at: 8,
      lane: outside,
      text: 'ख़तरा, काम, और नियम: कभी क़रीब मत आना।',
    }
  - {
      id: threat-closes-in,
      name: 'ख़तरा क़रीब आता है',
      at: 46,
      lane: outside,
      text: 'ख़तरा पास आ जाता है, और हिफ़ाज़त निजी मामला बन जाती है।',
    }
  - {
      id: duty-or-love,
      name: 'फ़र्ज़ या प्यार',
      at: 85,
      lane: romance,
      text: 'उसकी हिफ़ाज़त का मतलब है उसे छोड़ देना, या इसका उल्टा।',
      promise: true,
    }
group: closeness
pairs: [forced-proximity, forbidden-love, only-one-bed]
---
