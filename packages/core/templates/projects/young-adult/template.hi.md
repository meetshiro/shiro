---
template: book
name: 'यंग एडल्ट'
description: 'किशोर उम्र का एक मुख्य पात्र जो कुछ ऐसा चाहता है जो बड़े उसे नहीं देंगे, वह दुनिया जिससे वह टकराता है, और वह पहला फ़ैसला जो सिर्फ़ उसका अपना है।'
fiction: true
audience: young-adult
structure: save-the-cat
scene_structure: goal-conflict-outcome
target: 70000
start: chapters
# कोई विधा नहीं: यंग एडल्ट किताब रोमांस, फ़ैंटेसी या रहस्य कथा हो सकती है। यह वह लाती है जिसकी
# इन सबको ज़रूरत है: पाठकों की उम्र का एक मुख्य पात्र, उसके आसपास के बड़े, और वह पल जब मुख्य
# पात्र पहली बार अकेले फ़ैसला लेता है (docs/templates/README.md, “Built-ins”)।
subtemplates:
  entries: [young-lead, adult-in-charge, best-friend]
  notes: [premise, adult-world, first-choice]
defaults:
  role:
    lead: young-lead
steps:
  - id: story
    title: 'कहानी'
    description: 'एक पंक्ति में किताब।'
    tip: 'युवा पाठक फ़ौरन भाँप लेते हैं जब कोई किताब उनसे ऊपर से बात करती है। यह पंक्ति वैसे लिखें जैसे मुख्य पात्र इसे कहेगा।'
  - id: lead
    title: 'मुख्य पात्र'
    description: 'उसकी उम्र कितनी है, और वह क्या चाहता है।'
    tip: 'मुख्य पात्र पाठकों की उम्र का होता है या उनसे थोड़ा बड़ा। उसकी चाहत अभी की है और बेहद ज़रूरी: अगला महीना तो जैसे पूरी उम्र दूर है।'
  - id: adults
    title: 'बड़ों की दुनिया'
    description: 'किसके हाथ में उस पर अधिकार है, और वह कौन-सा नियम तोड़ेगा।'
    tip: 'इन किताबों के सबसे अच्छे बड़े किसी न किसी बात पर सही होते हैं। मुख्य पात्र को ऐसी ग़लतियाँ करने दें जिन्हें पाठक माफ़ कर दे।'
  - id: choice
    title: 'पहला फ़ैसला'
    description: 'वह पल जब वह किसी से पूछे बिना ख़ुद अपने लिए चुनता है।'
    tip: 'बड़े मदद कर सकते हैं, पर किताब को ख़त्म करने वाला फ़ैसला मुख्य पात्र को ही लेना होगा। क्लाइमेक्स पर उसे कोई नहीं बचाता।'
  - id: shape
    title: 'दृष्टिकोण और लंबाई'
    tip: 'प्रथम पुरुष (“मैं”) और पात्र के बेहद क़रीब रहने वाला अन्य पुरुष, यही वे आवाज़ें हैं जिनकी ये पाठक उम्मीद करते हैं। कथावाचक को उसी पल के भीतर रखें, बड़ा होकर पीछे मुड़कर देखते हुए नहीं।'
ask:
  - id: premise
    step: story
    type: text
    question: 'एक पंक्ति में कहानी'
    why: 'यह किताब के मूल विचार वाले नोट में जाती है: वह पंक्ति जिस पर तब लौटें जब कोई अध्याय भटक जाए।'
    placeholder: 'सोलह साल की एक लड़की को वे चिट्ठियाँ मिलती हैं जिन्हें भुलाने के लिए उसके शहर को पैसे दिए गए थे, और उसके पास किसी से उन्हें पढ़वाने के लिए बस एक गर्मी है।'
    into: note.premise
  - id: lead
    step: lead
    type: name
    question: 'मुख्य पात्र'
    called: 'मुख्य पात्र'
    into: cast.lead
  - id: age
    step: lead
    question: 'मुख्य पात्र की उम्र कितनी है?'
    why: 'पाठक अपने से बड़ी उम्र के पात्रों के बारे में पढ़ते हैं: पंद्रह साल का मुख्य पात्र बारह साल की उम्र से पढ़ा जाता है। इसी से तय होता है कि किताब कितनी लंबी हो।'
    default: middle
    choices:
      - id: younger
        label: 'तेरह या चौदह'
        description: 'कम उम्र का YA: पहली आज़ादियाँ, परिवार अब भी पास।'
        target: 55000
      - id: middle
        label: 'पंद्रह या सोलह'
        description: 'YA का दिल: दोस्त, पहली बार के अनुभव, और ऐसे नियम जो अब फ़िट नहीं बैठते।'
        target: 70000
      - id: older
        label: 'सत्रह या अठारह'
        description: 'बड़ी उम्र का YA: घर छोड़ना नज़र आने लगा है, और बड़ों की दुनिया भी।'
        target: 80000
  - id: wants
    step: lead
    type: text
    question: 'वह क्या चाहता है'
    placeholder: 'शहर के स्कूल में जाना, दस्तख़त मिलें या न मिलें।'
    into: cast.lead.wants
  - id: power
    step: adults
    question: 'किसके हाथ में उस पर अधिकार है?'
    why: 'यह ज़िम्मेदार बड़े को पात्र-सूची में जोड़ता है, इन सवालों के साथ कि वह मुख्य पात्र के लिए क्या चाहता है।'
    default: family
    choices:
      - id: family
        label: 'परिवार'
        description: 'माता या पिता, कोई अभिभावक, अपने नियमों वाला एक घर।'
        cast:
          - { name: 'माता या पिता', template: adult-in-charge, slot: cast.adult }
      - id: school
        label: 'स्कूल'
        description: 'शिक्षक, कोई कोच, एक ऐसी जगह जो उन्हें नंबर देती है।'
        cast:
          - { name: 'एक शिक्षक', template: adult-in-charge, slot: cast.adult }
      - id: community
        label: 'एक समुदाय'
        description: 'एक क़स्बा, एक धर्म, एक टीम: सब उसे जानते हैं।'
        cast:
          - { name: 'एक बुज़ुर्ग', template: adult-in-charge, slot: cast.adult }
      - id: society
        label: 'पूरा समाज'
        description: 'एक राज्य, एक व्यवस्था, एक दुनिया जो उन्हें क़ाबू में रखने के लिए बनी है।'
        cast:
          - { name: 'सत्ता में बैठे लोग', template: adult-in-charge, slot: cast.adult }
  - id: rule
    step: adults
    type: text
    question: 'वह नियम जो वह सबसे पहले तोड़ता है'
    placeholder: 'अँधेरा होने के बाद कभी पुरानी खदान के पार मत जाना।'
    into: note.adult-world
  - id: choice
    step: choice
    type: text
    question: 'वह पहला फ़ैसला जो सिर्फ़ उसका अपना है'
    why: 'यह पहले फ़ैसले वाले नोट में जाता है, ताकि रूपरेखा बन जाने पर इसे किताब में सही जगह रखा जा सके।'
    placeholder: 'चिट्ठियाँ परिवार को नहीं, अख़बार को सौंपना।'
    into: note.first-choice
  - id: pov
    step: shape
    question: 'दृष्टिकोण'
    default: one
    choices:
      - id: one
        label: 'एक कथावाचक'
      - id: two
        label: 'दो कथावाचक, बारी-बारी से'
        cast:
          - { name: 'दूसरा कथावाचक', template: young-lead, role: lead, slot: cast.lead-2 }
        pov: [cast.lead, cast.lead-2]
      - id: several
        label: 'कई'
---
