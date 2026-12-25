---
trope: forced-proximity
name: 'मजबूरी की नज़दीकी'
for: [romance, romantasy]
description: 'बर्फ़ में फँसे, एक साथ अटके, ऐसी जगह साझा करते हुए जिसे कोई भी छोड़ नहीं सकता।'
expect: 'एक जगह जहाँ से वे भाग नहीं सकते, भावनाएँ छिपाने का कोई ठिकाना नहीं, और घर-गृहस्थी की छोटी-छोटी नज़दीकियाँ।'
fresh: 'साझा जगह को दोनों के बारे में कुछ कहने दें।'
cast:
  - { name: 'साझा जगह', template: place, kind: place, slot: cast.shared-place }
beats:
  - {
      id: stuck-together,
      name: 'एक साथ फँसे',
      at: 20,
      lane: romance,
      text: 'दरवाज़ा बंद हो जाता है, रास्ता कट जाता है, किराये का करार हो जाता है: वे फँस गए हैं।',
      promise: true,
    }
  - {
      id: close-quarters,
      name: 'तंग जगह',
      at: 35,
      lane: romance,
      text: 'एक-दूसरे के इतने पास रहकर उन्हें पता चलता है कि घर पर दूसरा कैसा है।',
    }
group: closeness
pairs: [grumpy-sunshine, enemies-to-lovers, only-one-bed]
---
