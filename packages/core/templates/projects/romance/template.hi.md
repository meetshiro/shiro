---
template: book
name: 'रोमांस'
description: 'अपने-अपने ज़ख़्मों वाले दो मुख्य पात्र, चार लेन में बँटी प्रेम कहानी की बीट, वे ट्रोप जिनसे आप खेलते हैं, और वे दृश्य जिनका पाठक इंतज़ार करते हैं।'
genre: romance
start: beats
# What New chapter, New scene, New entry and New note offer in a romance (docs/templates/README.md,
# “Subtemplates”): the scenes readers wait for, the reaction after them, the romance lead and its
# eight archetypes for every lead the writer adds. A romance chapter is the default only with both
# points of view (the `pov` question).
subtemplates:
  chapters: [romance-chapter]
  scenes:
    [meet-cute, first-kiss, the-fight, confession, grand-gesture, first-night, epilogue, reaction]
  entries:
    [
      romance-lead,
      lead-grumpy,
      lead-sunshine,
      lead-rogue,
      lead-wallflower,
      lead-golden-retriever,
      lead-ice-cold,
      lead-protector,
      lead-overachiever,
      couple,
      best-friend,
      the-ex,
      rival-suitor,
      meddling-family,
      place,
    ]
  notes: [premise, outside-plot, tropes]
defaults:
  scene: null
  entry:
    place: place
  role:
    lead: romance-lead
steps:
  - id: story
    title: 'कहानी'
    description: 'एक पंक्ति में पूरी किताब। आप इसे जितनी बार चाहें बदल सकते हैं।'
    tip: 'इसे पिछले कवर की पंक्ति की तरह लिखें: कौन, वे क्या चाहते हैं, और रास्ते में क्या खड़ा है। आप इसे दस बार दोबारा लिखेंगे, और यही असली बात है।'
  - id: leads
    title: 'मुख्य पात्र'
    description: 'कौन प्यार में पड़ता है, और दोनों में से हर एक को क्या उससे रोकता है।'
    tip: 'ज़ख़्म अतीत है; झूठ वह नियम है जिसके सहारे वे उसकी वजह से जीते हैं। प्रेमी पात्र को वह इकलौता इंसान बनाएँ, जिसके रहते यह नियम निभाना नामुमकिन हो जाए।'
  - id: together
    title: 'उन्हें क्या साथ बाँधे रखता है'
    description: 'बाहरी प्लॉट, जो उन्हें बार-बार एक ही कमरे में ले आता है।'
    tip: 'सबसे अच्छे बाहरी प्लॉट उन्हें जीत और प्यार में से एक चुनने पर मजबूर करते हैं। अगर दोनों को जो चाहिए वह मिल सकता, तो कोई कहानी ही नहीं होती।'
  - id: tropes
    title: 'ट्रोप'
    description: 'हर ट्रोप वे दृश्य जोड़ता है जिनका उसके पाठक इंतज़ार करते हैं, ठीक वहाँ जहाँ वे आते हैं।'
    tip: 'पाठक ट्रोप के लिए आते हैं और इस बात के लिए रुकते हैं कि आप उसके साथ क्या करते हैं। जो वे उम्मीद करते हैं उसे रखें, फिर “अपना बनाएँ” वाली पंक्ति से उन्हें फिर भी चौंकाएँ।'
  - id: heat
    title: 'गरमाहट और अंत'
    description: 'पृष्ठ पर कितना कुछ है, और इसका अंत कैसे होता है।'
    tip: 'गरमाहट भरोसे के पीछे चलती है। पहले चुंबन की कुछ क़ीमत हो, और पहली रात कुछ बदल दे।'
  - id: shape
    title: 'दृष्टिकोण और लंबाई'
    tip: 'अध्याय-दर-अध्याय दृष्टिकोण बदलना इस विधा की लय है। हर अध्याय ऐसी वजह पर ख़त्म करें कि पाठक दूसरे पक्ष को पढ़ना चाहे।'
ask:
  - id: premise
    step: story
    type: text
    question: 'एक पंक्ति में कहानी'
    why: 'यह किताब के “मूल विचार” नोट में जाती है: वह पंक्ति जिस पर आप तब लौटते हैं, जब कोई दृश्य भटक जाए।'
    placeholder: 'शादी के केक बनाने वाली एक बेकर अपनी दुकान बचाने के लिए बगल वाले खड़ूस प्रतिद्वंद्वी के साथ झूठा रोमांस रचती है।'
    into: note.premise
  - id: lead-1
    step: leads
    type: name
    question: 'पहला मुख्य पात्र'
    called: 'पहला मुख्य पात्र'
    placeholder: 'नेहा'
    into: cast.lead-1
  - id: lead-1-type
    step: leads
    question: 'पहला मुख्य पात्र है'
    choices:
      - { id: open, label: 'मुझे चौंकाने दें' }
      - {
          id: grumpy,
          label: 'खड़ूस',
          description: 'बंद-बंद, मुँहफट, बस एक इंसान के लिए नरम।',
          variant: { cast.lead-1: lead-grumpy },
        }
      - {
          id: sunshine,
          label: 'ज़िंदादिल',
          description: 'गर्मजोश, खुले दिल का, रोशनी के पीछे एक दर्द छिपाए।',
          variant: { cast.lead-1: lead-sunshine },
        }
      - {
          id: rogue,
          label: 'दिलफेंक',
          description: 'आकर्षक, बेपरवाह, कभी कहीं टिकता नहीं।',
          variant: { cast.lead-1: lead-rogue },
        }
      - {
          id: wallflower,
          label: 'शर्मीला',
          description: 'नज़रअंदाज़, चुपचाप तेज़, शायद ही कभी चुना गया।',
          variant: { cast.lead-1: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'गोल्डन रिट्रीवर',
          description: 'वफ़ादार, उत्साही, दिल की हर बात चेहरे पर।',
          variant: { cast.lead-1: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: 'बर्फ़ीला',
          description: 'संयमी, दूर-दूर, पहले भी जल चुका।',
          variant: { cast.lead-1: lead-ice-cold },
        }
      - {
          id: protector,
          label: 'रक्षक',
          description: 'सबका ख़याल रखता है, बस अपना नहीं।',
          variant: { cast.lead-1: lead-protector },
        }
      - {
          id: overachiever,
          label: 'हर काम में अव्वल',
          description: 'महत्वाकांक्षी, व्यवस्थित, प्यार योजना में शामिल नहीं।',
          variant: { cast.lead-1: lead-overachiever },
        }
  - id: lead-1-wound
    step: leads
    type: text
    question: 'इसे प्यार से क्या रोकता है?'
    placeholder: 'शादी के मंडप में छोड़ दिए जाने के बाद उसने बड़े-बड़े इज़हारों पर यक़ीन करना छोड़ दिया।'
    into: cast.lead-1.wound
  - id: lead-1-lie
    step: leads
    type: text
    question: 'इससे सीखा गया झूठ'
    placeholder: 'बड़े इज़हार झूठ होते हैं। कुछ उम्मीद न रखना ही बेहतर है।'
    into: cast.lead-1.lie
  - id: lead-2
    step: leads
    type: name
    question: 'दूसरा मुख्य पात्र'
    called: 'दूसरा मुख्य पात्र'
    placeholder: 'आदित्य'
    into: cast.lead-2
  - id: lead-2-type
    step: leads
    question: 'दूसरा मुख्य पात्र है'
    choices:
      - { id: open, label: 'मुझे चौंकाने दें' }
      - {
          id: grumpy,
          label: 'खड़ूस',
          description: 'बंद-बंद, मुँहफट, बस एक इंसान के लिए नरम।',
          variant: { cast.lead-2: lead-grumpy },
        }
      - {
          id: sunshine,
          label: 'ज़िंदादिल',
          description: 'गर्मजोश, खुले दिल का, रोशनी के पीछे एक दर्द छिपाए।',
          variant: { cast.lead-2: lead-sunshine },
        }
      - {
          id: rogue,
          label: 'दिलफेंक',
          description: 'आकर्षक, बेपरवाह, कभी कहीं टिकता नहीं।',
          variant: { cast.lead-2: lead-rogue },
        }
      - {
          id: wallflower,
          label: 'शर्मीला',
          description: 'नज़रअंदाज़, चुपचाप तेज़, शायद ही कभी चुना गया।',
          variant: { cast.lead-2: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'गोल्डन रिट्रीवर',
          description: 'वफ़ादार, उत्साही, दिल की हर बात चेहरे पर।',
          variant: { cast.lead-2: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: 'बर्फ़ीला',
          description: 'संयमी, दूर-दूर, पहले भी जल चुका।',
          variant: { cast.lead-2: lead-ice-cold },
        }
      - {
          id: protector,
          label: 'रक्षक',
          description: 'सबका ख़याल रखता है, बस अपना नहीं।',
          variant: { cast.lead-2: lead-protector },
        }
      - {
          id: overachiever,
          label: 'हर काम में अव्वल',
          description: 'महत्वाकांक्षी, व्यवस्थित, प्यार योजना में शामिल नहीं।',
          variant: { cast.lead-2: lead-overachiever },
        }
  - id: lead-2-wound
    step: leads
    type: text
    question: 'इसे प्यार से क्या रोकता है?'
    placeholder: 'वह, जो घर पर रह गया जब बाक़ी सब चले गए।'
    into: cast.lead-2.wound
  - id: lead-2-lie
    step: leads
    type: text
    question: 'इससे सीखा गया झूठ'
    placeholder: 'लोग चले जाते हैं। सिर्फ़ ख़ुद पर भरोसा करो।'
    into: cast.lead-2.lie
  - id: together
    step: together
    question: 'उन्हें एक ही कमरे में क्या रोके रखता है?'
    why: 'पाठक बहुत कुछ माफ़ कर देते हैं, पर ऐसे दो लोगों को नहीं जो बस उठकर जा सकते हों। यह बाहरी प्लॉट की लेन में चार कार्ड जोड़ता है, ताकि रोमांस टूटे तो वह भी टूटे।'
    choices:
      - id: competition
        label: 'एक प्रतियोगिता'
        description: 'एक मुक़ाबला, एक दौड़, एक इनाम जिसे सिर्फ़ एक ही जीत सकता है।'
        example: 'बेकिंग की एक प्रतियोगिता, जिसे हारना दोनों में से कोई भी गवारा नहीं कर सकता।'
        beats:
          - {
              id: outside-start,
              name: 'प्रतियोगिता का एलान',
              at: 8,
              lane: outside,
              text: 'इनाम, नियम, और दोनों में से हर एक के लिए जीतना क्यों ज़रूरी है।',
            }
          - {
              id: outside-rise,
              name: 'काँटे की टक्कर',
              at: 45,
              lane: outside,
              text: 'वे जीत रहे हैं, साथ मिलकर या एक-दूसरे के ख़िलाफ़, और दाँव बढ़ते जाते हैं।',
            }
          - {
              id: outside-fall,
              name: 'तोड़फोड़',
              at: 72,
              lane: outside,
              text: 'प्रतियोगिता उनके ख़िलाफ़ पलट जाती है, और लगता है कि एक ने दूसरे को धोखा दिया।',
            }
          - {
              id: outside-end,
              name: 'फ़ाइनल',
              at: 93,
              lane: outside,
              text: 'प्रतियोगिता ख़त्म होती है, और कौन जीतता है इससे ज़्यादा मायने रखता है कि वे क्या चुनते हैं।',
            }
      - id: project
        label: 'एक प्रोजेक्ट'
        description: 'एक काम जो उन्हें साथ मिलकर पूरा करना है: एक मरम्मत, एक केस, एक शादी।'
        example: 'पुराने लाइटहाउस की मरम्मत, इससे पहले कि शहर उसे बेच दे।'
        beats:
          - {
              id: outside-start,
              name: 'काम हाथ आता है',
              at: 8,
              lane: outside,
              text: 'प्रोजेक्ट, उसकी समय-सीमा, और क्यों दोनों में से कोई पीछे नहीं हट सकता।',
            }
          - {
              id: outside-rise,
              name: 'बात बनने लगती है',
              at: 45,
              lane: outside,
              text: 'प्रोजेक्ट इसलिए चल पड़ता है क्योंकि उनकी जोड़ी जम जाती है, और यही बात उन्हें डराती है।',
            }
          - {
              id: outside-fall,
              name: 'सब बिखर जाता है',
              at: 72,
              lane: outside,
              text: 'प्रोजेक्ट टूट जाता है, और दोनों एक-दूसरे को दोष देते हैं।',
            }
          - {
              id: outside-end,
              name: 'काम पूरा',
              at: 93,
              lane: outside,
              text: 'प्रोजेक्ट पूरा होता है, और दिखाता है कि उन्होंने साथ मिलकर क्या बनाया।',
            }
      - id: journey
        label: 'एक सफ़र'
        description: 'एक रोड ट्रिप, एक ट्रेक, एक यात्रा जहाँ छिपने की कोई जगह नहीं।'
        example: 'उधार की एक वैन में अपनी दिवंगत मौसी की अस्थियाँ लेकर पूरे देश का सफ़र।'
        beats:
          - {
              id: outside-start,
              name: 'आगे का रास्ता',
              at: 8,
              lane: outside,
              text: 'उन्हें कहाँ जाना है, और क्यों साथ ही जाना है।',
            }
          - {
              id: outside-rise,
              name: 'आधा रास्ता',
              at: 45,
              lane: outside,
              text: 'अपनी ज़िंदगियों से दूर, सफ़र उन्हें खोल देता है।',
            }
          - {
              id: outside-fall,
              name: 'बीच राह फँसे',
              at: 72,
              lane: outside,
              text: 'सफ़र रुक जाता है, और उसके साथ उनके बीच का सब कुछ भी।',
            }
          - {
              id: outside-end,
              name: 'मंज़िल',
              at: 93,
              lane: outside,
              text: 'वे पहुँचते हैं, बदले हुए, और रास्ते का अंत एक सवाल पूछता है।',
            }
      - id: secret
        label: 'एक राज़'
        description: 'कुछ छिपा हुआ, जिसे दोनों में से एक को, या दोनों को, छिपाए रखना या ढूँढना है।'
        example: 'वह जानता है कि वे चिट्ठियाँ किसने लिखी थीं, जिन्होंने उसके परिवार को बर्बाद कर दिया।'
        beats:
          - {
              id: outside-start,
              name: 'राज़',
              at: 8,
              lane: outside,
              text: 'क्या छिपा है, और बात खुल जाए तो किसका नुक़सान होगा।',
            }
          - {
              id: outside-rise,
              name: 'सच के क़रीब',
              at: 45,
              lane: outside,
              text: 'वे राज़ के क़रीब पहुँचते हैं, और एक-दूसरे के भी।',
            }
          - {
              id: outside-fall,
              name: 'पर्दाफ़ाश',
              at: 72,
              lane: outside,
              text: 'राज़ सबसे बुरे पल में खुल जाता है।',
            }
          - {
              id: outside-end,
              name: 'सच की क़ीमत',
              at: 93,
              lane: outside,
              text: 'सच की क़ीमत चुकाई जाती है, और प्यार उस क़ीमत का या इनाम का हिस्सा है।',
            }
      - id: own
        label: 'कुछ और'
        example: 'पूरे दिसंबर एक ही सराय में बर्फ़ में फँसे हुए।'
        beats:
          - {
              id: outside-start,
              name: 'बाहरी प्लॉट शुरू होता है',
              at: 8,
              lane: outside,
              text: 'उन्हें क्या एक साथ ला पटकता है, और क्यों कोई भी जा नहीं सकता।',
            }
          - {
              id: outside-rise,
              name: 'दाँव बढ़ते हैं',
              at: 45,
              lane: outside,
              text: 'बाहरी प्लॉट मुश्किल होता जाता है, और उन्हें एक-दूसरे की और ज़रूरत पड़ती है।',
            }
          - {
              id: outside-fall,
              name: 'सब गड़बड़ हो जाता है',
              at: 72,
              lane: outside,
              text: 'रोमांस के साथ-साथ बाहरी प्लॉट भी ढह जाता है।',
            }
          - {
              id: outside-end,
              name: 'सुलझाव',
              at: 93,
              lane: outside,
              text: 'बाहरी प्लॉट ख़त्म होता है, और कैसे, यह प्रेम कहानी तय करती है।',
            }
  - id: outside
    step: together
    type: text
    after: together
    question: 'एक पंक्ति में'
    placeholder: 'बेकिंग की एक प्रतियोगिता, जिसे हारना दोनों में से कोई भी गवारा नहीं कर सकता।'
    into: note.outside-plot
  - id: tropes
    step: tropes
    into: note.tropes
    type: tropes
    question: 'ट्रोप'
    why: 'दो या तीन काफ़ी हैं। हर ट्रोप पाठक से किया गया एक वादा है, और बहुत सारे ट्रोप किताब को धुंधला कर देते हैं।'
  - id: heat
    step: heat
    into: note.tropes
    question: 'गरमाहट'
    why: 'इससे तय होता है कि नीचे के ग्राफ़ पर गरमाहट की रेखा कितनी ऊपर जाती है, और पाठकों को पहले पृष्ठ से पता चल जाता है कि क्या उम्मीद करें।'
    default: closed
    choices:
      - {
          id: sweet,
          label: 'मीठा',
          description: 'ज़्यादा से ज़्यादा चुंबन; सारा तनाव नज़रों और बातों में है।',
        }
      - { id: closed, label: 'बंद दरवाज़ा', description: 'चाहत पृष्ठ पर, बाक़ी सब पर दरवाज़ा बंद।' }
      - id: open
        label: 'खुला दरवाज़ा'
        description: 'प्रेम-दृश्य पृष्ठ पर, एहसास के लिए लिखे हुए।'
        beats:
          - {
              id: first-night,
              name: 'पहली रात',
              at: 55,
              lane: romance,
              text: 'वे एक-दूसरे को चुनते हैं, और दृश्य इस बारे में है कि इससे क्या बदलता है।',
              expect: 'सहमति, चाहत, और शारीरिक मोड़ के भीतर का भावनात्मक मोड़।',
              trap: 'ऐसा दृश्य जिसे कहानी बदले बिना काटा जा सके।',
              template: first-night,
            }
      - id: explicit
        label: 'खुलकर'
        description: 'दरवाज़े के पीछे कुछ नहीं; फिर भी हर दृश्य कहानी को आगे बढ़ाता है।'
        beats:
          - {
              id: first-night,
              name: 'पहली रात',
              at: 55,
              lane: romance,
              text: 'वे एक-दूसरे को चुनते हैं, और दृश्य इस बारे में है कि इससे क्या बदलता है।',
              expect: 'सहमति, चाहत, और शारीरिक मोड़ के भीतर का भावनात्मक मोड़।',
              trap: 'ऐसा दृश्य जिसे कहानी बदले बिना काटा जा सके।',
              template: first-night,
            }
  - id: ending
    step: heat
    into: note.tropes
    question: 'अंत'
    why: 'रोमांस के पाठक इस बात पर भरोसा करते हैं कि अंत में दोनों साथ होंगे। “फ़िलहाल ख़ुश” वाला अंत सीरीज़ के लिए जगह छोड़ता है।'
    choices:
      - id: hea
        label: 'हमेशा के लिए ख़ुशी-ख़ुशी'
        beats:
          - {
              id: epilogue,
              name: 'उपसंहार',
              at: 100,
              lane: romance,
              text: 'बाद की उनकी ज़िंदगी की एक झलक, इस बात का सबूत कि यह टिकता है।',
              expect: 'निभाया गया वादा: साथ, और फिर भी अपने जैसे।',
              template: epilogue,
              promise: true,
            }
      - { id: hfn, label: 'फ़िलहाल ख़ुश', description: 'अंत में साथ, भविष्य अभी खुला।' }
  - id: pov
    step: shape
    question: 'दृष्टिकोण'
    why: 'दो दृष्टिकोणों से पाठक दोनों को प्यार में पड़ते देखते हैं। एक दृष्टिकोण दूसरे को रहस्य बनाए रखता है।'
    default: two
    choices:
      - id: one
        label: 'एक'
      - id: two
        label: 'दोनों मुख्य पात्र, बारी-बारी से'
        pov: [cast.lead-1, cast.lead-2]
        subtemplates: { chapters: [romance-chapter] }
        defaults: { chapter: romance-chapter }
      - id: several
        label: 'कई'
---
