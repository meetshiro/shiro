---
template: book
name: 'कथात्मक नॉन-फ़िक्शन'
description: 'एक सच्ची घटना, कहानी की तरह कही गई: सच्ची कहानी का आर्क, केंद्र में एक मुख्य व्यक्ति, वे स्रोत जिन पर यह टिकी है, और एक शोध लॉग।'
genre: narrative
structure: true-story
start: chapters
subtemplates:
  scenes: [scene-from-the-record, the-context, reflection]
  entries: [subject, source]
  notes: [research-log]
defaults:
  scene: null
  entry:
    source: source
  role:
    lead: subject
---
