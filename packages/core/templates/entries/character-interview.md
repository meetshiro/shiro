---
template: entry
name: 'Character interview'
description: 'A long interview in five parts, to take one at a time: now, the past, other people, inside, and under pressure.'
kind: character
fields:
  # Now
  age: { type: number, name: 'Age', prompt: 'How old are they when the book opens?' }
  work: 'What do they do all day, and did they choose it?'
  home: 'Where do they sleep at night, and who else is there?'
  appearance: 'What does a stranger notice first, and what do they miss?'
  pockets: 'What do they always have on them?'
  # The past
  childhood: 'Who raised them, and what did that teach them to expect?'
  first_memory: 'What is the first thing they remember?'
  wound: 'What happened that they still do not talk about?'
  pride: 'What have they done that they are proud of?'
  year_before: 'Where were they a year before page one?'
  # Other people
  closest:
    {
      type: entry,
      kinds: [character],
      name: 'Closest to',
      prompt: 'Who would they call at three in the morning?',
    }
  family: 'Who in the family do they take after, and who do they refuse to?'
  loves: 'Who have they loved, and how did it end?'
  grudge: 'Who do they resent, and are they right to?'
  old_friend: 'How would their oldest friend describe them?'
  # Inside
  wants: 'What do they want most, and what would they give up for it?'
  fears: 'What are they afraid people will find out?'
  secrets: 'What have they never told anyone?'
  belief: 'What do they believe about the world that the story will test?'
  shame: 'What do they do that they wish they did not?'
  joy: 'What makes them lose track of time?'
  # Under pressure
  temper: 'What makes them lose their temper, and what do they do then?'
  limit: 'What would they never do, and what would make them do it?'
  lies: 'What do they lie about, and to whom?'
  dilemma: 'Given two bad choices, which way do they lean?'
  arc: 'Who are they by the last page?'
---
