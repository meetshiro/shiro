---
template: book
name: 'फ़ैंटेसी'
description: 'नायक की यात्रा, नियमों और क़ीमत वाला जादू, गुट, और ऐसी जगहें जिनका नक्शा बनाना बनता है।'
genre: fantasy
start: beats
subtemplates:
  chapters: [part-opener]
  scenes: [the-call, the-threshold, the-price-of-magic, the-battle, the-return]
  entries: [magic, faction]
  notes: [quest]
defaults:
  scene: null
  entry:
    faction: faction
    magic: magic
steps:
  - id: world
    title: 'दुनिया और उसका जादू'
    description: 'यहाँ जादू क्या कर सकता है, और उसकी क्या क़ीमत है। बाक़ी किताब इसी पर टिकी है।'
    tip: 'जादू को दिलचस्प उसकी सीमाएँ बनाती हैं, उसकी ताक़तें नहीं। नायक के पहली बार जादू इस्तेमाल करने से पहले तय कर लें कि वह कभी क्या नहीं कर सकता और हर इस्तेमाल की क्या क़ीमत है: पाठक बहुत कुछ माफ़ कर देते हैं, पर कहानी बचाने के लिए तोड़ा गया नियम नहीं।'
  - id: hero
    title: 'नायक'
    description: 'कौन घर छोड़ता है, और उसमें किस चीज़ की कमी है जिसे यात्रा उसे ढूँढने पर मजबूर करेगी।'
    tip: 'नायक को एक ऐसी चाह दें जिसे वह ज़ोर से कह सके, और एक ऐसी ज़रूरत जिसे वह देख न सके। खोज-यात्रा पहली का जवाब देती है; भीतरी आर्क दूसरी का, अक्सर पहली की क़ीमत पर।'
  - id: quest
    title: 'खोज-यात्रा'
    description: 'क्या ढूँढना है, कहाँ पहुँचना है या किसे रोकना है, और रास्ते में कौन खड़ा है।'
    tip: 'लक्ष्य को इतना ठोस बनाएँ कि वह नक्शे पर दिखाया जा सके, और दाँव इतना क़रीब कि चोट पहुँचाए। ख़तरे में पड़ी दुनिया तो पृष्ठभूमि है; ख़तरे में पड़ा नायक का घर ही कहानी है।'
  - id: mentor
    title: 'गुरु'
    description: 'कौन नायक को वह देता है जो निकल पड़ने के लिए चाहिए, और फिर उसका क्या होता है।'
    tip: 'जो गुरु अंत तक साथ रहता है, वह नायक का काम ख़ुद कर देता है। ज़्यादातर यात्राएँ अग्निपरीक्षा से पहले गुरु को दूर कर देती हैं, ताकि नायक उसका सामना सिर्फ़ उसी के सहारे करे जो उसे सिखाया गया था।'
  - id: shape
    title: 'दृष्टिकोण और लंबाई'
    tip: 'किताब भागों में बँटी है, यात्रा के हर अंक के लिए एक भाग: घर, खोज-यात्रा की दुनिया, वापसी की राह। दुश्मन के खेमे का एक अध्याय पाठक को वह ख़तरा दिखाता है जिसे नायक अभी नहीं देख सकता।'
ask:
  - id: rule
    step: world
    type: text
    question: 'जादू क्या कर सकता है, और कौन उसे इस्तेमाल कर सकता है'
    why: 'यह “जादू” एंट्री में जाता है, उसकी सीमाओं और क़ीमत के साथ: वह नियम जिसे पूरी किताब निभाती है।'
    placeholder: 'गायक हर उस चीज़ से आग बुला सकते हैं जो कभी भी जली हो।'
    into: cast.magic.rule
  - id: price
    step: world
    type: text
    question: 'इसकी क़ीमत क्या है'
    placeholder: 'हर गीत एक याद छीन लेता है, और गायक कभी नहीं जानता कि कौन-सी।'
    into: cast.magic.costs
  - id: cost
    step: world
    question: 'क़ीमत कितनी भारी है?'
    why: 'इससे तय होता है कि नीचे के ग्राफ़ में क़ीमत की रेखा कितनी ऊपर चढ़ती है: किताब के हर मोड़ तक जादू की कितनी क़ीमत चुकाई जा चुकी है।'
    default: dear
    choices:
      - {
          id: small,
          label: 'थोड़ी-सी, हर बार',
          description: 'थकान, कोई भेंट, धीरे-धीरे वसूला जाने वाला कर। इसकी सीमाएँ इसकी क़ीमत से ज़्यादा मायने रखती हैं।',
        }
      - id: dear
        label: 'भारी'
        description: 'बरस, यादें, ख़ून। हर इस्तेमाल एक फ़ैसला है।'
        beats:
          - {
              id: someone-who-paid,
              name: 'जिसने क़ीमत चुकाई',
              at: 21,
              lane: quest,
              pov: cast.lead,
              text: 'कोई जिसने जादू इस्तेमाल किया और उसकी क़ीमत चुकाई, {{cast.lead}} को दिखाता है कि यह क़ीमत इंसान का क्या हाल करती है।',
              expect: 'जादू की क़ीमत, नायक के पहली बार चुकाने से पहले ही आँखों के सामने।',
              trap: 'एक चेतावनी जिसे नायक बिना किसी वजह के अनसुना कर देता है।',
            }
      - id: everything
        label: 'आख़िर में, सब कुछ'
        description: 'क़ीमत चुकाने की घड़ी आती है, और नायक उसे चुकाता है।'
        beats:
          - {
              id: someone-who-paid,
              name: 'जिसने क़ीमत चुकाई',
              at: 21,
              lane: quest,
              pov: cast.lead,
              text: 'कोई जिसने जादू इस्तेमाल किया और उसकी क़ीमत चुकाई, {{cast.lead}} को दिखाता है कि यह क़ीमत इंसान का क्या हाल करती है।',
              expect: 'जादू की क़ीमत, नायक के पहली बार चुकाने से पहले ही आँखों के सामने।',
              trap: 'एक चेतावनी जिसे नायक बिना किसी वजह के अनसुना कर देता है।',
            }
          - {
              id: the-full-price,
              name: 'पूरी क़ीमत',
              at: 92,
              lane: inner,
              pov: cast.lead,
              template: the-price-of-magic,
              answers: { payer: lead },
              promise: true,
              text: '{{cast.lead}} वह क़ीमत चुकाता है जो जादू हमेशा से बताता आया था।',
              expect: 'वह क़ीमत जिसका किताब ने वादा किया था, ठीक तब चुकाई गई जब वह सबसे महँगी पड़ती है।',
              trap: 'अंत में माफ़ कर दी गई क़ीमत। नियम एक वादा था।',
            }
  - id: languages
    step: world
    question: 'गढ़ी हुई भाषाएँ'
    choices:
      - id: none
        label: 'अभी नहीं'
      - id: some
        label: 'कुछ अपनी भाषाएँ'
        extensions: [languages]
  - id: hero
    step: hero
    type: name
    question: 'नायक'
    called: 'नायक'
    placeholder: 'मैना'
    into: cast.lead
  - id: wants
    step: hero
    type: text
    question: 'शुरुआत में उसकी चाह क्या है'
    placeholder: 'लोहार की भट्ठी पर कोई उसे परेशान न करे।'
    into: cast.lead.wants
  - id: needs
    step: hero
    type: text
    question: 'इसके बजाय उसे किस चीज़ की ज़रूरत है'
    why: 'यह भीतरी आर्क की लेन है: वह बदलाव जिसे अग्निपरीक्षा थोपती है और वापसी साबित करती है।'
    placeholder: 'ख़ुद के सिवा किसी और पर भरोसा करना।'
    into: cast.lead.needs
  - id: goal
    step: quest
    type: text
    question: 'क्या ढूँढना है, कहाँ पहुँचना है या किसे रोकना है'
    why: 'यह “खोज-यात्रा” नोट में जाता है: वह लक्ष्य जिसकी ओर हर अध्याय बढ़ता है, या जिससे दूर जाता है।'
    placeholder: 'लंबी सर्दी के हर आग बुझा देने से पहले आख़िरी अंगारे को पहाड़ तक ले जाना।'
    into: note.quest
  - id: enemy
    step: quest
    type: name
    question: 'दुश्मन'
    called: 'दुश्मन'
    placeholder: 'बर्फ़ीला राजा'
    into: cast.antagonist
  - id: enemy-wants
    step: quest
    type: text
    question: 'दुश्मन क्या चाहता है'
    placeholder: 'बिना आग की एक दुनिया, जहाँ फिर कभी कुछ नहीं बदलता।'
    into: cast.antagonist.wants
  - id: mentor
    step: mentor
    type: name
    question: 'गुरु'
    called: 'गुरु'
    placeholder: 'बूढ़ी शारदा'
    into: cast.mentor
  - id: gift
    step: mentor
    type: text
    question: 'नायक को गुरु से क्या मिलता है'
    placeholder: 'पहला गीत, और उसके साथ आने वाली चेतावनी।'
    into: cast.mentor.teaches
  - id: fate
    step: mentor
    question: 'गुरु का क्या होता है'
    why: 'गुरु को खोना अक्सर नायक का पहला सच्चा नुक़सान होता है। इससे उसी जगह एक कार्ड जुड़ता है जहाँ यह होता है।'
    default: falls
    choices:
      - id: falls
        label: 'छिन जाता है'
        description: 'अग्निपरीक्षा से पहले मारा जाता है, या पकड़ लिया जाता है।'
        beats:
          - {
              id: mentor-lost,
              name: '{{cast.mentor}} को खोना',
              at: 44,
              lane: inner,
              pov: cast.lead,
              text: '{{cast.mentor}} का साथ छूट गया है, और {{cast.lead}} को सिर्फ़ सीखी हुई बातों के सहारे आगे बढ़ना है।',
              expect: 'एक नुक़सान जो अग्निपरीक्षा के लिए नायक को अकेला छोड़ देता है।',
              trap: 'सिर्फ़ शोक के लिए एक मौत। इसे वह सहारा छीनना होगा जिस पर नायक टिका है।',
              pivot: 'गुरु का आख़िरी सबक़ वही हो जिसे नायक ने ठुकरा दिया था।',
            }
      - id: leaves
        label: 'चला जाता है'
        description: 'दहलीज़ पर अपनी राह चला जाता है; नायक उसके बिना आगे बढ़ता है।'
        beats:
          - {
              id: mentor-leaves,
              name: '{{cast.mentor}} के बिना',
              at: 28,
              lane: inner,
              pov: cast.lead,
              text: '{{cast.mentor}} का साथ यहीं तक था, और {{cast.lead}} अकेले आगे बढ़ता है।',
              expect: 'एक विदाई जो एक परीक्षा भी है: नायक को आगे बढ़ने का फ़ैसला करना होता है।',
              trap: 'ऐसा गुरु जो बिना अपनी किसी वजह के चला जाता है।',
            }
      - id: betrays
        label: 'धोखा देता है'
        description: 'शुरू से ही किसी और की सेवा में था।'
        beats:
          - {
              id: mentor-betrays,
              name: '{{cast.mentor}} का धोखा',
              at: 46,
              lane: quest,
              pov: cast.lead,
              promise: true,
              text: '{{cast.mentor}} की वफ़ादारी असल में {{cast.antagonist}} के साथ थी, या किसी अपने मक़सद के साथ, और खोज-यात्रा का सौदा हो चुका है।',
              expect: 'एक धोखा जो, पीछे मुड़कर देखें तो, हर सबक़ में मौजूद था।',
              trap: 'बिना किसी पूर्व संकेत का धोखा। शक के बीज जल्दी बोएँ।',
              pivot: 'गुरु को यक़ीन हो कि यह धोखा नायक को बचाता है।',
            }
      - id: stays
        label: 'अंत तक साथ रहता है'
        description: 'आख़िर तक नायक के साथ, और फिर भी काफ़ी नहीं।'
  - id: pov
    step: shape
    question: 'दृष्टिकोण'
    why: 'दुश्मन के दृष्टिकोण से पाठक ख़तरे को आते हुए देखता है, और यह देखने के लिए पढ़ता है कि नायक उसका सामना कैसे करता है।'
    choices:
      - id: one
        label: 'एक'
        description: 'नायक का, शुरू से आख़िर तक।'
      - id: two
        label: 'नायक और अंधकार का स्वामी'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: the-enemy-stirs,
              name: '{{cast.antagonist}} की पहली चाल',
              at: 4,
              lane: quest,
              pov: cast.antagonist,
              text: 'नायक के घर से दूर, दुश्मन पहली चाल चलता है।',
              trap: 'ऐसा खलनायक जो अपनी योजना समझाने लगे। दिखाएँ कि वह क्या करता है, और किस बात से डरता है।',
            }
          - {
              id: the-enemy-closes,
              name: '{{cast.antagonist}} का कसता शिकंजा',
              at: 40,
              lane: quest,
              pov: cast.antagonist,
              text: 'दुश्मन को खोज-यात्रा का पता चलता है, और वह उसकी ओर मुड़ता है।',
            }
          - {
              id: the-enemy-wins,
              name: '{{cast.antagonist}} की जीत',
              at: 72,
              lane: quest,
              pov: cast.antagonist,
              text: 'दुश्मन कुछ ऐसा जीत लेता है जिसे नायक वापस नहीं ला सकता, और मान लेता है कि युद्ध ख़त्म हो गया।',
            }
      - id: several
        label: 'कई'
        description: 'एक टोली, जिसमें हर किसी के हिस्से रास्ते का एक टुकड़ा आता है।'
---
