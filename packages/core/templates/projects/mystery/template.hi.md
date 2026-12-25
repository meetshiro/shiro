---
template: book
name: 'रहस्य कथा'
description: 'सबसे पहले लिखा गया अपराध, एक जासूस, मक़सद और बहाने वाले संदिग्ध, और ऐसे सुराग जो पाठक खुलासे से पहले देख लेता है।'
genre: mystery
start: beats
subtemplates:
  chapters: [reveal-chapter]
  scenes: [the-body, questioning, the-clue, the-red-herring, the-accusation, the-reveal]
  entries: [detective, suspect, victim, witness, clue]
  notes: [the-crime, crime-timeline, loose-ends]
defaults:
  scene: null
  entry:
    secret: clue
  role:
    lead: detective
steps:
  - id: crime
    title: 'अपराध, जैसा वह हुआ'
    description: 'हल सबसे पहले लिखें। बाक़ी किताब उसे छिपाती है, फिर लौटा देती है।'
    tip: 'पहले सुराग से पहले जान लें कि किसने, कैसे और क्यों किया। रहस्य कथा उल्टी लिखी जाती है: खुलासा तय करता है कि पहले अध्याय में क्या जाएगा।'
  - id: detective
    title: 'जासूस'
    description: 'गुत्थी कौन सुलझाता है, और यह मामला उसी का क्यों है।'
    tip: 'जासूस को कोई ऐसी कमज़ोरी दें जिसका अपराधी फ़ायदा उठा सके। सबसे अच्छे जासूस एक बार ग़लत होते हैं, अपनी ही किसी वजह से।'
  - id: suspects
    title: 'संदिग्ध'
    description: 'हर वह व्यक्ति जो यह कर सकता था, अपराधी भी उन्हीं में।'
    tip: 'हर संदिग्ध को एक मक़सद, एक मौक़ा और एक ऐसा राज़ चाहिए जो अपराध नहीं है। वही राज़ उनसे झूठ बुलवाता है।'
  - id: clues
    title: 'सुराग और भटकाने वाले सुराग'
    description: 'पाठक को क्या दिखाया जाता है, और क्या उसे भटका देता है।'
    tip: 'फ़ेयर प्ले: खुलासा जिस भी सुराग का इस्तेमाल करता है, वह उससे पहले पृष्ठ पर होता है। सुराग को किसी ज़्यादा ध्यान खींचने वाली चीज़ के पास छिपाएँ, उसे छोड़कर कभी नहीं।'
  - id: shape
    title: 'दृष्टिकोण और लंबाई'
    tip: 'पाठक को हल के उतना ही क़रीब रखें जितना जासूस है, उससे ज़्यादा कभी नहीं। अपराधी के अध्यायों में पाठक जानता है कि किसने किया; कैसे या क्यों, यह रोककर रखें।'
ask:
  - id: crime
    step: crime
    type: text
    question: 'क्या हुआ, एक पंक्ति में'
    why: 'यह “अपराध, जैसा वह हुआ” नोट में जाता है, वह सच जिससे हर सुराग और हर झूठ को परखा जाता है।'
    placeholder: 'केमिस्ट ने अपने भाई की चाय में ज़हर मिला दिया, ताकि वह खेत न बेच सके।'
    into: note.the-crime
  - id: victim
    step: crime
    type: name
    question: 'पीड़ित'
    called: 'पीड़ित'
    placeholder: 'अरविंद मेहरा'
    into: cast.victim
  - id: culprit
    step: crime
    type: name
    question: 'अपराधी'
    called: 'अपराधी'
    placeholder: 'रूपा मेहरा'
    into: cast.culprit
  - id: motive
    step: crime
    type: text
    question: 'उसने ऐसा क्यों किया'
    placeholder: 'माँ की याद के नाम पर उसके पास बस वही खेत बचा था।'
    into: cast.culprit.motive
  - id: detective
    step: detective
    type: name
    question: 'जासूस'
    called: 'जासूस'
    placeholder: 'इंस्पेक्टर हुड्डा'
    into: cast.detective
  - id: stake
    step: detective
    type: text
    question: 'यह मामला उसके लिए क्यों मायने रखता है'
    placeholder: 'वह दो खेत दूर पली-बढ़ी थी, और पीड़ित को बचपन से जानती थी।'
    into: cast.detective.stake
  - id: method
    step: detective
    type: text
    question: 'वह सच तक कैसे पहुँचता है'
    placeholder: 'वह उन अफ़वाहों पर कान देती है जिन पर थाने में कोई और ध्यान नहीं देता।'
    into: cast.detective.method
  - id: suspects
    step: suspects
    question: 'संदिग्ध'
    why: 'अपराधी इन्हीं में से एक है। हर संदिग्ध से जाँच-पड़ताल की लेन पर पूछताछ होती है।'
    choices:
      - id: three
        label: 'तीन'
        description: 'एक छोटा घेरा: अपराधी और दो और।'
      - id: five
        label: 'पाँच'
        description: 'घर की एक दावत, एक गाँव, एक ट्रेन: छिपने के लिए ज़्यादा लोग।'
        cast:
          - { name: 'संदिग्ध 3', template: suspect, slot: cast.suspect-3 }
          - { name: 'संदिग्ध 4', template: suspect, slot: cast.suspect-4 }
        beats:
          - {
              id: questioning-suspect-3,
              name: 'पूछताछ: {{cast.suspect-3}}',
              at: 46,
              lane: investigation,
              template: questioning,
              answers: { who: suspect-3 },
              text: '{{cast.suspect-3}} क्या छिपा रहा है, और क्यों उससे वह दोषी लगता है।',
            }
          - {
              id: questioning-suspect-4,
              name: 'पूछताछ: {{cast.suspect-4}}',
              at: 52,
              lane: investigation,
              template: questioning,
              answers: { who: suspect-4 },
              text: '{{cast.suspect-4}} क्या छिपा रहा है, और क्यों उससे वह दोषी लगता है।',
            }
  - id: suspect-1
    step: suspects
    type: name
    question: 'संदिग्ध 1'
    called: 'पहला संदिग्ध'
    placeholder: 'डॉ. लाल'
    into: cast.suspect-1
  - id: suspect-2
    step: suspects
    type: name
    question: 'संदिग्ध 2'
    called: 'दूसरा संदिग्ध'
    placeholder: 'जीतू ठाकुर'
    into: cast.suspect-2
  - id: clue
    step: clues
    type: text
    question: 'पहला सुराग'
    why: 'यह सुराग की एंट्री में जाता है, एक राज़ के रूप में, ताकि किताब यह ट्रैक करे कि उसे कौन और कब देखता है।'
    placeholder: 'बर्तन सुखाने की टोकरी में दो कप, उनमें से एक धुला हुआ।'
    into: cast.clue-1.statement
  - id: second-crime
    step: clues
    question: 'दूसरा अपराध?'
    why: 'बीच में दूसरी मौत जासूस के पहले अनुमान को तोड़ देती है, और दाँव ऊँचे कर देती है।'
    choices:
      - { id: none, label: 'एक अपराध', description: 'पूरी किताब एक ही मौत पर।' }
      - id: second
        label: 'दूसरी लाश'
        description: 'कोई जो बहुत ज़्यादा जानता था, आधे रास्ते में।'
        beats:
          - {
              id: second-body,
              name: 'दूसरी लाश',
              at: 50,
              lane: culprit,
              template: the-body,
              promise: true,
              text: 'छिपे रहने के लिए अपराधी फिर से हत्या करता है, और पहला अनुमान पीड़ित के साथ ही मर जाता है।',
              expect: 'ऐसी मौत जो बदल दे कि पहली मौत का मतलब क्या था।',
              trap: 'सिर्फ़ झटका देने के लिए दूसरी लाश। उसे किसी नई दिशा की ओर इशारा करना चाहिए।',
            }
  - id: pov
    step: shape
    question: 'दृष्टिकोण'
    why: 'अपराधी के दृष्टिकोण के साथ पाठक जानता है कि किसने किया, और यह देखने के लिए पढ़ता है कि वह कैसे पकड़ा जाता है।'
    choices:
      - id: one
        label: 'एक'
        description: 'जासूस का, या उसके साथ रहने वाले किसी साथी का।'
      - id: two
        label: 'जासूस और अपराधी'
        pov: [cast.detective, cast.culprit]
        beats:
          - {
              id: culprit-after,
              name: '{{cast.culprit}}, उसके बाद',
              at: 6,
              lane: culprit,
              pov: cast.culprit,
              text: 'अपने किए के साथ अकेला, अपराधी गिनता है कि कौन-सी बातें उसका भेद खोल सकती हैं।',
              trap: 'पाठक को सब कुछ बता देना। कैसे या क्यों, यह खुलासे के लिए रोककर रखें।',
            }
          - {
              id: culprit-watching,
              name: '{{cast.culprit}} जासूस पर नज़र रखता है',
              at: 62,
              lane: culprit,
              pov: cast.culprit,
              text: 'अपराधी देखता है कि जासूस क़रीब आ रहा है, और तय करता है कि इसके बारे में क्या करना है।',
            }
      - id: several
        label: 'कई'
---
