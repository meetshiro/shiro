---
template: book
name: 'स्नोफ़्लेक योजना'
description: 'पहले पृष्ठ से स्नोफ़्लेक पद्धति: उसके हर चरण के लिए एक नोट, क्रम से भरने के लिए, वे पात्र जिनकी वह माँग करती है, और उसकी तीन आपदाओं पर बनी एक रूपरेखा।'
fiction: true
structure: three-act
scene_structure: goal-conflict-outcome
target: 90000
start: chapters
# किताब शुरू से ही स्नोफ़्लेक प्रक्रिया (packages/core/processes/snowflake.md) का पालन करती है:
# हर चरण का नोट किताब के साथ ही बनता है, प्रक्रिया के अपने नोट फ़ोल्डर में, और साइड पैनल
# क्रम से उनमें ले चलता है। टेम्पलेट वह जोड़ता है जो सिर्फ़ नोट नहीं सँभाल सकते: हर मुख्य
# पात्र के लिए कथा-संसार में एक पेज, और वह रूपरेखा जिसका ख़ाका पैराग्राफ़ खींचता है।
process: snowflake
subtemplates:
  entries: [snowflake-character, character-interview, goal-motivation-conflict]
defaults:
  role:
    lead: snowflake-character
---
