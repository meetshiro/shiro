---
template: book
name: 'Fantasy'
description: 'The Hero’s Journey, magic with rules and a cost, factions, and places worth a map.'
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
    title: 'The world and its magic'
    description: 'What magic can do here, and what it costs. The rest of the book leans on it.'
    tip: 'Limits make magic interesting, not powers. Decide what it can never do and what every use costs before the hero first uses it: readers forgive a lot, but not a rule broken to save the plot.'
  - id: hero
    title: 'The hero'
    description: 'Who leaves home, and what they lack that the journey will make them find.'
    tip: 'Give the hero a want they can say out loud and a need they cannot see. The quest answers the first; the inner arc answers the second, usually at the first’s expense.'
  - id: quest
    title: 'The quest'
    description: 'What must be found, reached or stopped, and who stands in the way.'
    tip: 'Make the goal concrete enough to put on a map, and the stakes close enough to hurt. The world in danger is the backdrop; the hero’s home in danger is the story.'
  - id: mentor
    title: 'The mentor'
    description: 'Who gives the hero what they need to go, and what becomes of them.'
    tip: 'A mentor who stays to the end does the hero’s work. Most journeys take the mentor away before the ordeal, so the hero faces it with only what they were taught.'
  - id: shape
    title: 'Points of view and length'
    tip: 'The book comes in parts, one for each act of the journey: home, the world of the quest, the road back. A chapter in the enemy’s camp shows the reader a danger the hero cannot see yet.'
ask:
  - id: rule
    step: world
    type: text
    question: 'What magic can do, and who can use it'
    why: 'It goes on the Magic entry, beside its limits and its cost: the rule the whole book keeps.'
    placeholder: 'Singers can call fire out of anything that has ever burned.'
    into: cast.magic.rule
  - id: price
    step: world
    type: text
    question: 'What it costs'
    placeholder: 'Each song takes a memory, and the singer never knows which.'
    into: cast.magic.costs
  - id: cost
    step: world
    question: 'How dear is the price?'
    why: 'It sets how high the price line climbs on the curve below: what magic has cost by each turn of the book.'
    default: dear
    choices:
      - {
          id: small,
          label: 'A little, every time',
          description: 'Tiredness, a token, a slow toll. Its limits matter more than its cost.',
        }
      - id: dear
        label: 'Dearly'
        description: 'Years, memories, blood. Every use is a choice.'
        beats:
          - {
              id: someone-who-paid,
              name: 'Someone who paid',
              at: 21,
              lane: quest,
              pov: cast.lead,
              text: 'Someone who used magic, and paid for it, shows {{cast.lead}} what the price does to a person.',
              expect: 'The cost of magic seen before the hero first pays it.',
              trap: 'A warning the hero ignores for no reason.',
            }
      - id: everything
        label: 'Everything, in the end'
        description: 'The price comes due, and the hero pays it.'
        beats:
          - {
              id: someone-who-paid,
              name: 'Someone who paid',
              at: 21,
              lane: quest,
              pov: cast.lead,
              text: 'Someone who used magic, and paid for it, shows {{cast.lead}} what the price does to a person.',
              expect: 'The cost of magic seen before the hero first pays it.',
              trap: 'A warning the hero ignores for no reason.',
            }
          - {
              id: the-full-price,
              name: 'The full price',
              at: 92,
              lane: inner,
              pov: cast.lead,
              template: the-price-of-magic,
              answers: { payer: lead },
              promise: true,
              text: '{{cast.lead}} pays what the magic always said it would cost.',
              expect: 'The price the book promised, paid when it costs the most.',
              trap: 'A price waived at the end. The rule was a promise.',
            }
  - id: languages
    step: world
    question: 'Invented languages'
    choices:
      - id: none
        label: 'Not for now'
      - id: some
        label: 'Some of their own'
        extensions: [languages]
  - id: hero
    step: hero
    type: name
    question: 'The hero'
    called: 'the hero'
    placeholder: 'Wren'
    into: cast.lead
  - id: wants
    step: hero
    type: text
    question: 'What they want at the start'
    placeholder: 'To be left alone at the forge.'
    into: cast.lead.wants
  - id: needs
    step: hero
    type: text
    question: 'What they need instead'
    why: 'It is the inner arc’s lane: the change the ordeal forces and the return proves.'
    placeholder: 'To trust someone other than herself.'
    into: cast.lead.needs
  - id: goal
    step: quest
    type: text
    question: 'What must be found, reached or stopped'
    why: 'It goes on the quest note: the goal every chapter moves towards, or away from.'
    placeholder: 'Carry the last ember to the mountain before the long winter puts out every fire.'
    into: note.quest
  - id: enemy
    step: quest
    type: name
    question: 'The enemy'
    called: 'the enemy'
    placeholder: 'The Pale King'
    into: cast.antagonist
  - id: enemy-wants
    step: quest
    type: text
    question: 'What the enemy wants'
    placeholder: 'A world without fire, where nothing changes ever again.'
    into: cast.antagonist.wants
  - id: mentor
    step: mentor
    type: name
    question: 'The mentor'
    called: 'the mentor'
    placeholder: 'Old Maud'
    into: cast.mentor
  - id: gift
    step: mentor
    type: text
    question: 'What they give the hero'
    placeholder: 'The first song, and the warning that comes with it.'
    into: cast.mentor.teaches
  - id: fate
    step: mentor
    question: 'What becomes of the mentor'
    why: 'Losing the mentor is often the hero’s first real loss. It adds the card where it happens.'
    default: falls
    choices:
      - id: falls
        label: 'Falls'
        description: 'Dies, or is taken, before the ordeal.'
        beats:
          - {
              id: mentor-lost,
              name: 'The loss of {{cast.mentor}}',
              at: 44,
              lane: inner,
              pov: cast.lead,
              text: '{{cast.mentor}} is gone, and {{cast.lead}} must go on with only what was taught.',
              expect: 'A loss that leaves the hero alone for the ordeal.',
              trap: 'A death for grief alone. It must take away the help the hero leans on.',
              pivot: 'Let the mentor’s last lesson be the one the hero refused.',
            }
      - id: leaves
        label: 'Leaves'
        description: 'Goes their own way at the threshold; the hero goes on without them.'
        beats:
          - {
              id: mentor-leaves,
              name: 'Without {{cast.mentor}}',
              at: 28,
              lane: inner,
              pov: cast.lead,
              text: '{{cast.mentor}} will go no further, and {{cast.lead}} goes on alone.',
              expect: 'A parting that is a test: the hero must choose to go on.',
              trap: 'A mentor who leaves for no reason of their own.',
            }
      - id: betrays
        label: 'Betrays'
        description: 'Was serving another all along.'
        beats:
          - {
              id: mentor-betrays,
              name: 'The betrayal of {{cast.mentor}}',
              at: 46,
              lane: quest,
              pov: cast.lead,
              promise: true,
              text: '{{cast.mentor}} was serving {{cast.antagonist}}, or a cause of their own, and the quest is sold.',
              expect: 'A betrayal that, looking back, was there in every lesson.',
              trap: 'A betrayal with no sign before it. Plant the doubt early.',
              pivot: 'Let the mentor believe the betrayal saves the hero.',
            }
      - id: stays
        label: 'Stays to the end'
        description: 'Beside the hero at the last, and still not enough.'
  - id: pov
    step: shape
    question: 'Points of view'
    why: 'With the enemy’s point of view the reader sees the danger coming, and reads to see the hero meet it.'
    choices:
      - id: one
        label: 'One'
        description: 'The hero’s, all the way.'
      - id: two
        label: 'Hero and dark lord'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: the-enemy-stirs,
              name: '{{cast.antagonist}} stirs',
              at: 4,
              lane: quest,
              pov: cast.antagonist,
              text: 'Far from the hero’s home, the enemy makes the first move.',
              trap: 'A villain who explains the plan. Show what they do, and what they fear.',
            }
          - {
              id: the-enemy-closes,
              name: '{{cast.antagonist}} closes in',
              at: 40,
              lane: quest,
              pov: cast.antagonist,
              text: 'The enemy learns of the quest, and turns towards it.',
            }
          - {
              id: the-enemy-wins,
              name: 'The victory of {{cast.antagonist}}',
              at: 72,
              lane: quest,
              pov: cast.antagonist,
              text: 'The enemy wins something the hero cannot get back, and believes the war is over.',
            }
      - id: several
        label: 'Several'
        description: 'A company, each with a part of the road.'
---
