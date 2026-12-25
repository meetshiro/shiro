---
template: book
name: 'रोमांटेसी'
description: 'खोज-यात्रा में गुँथी एक प्रेम कहानी: दुनिया के ग़लत छोरों पर खड़े दो मुख्य पात्र, क़ीमत माँगने वाला जादू, वे ट्रोप जिनसे आप खेलते हैं, और रोमांस व खोज-यात्रा की लेन साथ-साथ।'
genre: romantasy
start: beats
# रोमांस के दृश्य, उनके बाद की प्रतिक्रिया, और वह सब जो खोज-यात्रा को चाहिए: एक सौदा, कंधे से
# कंधा मिलाकर एक लड़ाई, जादू की चुकाई गई क़ीमत, एक धोखा। रोमांस का मुख्य पात्र और उसके
# आर्कटाइप हर उस मुख्य पात्र के लिए जिसे आप जोड़ते हैं; जादू और गुट इस टेम्पलेट के अपने
# entries/ और kinds/ से आते हैं।
subtemplates:
  chapters: [romance-chapter]
  scenes:
    [
      meet-cute,
      first-kiss,
      the-fight,
      confession,
      grand-gesture,
      first-night,
      epilogue,
      reaction,
      the-bargain,
      side-by-side,
      the-price-paid,
      the-betrayal,
    ]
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
      place,
    ]
  notes: [tropes, quest]
defaults:
  scene: null
  entry:
    faction: faction
    magic: magic
    place: place
  role:
    lead: romance-lead
steps:
  - id: leads
    title: 'मुख्य पात्र'
    description: 'प्यार में कौन पड़ता है, और दोनों में से हर एक को क्या उससे रोकता है।'
    tip: 'रोमांटेसी में ज़ख़्म अक्सर दुनिया का दिया होता है: कोई युद्ध, कोई खोना, कोई ऐसी ताक़त जो किसी ने माँगी नहीं थी। दुनिया को झूठ को विश्वसनीय बनाने दें, और दूसरे मुख्य पात्र को उसे थामे रखना नामुमकिन बनाने दें।'
  - id: apart
    title: 'उनके बीच क्या खड़ा है'
    description: 'दुनिया उन दोनों के साथ होने के बारे में क्या कहती है।'
    tip: 'रुकावट को दुनिया की बनाएँ, किसी ग़लतफ़हमी की नहीं: पक्ष, कोई बंधन, कोई हुक्म, कोई स्वभाव। जब रोमांस जीते, तो दुनिया भी थोड़ी बदलनी चाहिए।'
  - id: world
    title: 'दुनिया और उसका जादू'
    description: 'जादू किस नियम पर चलता है, और कौन-सी क़ीमत लेता है।'
    tip: 'पाठक हर वह नियम माफ़ कर देते हैं जिसे किताब निभाती है। क़ीमत जल्दी दिखाएँ, किसी ऐसे पर जो अभी मायने नहीं रखता, ताकि बाद में वह किसी ऐसे पर चोट करे जो मायने रखता है।'
  - id: quest
    title: 'खोज-यात्रा'
    description: 'उन्हें बाहर दुनिया में क्या करना है, और उसके लिए दोनों क्यों ज़रूरी हैं।'
    tip: 'दोनों धागों को गूँथें: खोज-यात्रा का हर मोड़ रोमांस को भी मोड़े। जब इनमें से कोई एक तीन अध्यायों तक चुप रहता है, तो पाठक ग़ौर करते हैं।'
  - id: tropes
    title: 'ट्रोप'
    description: 'हर ट्रोप वे दृश्य जोड़ता है जिनका उसके पाठक इंतज़ार करते हैं, ठीक वहीं जहाँ वे आते हैं।'
    tip: 'रोमांटेसी के पाठक किताबें उनके ट्रोप देखकर चुनते हैं। वादा निभाएँ, फिर दुनिया को उसे मोड़ने दें: खोज-यात्रा पर मजबूरी की नज़दीकी, किसी फ़्लैट में मजबूरी की नज़दीकी जैसी नहीं होती।'
  - id: heat
    title: 'गरमाहट और अंत'
    description: 'पृष्ठ पर कितना कुछ है, और किताब उन्हें कहाँ छोड़ती है।'
    tip: 'पाठक ख़रीदने से पहले गरमाहट देखते हैं। सीरीज़ किसी किताब के अंत में युद्ध को खुला छोड़ सकती है; प्रेम कहानी को अधर में छोड़कर वह शायद ही कभी बच पाती है।'
  - id: shape
    title: 'दृष्टिकोण और लंबाई'
    tip: 'दो दृष्टिकोणों से पाठक दोनों की दुनिया में जीते हैं। हर अध्याय ऐसे मोड़ पर ख़त्म करें कि दूसरी तरफ़ की कहानी पढ़ने का मन करे।'
ask:
  - id: lead-1
    step: leads
    type: name
    question: 'मुख्य पात्र 1'
    called: 'मुख्य पात्र 1'
    placeholder: 'Isolde'
    into: cast.lead-1
  - id: lead-1-type
    step: leads
    question: 'मुख्य पात्र 1 है'
    choices:
      - { id: open, label: 'मुझे हैरान होने दें' }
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
          description: 'महत्वाकांक्षी, धुन का पक्का, प्यार योजना में शामिल नहीं।',
          variant: { cast.lead-1: lead-overachiever },
        }
  - id: lead-1-wound
    step: leads
    type: text
    question: 'उसे प्यार से क्या रोकता है?'
    placeholder: 'अपने गाँव की अकेली, जो युद्ध से लौटकर आई।'
    into: cast.lead-1.wound
  - id: lead-1-lie
    step: leads
    type: text
    question: 'इससे उसने कौन-सा झूठ सीखा'
    placeholder: 'मुझे उन लोगों के लायक़ बनना है जो मर गए।'
    into: cast.lead-1.lie
  - id: lead-2
    step: leads
    type: name
    question: 'मुख्य पात्र 2'
    called: 'मुख्य पात्र 2'
    placeholder: 'Cael'
    into: cast.lead-2
  - id: lead-2-type
    step: leads
    question: 'मुख्य पात्र 2 है'
    choices:
      - { id: open, label: 'मुझे हैरान होने दें' }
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
          description: 'महत्वाकांक्षी, धुन का पक्का, प्यार योजना में शामिल नहीं।',
          variant: { cast.lead-2: lead-overachiever },
        }
  - id: lead-2-wound
    step: leads
    type: text
    question: 'उसे प्यार से क्या रोकता है?'
    placeholder: 'एक बार अपनी शक्ति पर उसका क़ाबू छूट गया, और कोई मारा गया।'
    into: cast.lead-2.wound
  - id: lead-2-lie
    step: leads
    type: text
    question: 'इससे उसने कौन-सा झूठ सीखा'
    placeholder: 'अगर मैं ज़्यादा महसूस करूँ, तो लोग जल जाते हैं।'
    into: cast.lead-2.lie
  - id: apart
    step: apart
    question: 'उनके बीच क्या खड़ा है?'
    why: 'रोमांस को ऐसी “ना” चाहिए जो दुनिया से आए, किसी ऐसी बातचीत से नहीं जो वे कर सकते थे। हर जवाब वहाँ कार्ड जोड़ता है जहाँ दुनिया यह कहती है।'
    choices:
      - id: sides
        label: 'विरोधी पक्ष'
        description: 'दो दरबार, दो राज्य, और उनके बीच एक युद्ध।'
        cast:
          - { name: 'दूसरा पक्ष', template: faction, slot: cast.faction-2 }
        beats:
          - {
              id: whose-side,
              name: 'किसका पक्ष',
              at: 20,
              lane: outside,
              text: 'दोनों जान जाते हैं कि दूसरा किस पक्ष की सेवा करता है, और उस पक्ष ने उनके अपने पक्ष के साथ क्या किया है।',
              trap: 'बिना इतिहास वाले पक्ष। हर पक्ष को कोई ऐसी शिकायत दें जिस पर पाठक यक़ीन कर सकें।',
            }
          - {
              id: choosing-a-side,
              name: 'पक्ष चुनना',
              at: 82,
              lane: romance,
              text: 'दोनों में से एक को अपने पक्ष और दूसरे के पक्ष में से चुनना पड़ता है, और इस चुनाव की क़ीमत एक घर है।',
            }
      - id: bond
        label: 'कोई बंधन या सौदा'
        description: 'एक-दूसरे को चुनने से पहले ही जादू या कोई सौदा उन्हें बाँध देता है।'
        beats:
          - {
              id: the-bargain,
              name: 'सौदा',
              at: 24,
              lane: romance,
              text: 'वह सौदा या बंधन जो उन्हें बाँधता है, और वह शर्त जिस पर दोनों में से एक पछताएगा।',
              expect: 'शर्तें, ज़ोर से कही हुई, और एक चोर-रास्ता जिसे पाठक उनसे पहले देख लेते हैं।',
              trap: 'ऐसा बंधन जो सारा काम ख़ुद कर दे। उन्हें फिर भी एक-दूसरे को चुनना होगा।',
              template: the-bargain,
              promise: true,
            }
          - {
              id: the-bond-pulls,
              name: 'बंधन का खिंचाव',
              at: 62,
              lane: romance,
              text: 'बंधन एक को वह महसूस कराता है जो दूसरा छिपाता है, या ऐसा चुनाव थोपता है जो कोई नहीं चाहता।',
            }
      - id: hunt
        label: 'एक, दूसरे का शिकार करता है'
        description: 'एक हत्यारा, एक बंदी बनाने वाला, एक शिकारी, जिसे उसी के पीछे भेजा गया जिससे वह प्यार करेगा।'
        beats:
          - {
              id: the-order,
              name: 'हुक्म',
              at: 6,
              lane: outside,
              text: 'दोनों में से एक को दूसरे के पीछे कौन भेजता है, और नाकाम होने की क्या क़ीमत होगी।',
            }
          - {
              id: the-order-comes-due,
              name: 'हुक्म पूरा करने की घड़ी',
              at: 72,
              lane: outside,
              text: 'हुक्म देने वाले चाहते हैं कि अब वह पूरा हो, और जिसके कंधे पर यह हुक्म है, उसे चुनना पड़ता है।',
              trap: 'ऐसा हुक्म जो उनके प्यार में पड़ते ही भुला दिया जाए। उसे और ज़ोर पकड़ना चाहिए।',
            }
      - id: nature
        label: 'दोनों में से एक क्या है'
        description: 'कोई शक्ति, कोई वंश, कोई ऐसा प्राणी जिसका दुनिया शिकार करती है या जिस पर पाबंदी लगाती है।'
        beats:
          - {
              id: what-they-are,
              name: 'वह क्या है',
              at: 58,
              lane: romance,
              text: 'दूसरा जान जाता है कि उनमें से एक असल में क्या है, और दुनिया उसके जैसों के साथ क्या करती है।',
              expect: 'सच सामने है, और फिर भी साथ रहने का फ़ैसला, या अभी नहीं।',
              promise: true,
            }
      - id: own
        label: 'कुछ और'
  - id: magic-rule
    step: world
    type: text
    question: 'जादू क्या कर सकता है, और कौन उसे इस्तेमाल कर सकता है?'
    why: 'यह “जादू” एंट्री में जाता है। यही नियम पाठकों को मुख्य पात्रों के लिए डराता है, क्योंकि वे जानते हैं कि उन्हें क्या बचा सकता है और क्या नहीं।'
    placeholder: 'सिर्फ़ बंधन में बँधे लोग ही पुरानी आग को छू सकते हैं, और सिर्फ़ एक-दूसरे के ज़रिए।'
    into: cast.magic.rule
  - id: magic-price
    step: world
    type: text
    question: 'इसकी क़ीमत क्या है?'
    why: 'कोई बड़ा क़दम बड़ा उसकी क़ीमत की वजह से होता है। प्यार के लिए कोई यह क़ीमत चुकाए, उससे पहले पाठकों को इसका पता होना चाहिए।'
    placeholder: 'हर मंत्र एक याद छीन लेता है, और कोई नहीं चुनता कि कौन-सी।'
    into: cast.magic.costs
  - id: languages
    step: world
    question: 'गढ़ी हुई भाषाएँ'
    choices:
      - id: none
        label: 'अभी नहीं'
      - id: some
        label: 'कुछ अपनी भाषाएँ'
        extensions: [languages]
  - id: quest
    step: quest
    question: 'खोज-यात्रा क्या है?'
    why: 'यह खोज-यात्रा की लेन में चार कार्ड जोड़ता है, ताकि रोमांस टूटे तो खोज-यात्रा भी टूटे, और वहीं ख़त्म हो जहाँ रोमांस ख़त्म होता है।'
    choices:
      - id: find
        label: 'कुछ ढूँढना है'
        description: 'कोई पवित्र अवशेष, कोई इलाज, कोई खोया हुआ वारिस, इससे पहले कि कोई और उसे ढूँढ ले।'
        example: 'एक मरे हुए जंगल का आख़िरी बीज, इससे पहले कि रानी बाक़ी सब जला दे।'
        beats:
          - {
              id: quest-start,
              name: 'खोज-यात्रा तय होती है',
              at: 8,
              lane: outside,
              text: 'क्या ढूँढना है, उसे और कौन चाहता है, और इन्हीं दोनों को क्यों भेजा जाता है।',
            }
          - {
              id: quest-rise,
              name: 'सुराग के पीछे',
              at: 45,
              lane: outside,
              text: 'वे उसके क़रीब पहुँचते हैं, और रास्ता दोनों को दिखाता है कि दूसरा क्या है।',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'खो गया',
              at: 72,
              lane: outside,
              text: 'वह खो जाता है, छिन जाता है या वैसा निकलता ही नहीं जैसा उन्होंने सोचा था, और लगता है कि दोनों में से किसी एक ने उसे सौंप दिया।',
            }
          - {
              id: quest-end,
              name: 'मिल गया',
              at: 93,
              lane: outside,
              text: 'वे उसे ढूँढ लेते हैं, और वे उसके साथ क्या करते हैं, यही दुनिया का और उन दोनों का फ़ैसला करता है।',
            }
      - id: curse
        label: 'कोई शाप तोड़ना है'
        description: 'किसी देश पर, किसी क़ौम पर, या उन दोनों में से किसी एक पर।'
        example: 'एक शाप जो हर सर्दी में राजकुमार को थोड़ा और पत्थर बना देता है।'
        beats:
          - {
              id: quest-start,
              name: 'शाप',
              at: 8,
              lane: outside,
              text: 'किसे शाप मिला है, वह कैसे काम करता है, और वह इकलौता रास्ता जिससे वह टूट सकता है।',
            }
          - {
              id: quest-rise,
              name: 'शाप तोड़ने के क़रीब',
              at: 45,
              lane: outside,
              text: 'उसे तोड़ने का पहला तरीक़ा थोड़ा-सा काम करता है, और उसकी क़ीमत उम्मीद से ज़्यादा होती है।',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'शाप फैलता है',
              at: 72,
              lane: outside,
              text: 'शाप बढ़ता है, या उसी पर पलट जाता है जो उसे तोड़ने की कोशिश कर रहा है।',
            }
          - {
              id: quest-end,
              name: 'शाप टूटता है',
              at: 93,
              lane: outside,
              text: 'शाप टूटता है या उसकी क़ीमत चुकाई जाती है, और प्यार उसकी कुंजी है या क़ीमत का हिस्सा।',
            }
      - id: war
        label: 'कोई युद्ध जीतना या रोकना है'
        description: 'सेनाएँ, दरबार, एक संधि, और बीच में वे दोनों।'
        example: 'युद्ध से एक महीना दूर दो राज्य, और एक संधि जिस पर सिर्फ़ ये दोनों मुहर लगा सकते हैं।'
        beats:
          - {
              id: quest-start,
              name: 'युद्ध आ रहा है',
              at: 8,
              lane: outside,
              text: 'कौन किससे लड़ता है, अभी क्यों, और दोनों में से हर एक किस पक्ष में है।',
            }
          - {
              id: quest-rise,
              name: 'एक जीती हुई लड़ाई',
              at: 45,
              lane: outside,
              text: 'वे मिलकर कुछ जीतते हैं, और उनके पक्ष ग़ौर करने लगते हैं।',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'हारी हुई लड़ाई',
              at: 72,
              lane: outside,
              text: 'एक लड़ाई हार दी जाती है, और दोष उन दोनों पर आता है।',
            }
          - {
              id: quest-end,
              name: 'आख़िरी लड़ाई',
              at: 93,
              lane: outside,
              text: 'युद्ध जीता जाता है, रोका जाता है या ख़त्म होता है, और कैसे, यह इस पर निर्भर है कि वे एक-दूसरे के लिए क्या हैं।',
            }
      - id: trial
        label: 'कोई परीक्षा पार करनी है'
        description: 'एक स्कूल, एक प्रतियोगिता, एक परीक्षा जिसमें हर कोई ज़िंदा नहीं बचता।'
        example: 'जादूगरों की एक प्रतियोगिता, जिसमें हारने वाला अपना जादू खो देता है।'
        beats:
          - {
              id: quest-start,
              name: 'परीक्षा शुरू होती है',
              at: 8,
              lane: outside,
              text: 'नियम, इनाम, और हारने का मतलब, पहले ही दिन बता दिए जाते हैं।',
            }
          - {
              id: quest-rise,
              name: 'आधा रास्ता',
              at: 45,
              lane: outside,
              text: 'वे एक-दूसरे की वजह से एक दौर पार कर लेते हैं, और बाक़ी सब यह देखते हैं।',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'वह दौर जो उन्हें तोड़ देता है',
              at: 72,
              lane: outside,
              text: 'एक दौर उन्हें एक-दूसरे के ख़िलाफ़ खड़ा कर देता है, या किसी ऐसे को छीन लेता है जिससे वे प्यार करते हैं।',
            }
          - {
              id: quest-end,
              name: 'आख़िरी परीक्षा',
              at: 93,
              lane: outside,
              text: 'आख़िरी दौर, और दूसरे को अपने पास रखने के लिए दोनों में से हर एक क्या खोने को तैयार है।',
            }
      - id: own
        label: 'कुछ और'
        example: 'एक चुराए हुए देवता को जमे हुए समुद्र के पार ले जाना।'
        beats:
          - {
              id: quest-start,
              name: 'खोज-यात्रा शुरू होती है',
              at: 8,
              lane: outside,
              text: 'खोज-यात्रा क्या है, और इन्हीं दोनों को उस पर साथ क्यों निकलना है।',
            }
          - {
              id: quest-rise,
              name: 'रास्ता कठिन होता है',
              at: 45,
              lane: outside,
              text: 'खोज-यात्रा कठिन होती जाती है, और उन्हें एक-दूसरे की और ज़रूरत पड़ती है।',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'सब कुछ बिगड़ जाता है',
              at: 72,
              lane: outside,
              text: 'खोज-यात्रा बिखर जाती है, ठीक वैसे ही जैसे रोमांस।',
            }
          - {
              id: quest-end,
              name: 'रास्ते का अंत',
              at: 93,
              lane: outside,
              text: 'खोज-यात्रा ख़त्म होती है, और कैसे, यह प्रेम कहानी तय करती है।',
            }
  - id: quest-line
    step: quest
    type: text
    after: quest
    question: 'एक पंक्ति में'
    placeholder: 'एक मरे हुए जंगल का आख़िरी बीज, इससे पहले कि रानी बाक़ी सब जला दे।'
    into: note.quest
  - id: tropes
    step: tropes
    into: note.tropes
    type: tropes
    question: 'ट्रोप'
    why: 'दो या तीन काफ़ी हैं। हर ट्रोप पाठक से किया गया एक वादा है, और दुनिया पहले ही बहुत शोर मचाती है।'
  - id: heat
    step: heat
    into: note.tropes
    question: 'गरमाहट'
    why: 'रोमांटेसी के पाठक इसे “स्पाइस” कहते हैं, और ख़रीदने से पहले इसे देखते हैं। इससे तय होता है कि नीचे के ग्राफ़ पर गरमाहट की रेखा कितनी ऊपर चढ़ती है।'
    default: closed
    choices:
      - {
          id: sweet,
          label: 'मीठा',
          description: 'ज़्यादा से ज़्यादा चुंबन; तनाव नज़रों, क़समों और बाल-बाल बचे पलों में है।',
        }
      - {
          id: closed,
          label: 'बंद दरवाज़ा',
          description: 'चाहत पृष्ठ पर, बाक़ी पर दरवाज़ा बंद हो जाता है।',
        }
      - id: open
        label: 'खुला दरवाज़ा'
        description: 'प्रेम-दृश्य पृष्ठ पर, एहसास के लिए लिखे गए।'
        beats:
          - {
              id: first-night,
              name: 'पहली रात',
              at: 55,
              lane: romance,
              text: 'वे एक-दूसरे को चुनते हैं, और यह दृश्य बदल देता है कि वे एक-दूसरे के लिए और अपने पक्षों के लिए क्या हैं।',
              expect: 'सहमति, चाहत, और शारीरिक मोड़ के भीतर भावनात्मक मोड़।',
              trap: 'ऐसा दृश्य जिसके बिना खोज-यात्रा का काम चल जाए।',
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
              text: 'वे एक-दूसरे को चुनते हैं, और यह दृश्य बदल देता है कि वे एक-दूसरे के लिए और अपने पक्षों के लिए क्या हैं।',
              expect: 'सहमति, चाहत, और शारीरिक मोड़ के भीतर भावनात्मक मोड़।',
              trap: 'ऐसा दृश्य जिसके बिना खोज-यात्रा का काम चल जाए।',
              template: first-night,
            }
  - id: ending
    step: heat
    into: note.tropes
    question: 'अंत'
    why: 'पाठक भरोसा करते हैं कि प्रेम कहानी का अंत अच्छा होगा, या वह उस राह पर होगी। सीरीज़ खोज-यात्रा को आगे जारी रख सकती है।'
    choices:
      - id: hea
        label: 'हमेशा के लिए ख़ुशी-ख़ुशी'
        beats:
          - {
              id: epilogue,
              name: 'उपसंहार',
              at: 100,
              lane: romance,
              text: 'बाद की उनकी ज़िंदगी की एक झलक, और उस दुनिया की जो उन्होंने बनाई।',
              expect: 'निभाया गया वादा: साथ, और फिर भी अपने जैसे ही।',
              template: epilogue,
              promise: true,
            }
      - { id: hfn, label: 'फ़िलहाल ख़ुश', description: 'अंत में साथ, पर दुनिया अब भी अशांत।' }
      - id: series
        label: 'सीरीज़ की पहली किताब'
        description: 'खोज-यात्रा अगली किताब में जारी रहती है; प्रेम कहानी इस किताब को किसी वादे या किसी ज़ख़्म पर ख़त्म करती है।'
        beats:
          - {
              id: what-comes-next,
              name: 'आगे क्या है',
              at: 99,
              lane: outside,
              text: 'खोज-यात्रा फ़िलहाल जीत ली गई है, और आख़िरी पृष्ठ दिखाता है कि इसने क्या जगा दिया है।',
              expect: 'अगली किताब खोलने की एक वजह, जिसमें वे दोनों अब भी डटे हैं, साथ-साथ या इस तरह टूटे हुए कि चुभे।',
              trap: 'ऐसा क्लिफ़हैंगर जो पूरी किताब पर पानी फेर दे।',
            }
  - id: pov
    step: shape
    question: 'दृष्टिकोण'
    why: 'दो दृष्टिकोणों से पाठक दुनिया का हर पक्ष देखते हैं, और दोनों को प्यार में पड़ते देखते हैं। एक दृष्टिकोण दूसरे को रहस्य बनाए रखता है।'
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
