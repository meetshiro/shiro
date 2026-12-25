---
template: book
name: 'विज्ञान कथा'
description: 'एक “क्या हो अगर” और उसके नतीजे, अपनी सीमाओं वाली एक तकनीक, और वह समाज जिसे वह गढ़ती है।'
genre: science-fiction
start: beats
subtemplates:
  chapters: [part-opener]
  scenes: [the-everyday-future, first-contact, the-cost-of-technology, the-discovery, the-battle]
  entries: [technology, faction]
  notes: [what-if]
defaults:
  scene: null
  entry:
    faction: faction
    technology: technology
steps:
  - id: what-if
    title: '“क्या हो अगर”'
    description: 'वह एक बदलाव जिस पर यह दुनिया टिकी है।'
    tip: 'एक चीज़ बदलें और उसे आख़िर तक निभाएँ। पाठक असंभव मूल विचार को माफ़ कर देते हैं; पर ऐसे नतीजे को नहीं जिसे किताब भूल गई।'
  - id: technology
    title: 'तकनीक और उसकी क़ीमत'
    description: '“क्या हो अगर” को क्या मुमकिन बनाता है, वह क्या नहीं कर सकता, और उसकी क़ीमत कौन चुकाता है।'
    tip: 'तकनीक को नियमों वाले एक पात्र की तरह बरतें। किसी असाधारण पल में काम करने से पहले उसे किसी आम पल में काम करते दिखाएँ, और उसकी क़ीमत किसी ऐसे पर पड़ने दें जिससे पाठक मिलता है।'
  - id: world
    title: 'वह दुनिया जिसे यह बदलती है'
    description: 'इस दुनिया को कौन चलाता है, बदलाव से किसे फ़ायदा होता है, और कौन पीछे छूट जाता है।'
    tip: 'तकनीक कुछ और बदलने से पहले यह बदलती है कि ताक़त किसके हाथ में है। सोचें कि उसे बचाए रखने के लिए कौन लड़ेगा, और उसे रोकने के लिए कौन सब कुछ दाँव पर लगा देगा।'
  - id: lead
    title: 'मुख्य पात्र'
    description: 'कौन इस बदलाव के भीतर जीता है, और इसका सामना करना उसी के ज़िम्मे क्यों है।'
    tip: 'मुख्य पात्र को तकनीक के क़रीब रखें: कोई जो उसे बनाता है, बेचता है, उस पर पहरा देता है या जिसकी रोज़ी उसी से चलती है। जो मुख्य पात्र बस देखता रहता है, वह टूर गाइड बनकर रह जाता है।'
  - id: shape
    title: 'दृष्टिकोण और लंबाई'
    tip: 'किताब दो भागों में आती है, मध्य बिंदु से पहले और बाद में, जहाँ मुख्य पात्र दुनिया पर बस प्रतिक्रिया देना छोड़कर उस पर असर डालना शुरू करता है।'
ask:
  - id: what-if
    step: what-if
    type: text
    question: 'इस दुनिया में क्या अलग है, एक पंक्ति में'
    why: 'यह “क्या हो अगर” नोट में जाता है: वह बदलाव जिसे हर अध्याय को आगे तक निभाना है।'
    placeholder: 'यादें कॉपी करके बेची जा सकती हैं, और ग़रीब पेट भरने के लिए अपनी यादें बेचते हैं।'
    into: note.what-if
  - id: technology
    step: technology
    type: name
    question: 'तकनीक'
    called: 'तकनीक'
    placeholder: 'विस्मृति टैप'
    into: cast.technology
  - id: does
    step: technology
    type: text
    question: 'यह क्या करती है'
    why: 'यह तकनीक की एंट्री में जाता है, उसकी सीमाओं और क़ीमत के साथ: वे नियम जिन्हें किताब निभाती है।'
    placeholder: 'कान के पीछे लगी एक सुई किसी याद की कॉपी बनाती है, और असली याद मिटा देती है।'
    into: cast.technology.rule
  - id: costs
    step: technology
    type: text
    question: 'इसकी क़ीमत कौन चुकाता है'
    placeholder: 'बेचने वाले: हर बिक्री एक ऐसा ख़ालीपन छोड़ जाती है जिसे वे कोई नाम नहीं दे पाते।'
    into: cast.technology.costs
  - id: society
    step: world
    type: name
    question: 'ताक़त किसके हाथ में है'
    called: 'सत्ता में बैठे लोग'
    placeholder: 'एक्सचेंज'
    into: cast.society
  - id: keeps
    step: world
    type: text
    question: 'वे क्या बचाए रखना चाहते हैं'
    placeholder: 'एक ऐसा शहर जो हर दंगे को सुबह तक भूल चुका होता है।'
    into: cast.society.purpose
  - id: contact
    step: world
    question: 'कोई, या कुछ, जो इंसान नहीं?'
    why: 'पहला संपर्क एक वादा है: पाठक उस मुलाक़ात का इंतज़ार करेंगे। इससे कार्ड वहीं जुड़ जाता है जहाँ वह आता है।'
    choices:
      - { id: none, label: 'नहीं', description: 'कहानी सिर्फ़ हमारी है।' }
      - id: alien
        label: 'एक एलियन'
        description: 'कहीं और से आया एक दिमाग़, जिसकी अपनी वजहें हैं।'
        beats:
          - {
              id: first-contact,
              name: 'पहला संपर्क',
              at: 30,
              lane: plot,
              pov: cast.lead,
              template: first-contact,
              answers: { other: alien },
              promise: true,
              text: '{{cast.lead}} की मुलाक़ात एलियन से होती है, और कोई भी पक्ष नहीं समझता कि उसे क्या मिला है।',
              expect: 'एक ऐसी मुलाक़ात जो बदल देती है कि इस किताब में इंसान होने का मतलब क्या है।',
              trap: 'ऐसा एलियन जो असल में पोशाक पहने एक इंसान है। उसे ऐसी चाहें दें जिनका पाठक अंदाज़ा न लगा सके।',
            }
      - id: machine
        label: 'एक मशीनी दिमाग़'
        description: 'कुछ ऐसा जिसे लोगों ने बनाया, और जो अब सिर्फ़ वही नहीं करता जिसके लिए उसे बनाया गया था।'
        beats:
          - {
              id: first-contact,
              name: 'पहला संपर्क',
              at: 30,
              lane: plot,
              pov: cast.lead,
              template: first-contact,
              answers: { other: machine },
              promise: true,
              text: '{{cast.lead}} पहली बार मशीन से किसी चीज़ की तरह नहीं, किसी शख़्स की तरह मिलता है।',
              expect: 'एक ऐसी मुलाक़ात जो बदल देती है कि इस किताब में इंसान होने का मतलब क्या है।',
              trap: 'ऐसी मशीन जो असल में धातु जैसी आवाज़ वाला एक इंसान है। उसे ऐसी चाहें दें जिनका पाठक अंदाज़ा न लगा सके।',
            }
  - id: lead
    step: lead
    type: name
    question: 'मुख्य पात्र'
    called: 'मुख्य पात्र'
    placeholder: 'ईशा वर्गीज़'
    into: cast.lead
  - id: wants
    step: lead
    type: text
    question: 'शुरुआत में उसकी चाह क्या है'
    placeholder: 'माँ की वह इकलौती याद वापस ख़रीदना जो उसने सोलह की उम्र में बेच दी थी।'
    into: cast.lead.wants
  - id: antagonist
    step: lead
    type: name
    question: 'कौन उसके ख़िलाफ़ खड़ा है'
    called: 'प्रतिपक्षी'
    placeholder: 'निदेशक ओबेरॉय'
    into: cast.antagonist
  - id: believes
    step: lead
    type: text
    question: 'उसे क्यों यक़ीन है कि वह सही है'
    placeholder: 'भूल जाना रहम है। जो शहर याद रखता है, वह जल उठता है।'
    into: cast.antagonist.believes
  - id: pov
    step: shape
    question: 'दृष्टिकोण'
    why: 'प्रतिपक्षी के दृष्टिकोण से पाठक दुनिया को ऊपर से देखता है, और यह भी कि उसे क्यों नहीं बदलना चाहिए।'
    choices:
      - id: one
        label: 'एक'
        description: 'मुख्य पात्र का, शुरू से आख़िर तक।'
      - id: two
        label: 'मुख्य पात्र और प्रतिपक्षी'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: the-view-from-above,
              name: 'ऊपर से नज़ारा',
              at: 20,
              lane: world,
              pov: cast.antagonist,
              text: 'दुनिया, जैसी उसे चलाने वाले देखते हैं, और उसे जैसी है वैसी ही क्यों रहना है।',
              trap: 'ऐसा प्रतिपक्षी जो जानता है कि वह ग़लत है। उसे यक़ीन है कि वह लोगों को सुरक्षित रख रहा है।',
            }
          - {
              id: the-antagonist-moves,
              name: '{{cast.antagonist}} चाल चलता है',
              at: 70,
              lane: plot,
              pov: cast.antagonist,
              text: 'प्रतिपक्षी तय करता है कि {{cast.lead}} को रोकना होगा, और उसके पास इसके साधन भी हैं।',
            }
      - id: several
        label: 'कई'
        description: 'एक ही दुनिया की अलग-अलग ऊँचाइयों पर जी जा रही ज़िंदगियाँ।'
  - id: languages
    step: shape
    question: 'गढ़ी हुई भाषाएँ'
    choices:
      - id: none
        label: 'अभी नहीं'
      - id: some
        label: 'उनकी अपनी कुछ भाषाएँ'
        extensions: [languages]
---
