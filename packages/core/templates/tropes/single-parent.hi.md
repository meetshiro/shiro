---
trope: single-parent
name: 'सिंगल पैरेंट'
for: [romance]
description: 'प्यार में पड़ना, जब किसी और की जगह सबसे पहले है।'
expect: 'अपनी आवाज़ वाला एक बच्चा, माँ या पिता जो जोखिम नहीं उठा सकते, और आकार लेता एक परिवार।'
fresh: 'बच्चे को भी अपनी एक कहानी दें, जिसमें वह बदले।'
cast:
  - {
      name: 'बच्चा',
      template: the-child,
      slot: cast.child,
      relations: [{ to: cast.lead-1, kind: 'की संतान' }],
    }
beats:
  - {
      id: meeting-the-child,
      name: 'बच्चे से मुलाक़ात',
      at: 28,
      lane: romance,
      text: 'दूसरा मुख्य पात्र बच्चे से मिलता है, और सब कुछ वैसा नहीं होता जैसा किसी ने सोचा था।',
      promise: true,
    }
group: past
pairs: [second-chance, grumpy-sunshine, slow-burn]
---
