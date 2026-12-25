---
template: book
name: 'Young adult'
description: 'A teenage lead who wants something the adults will not give, the world they push against, and the first choice that is theirs alone.'
fiction: true
audience: young-adult
structure: save-the-cat
scene_structure: goal-conflict-outcome
target: 70000
start: chapters
# No genre: a young adult book can be a romance, a fantasy or a mystery. What it brings is what
# every one of them needs: a lead the age of its readers, the adults around them, and the moment
# the lead first chooses alone (docs/templates/README.md, “Built-ins”).
subtemplates:
  entries: [young-lead, adult-in-charge, best-friend]
  notes: [premise, adult-world, first-choice]
defaults:
  role:
    lead: young-lead
steps:
  - id: story
    title: 'The story'
    description: 'The book in a line.'
    tip: 'Young readers know when a book talks down to them. Write the line the way the lead would say it.'
  - id: lead
    title: 'The lead'
    description: 'How old they are, and what they want.'
    tip: 'The lead is the age of the readers or a little older. Their want is urgent now: next month is a lifetime away.'
  - id: adults
    title: 'The adult world'
    description: 'Who holds the power over them, and the rule they will break.'
    tip: 'The best adults in these books are right about something. Let the lead be wrong in ways the reader forgives.'
  - id: choice
    title: 'The first choice'
    description: 'The moment they choose for themselves, without asking.'
    tip: 'The adults can help, but the lead must make the choice that ends the book. Nobody saves them at the climax.'
  - id: shape
    title: 'Points of view and length'
    tip: 'First person and close third are the voices these readers expect. Keep the narrator inside the moment, not looking back from adulthood.'
ask:
  - id: premise
    step: story
    type: text
    question: 'The story in a line'
    why: "It goes on the book's premise note: the line to come back to when a chapter loses its way."
    placeholder: 'A sixteen-year-old finds the letters her town was paid to forget, and has one summer to make someone read them.'
    into: note.premise
  - id: lead
    step: lead
    type: name
    question: 'The lead'
    called: 'the lead'
    into: cast.lead
  - id: age
    step: lead
    question: 'How old is the lead?'
    why: 'Readers read up: a lead of fifteen is read from twelve. It sets the length the book aims for.'
    default: middle
    choices:
      - id: younger
        label: 'Thirteen or fourteen'
        description: 'Younger YA: first freedoms, family still close.'
        target: 55000
      - id: middle
        label: 'Fifteen or sixteen'
        description: 'The heart of YA: friends, firsts, and rules that no longer fit.'
        target: 70000
      - id: older
        label: 'Seventeen or eighteen'
        description: 'Upper YA: leaving home is in sight, and so is the adult world.'
        target: 80000
  - id: wants
    step: lead
    type: text
    question: 'What they want'
    placeholder: 'To leave for the city school, with or without a signature.'
    into: cast.lead.wants
  - id: power
    step: adults
    question: 'Who holds the power over them?'
    why: 'It adds the adult in charge to the cast, with questions about what they want for the lead.'
    default: family
    choices:
      - id: family
        label: 'Family'
        description: 'A parent, a guardian, a household with its rules.'
        cast:
          - { name: 'A parent', template: adult-in-charge, slot: cast.adult }
      - id: school
        label: 'School'
        description: 'Teachers, a coach, a place that grades them.'
        cast:
          - { name: 'A teacher', template: adult-in-charge, slot: cast.adult }
      - id: community
        label: 'A community'
        description: 'A town, a faith, a team: everyone knows them.'
        cast:
          - { name: 'An elder', template: adult-in-charge, slot: cast.adult }
      - id: society
        label: 'The whole society'
        description: 'A state, a system, a world built to keep them in line.'
        cast:
          - { name: 'Those in power', template: adult-in-charge, slot: cast.adult }
  - id: rule
    step: adults
    type: text
    question: 'The rule they break first'
    placeholder: 'Never go past the old quarry after dark.'
    into: note.adult-world
  - id: choice
    step: choice
    type: text
    question: 'The first choice that is theirs alone'
    why: 'It goes on the first choice note, to place in the book once the outline is there.'
    placeholder: 'To hand the letters to the paper, not to the family.'
    into: note.first-choice
  - id: pov
    step: shape
    question: 'Points of view'
    default: one
    choices:
      - id: one
        label: 'One narrator'
      - id: two
        label: 'Two narrators, taking turns'
        cast:
          - { name: 'Second narrator', template: young-lead, role: lead, slot: cast.lead-2 }
        pov: [cast.lead, cast.lead-2]
      - id: several
        label: 'Several'
---
