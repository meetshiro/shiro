---
template: book
name: 'कोज़ी मिस्ट्री'
description: 'एक शौक़िया जासूस, एक क़स्बा और उसके जाने-पहचाने लोग, जो हर किताब में लौटें, और एक अपराध जो ख़ून-ख़राबे के बिना सुलझता है।'
genre: cozy-mystery
start: beats
subtemplates:
  chapters: [reveal-chapter]
  scenes: [the-body, questioning, the-clue, the-red-herring, the-accusation, the-reveal]
  entries: [detective, suspect, victim, witness, clue]
  notes: [the-town, the-crime, crime-timeline, loose-ends]
defaults:
  scene: null
  entry:
    secret: clue
  role:
    lead: detective
steps:
  - id: town
    title: 'क़स्बा'
    description: 'वह जगह जहाँ पाठक किताब-दर-किताब लौटकर आएँगे।'
    tip: 'क़स्बा ही सीरीज़ है। इसे कुछ जाने-पहचाने लोग दें, जिनकी आदतों पर पाठक भरोसा कर सके, और एक ऐसा झगड़ा जो आज तक किसी ने नहीं सुलझाया।'
  - id: sleuth
    title: 'जासूस'
    description: 'रोज़ी-रोटी वाला कोई काम करने वाला एक शौक़िया जासूस, और दख़ल देने की एक वजह।'
    tip: 'रोज़ का काम ही जासूस का तरीक़ा है: बेकरी वाली काउंटर पर सब कुछ सुन लेती है, लाइब्रेरियन जानता है कि किसने क्या ले रखा है।'
  - id: crime
    title: 'अपराध'
    description: 'असल में क्या हुआ था, सुरागों से पहले लिखा हुआ। यह पन्ने के बाहर घटता है।'
    tip: 'किसी ऐसे की हत्या करें जिसके बारे में क़स्बे की अपनी राय हो। अपराध चौंकाता है; लाश का वर्णन नहीं किया जाता।'
  - id: life
    title: 'केस के बाहर की ज़िंदगी'
    description: 'जो रहस्य के नीचे-नीचे चलता रहता है, और अगली किताब में फिर लौटता है।'
    tip: 'क़स्बे की ज़िंदगी को ही सुराग ढोने दें: मेला, पकवान प्रतियोगिता, दुकान पर होने वाली गपशप।'
ask:
  - id: town
    step: town
    type: text
    question: 'एक पंक्ति में क़स्बा'
    why: 'यह “क़स्बा” नोट में जाता है, वह जगह जहाँ सीरीज़ की हर किताब लौटकर आती है।'
    placeholder: 'समुद्र किनारे का एक गाँव, जहाँ शाम छह बजे के बाद बस बेकरी ही खुली रहती है।'
    into: note.the-town
  - id: detective
    step: sleuth
    type: name
    question: 'जासूस'
    called: 'जासूस'
    placeholder: 'मीरा डिसूज़ा'
    into: cast.detective
  - id: day-job
    step: sleuth
    type: text
    question: 'उसका रोज़ का काम'
    placeholder: 'बंदरगाह के पास बेकरी चलाती है, और जानती है कि कौन क्या मँगवाता है।'
    into: cast.detective.role
  - id: best-friend
    step: sleuth
    type: name
    question: 'सबसे अच्छा दोस्त'
    called: 'सबसे अच्छा दोस्त'
    why: 'जो मदद करता है, चिंता करता है, और वे सवाल पूछता है जो जासूस नहीं पूछ सकता।'
    placeholder: 'डॉली'
    into: cast.best-friend
  - id: crime
    step: crime
    type: text
    question: 'एक पंक्ति में, क्या हुआ था'
    why: 'यह “अपराध, जैसा वह हुआ” नोट में जाता है: वह सच जिससे हर सुराग को परखा जाता है।'
    placeholder: 'पंचायत के नए सदस्य को फ़सल-उत्सव की दावत में उस औरत ने ज़हर दे दिया, जिसे उसने ठुकरा दिया था।'
    into: note.the-crime
  - id: victim
    step: crime
    type: name
    question: 'पीड़ित'
    called: 'पीड़ित'
    placeholder: 'पंचायत सदस्य फ़र्नांडिस'
    into: cast.victim
  - id: culprit
    step: crime
    type: name
    question: 'अपराधी'
    called: 'अपराधी'
    placeholder: 'रीटा कोलासो'
    into: cast.culprit
  - id: suspect-1
    step: crime
    type: name
    question: 'जिस पर पुलिस को शक है'
    called: 'संदिग्ध'
    why: 'कोई जिसकी बेगुनाही पर जासूस को पूरा यक़ीन है: यही वजह है कि एक शौक़िया जासूस इसमें कूद पड़ता है।'
    placeholder: 'विनय नाइक'
    into: cast.suspect-1
  - id: romance
    step: life
    question: 'साथ में थोड़ा रोमांस?'
    why: 'कई कोज़ी सीरीज़ किताबों के पार एक धीमा रोमांस चलाती हैं। इसके कार्ड क़स्बे की लेन में जुड़ते हैं।'
    choices:
      - { id: none, label: 'कोई रोमांस नहीं', description: 'जासूस, दोस्त और क़स्बा।' }
      - id: slow
        label: 'एक धीमा रोमांस'
        description: 'इस किताब में एक चिंगारी, जो अंत तक अभी तय नहीं होती।'
        cast:
          - { name: 'लव इंटरेस्ट', template: love-interest, slot: cast.love-interest }
        beats:
          - {
              id: the-spark,
              name: 'एक चिंगारी',
              at: 28,
              lane: town,
              pov: cast.detective,
              text: '{{cast.detective}} और {{cast.love-interest}}, केस को लेकर आपस में उलझे हुए, और एक-दूसरे पर ध्यान देते हुए।',
              trap: 'ऐसा रोमांस जो रहस्य को रोक दे। उन्हें किसी सुराग के बहाने मिलने दें।',
            }
          - {
              id: closer,
              name: 'और क़रीब',
              at: 70,
              lane: town,
              pov: cast.detective,
              text: 'नज़दीकी का एक पल, जिसे केस बीच में तोड़ देता है।',
              trap: 'अभी सब तय कर देना। सीरीज़ को यह सवाल खुला चाहिए।',
            }
  - id: love-interest
    step: life
    type: name
    question: 'लव इंटरेस्ट'
    called: 'लव इंटरेस्ट'
    placeholder: 'सैम रॉड्रिग्स'
    into: cast.love-interest
---
