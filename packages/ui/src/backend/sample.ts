// The sample project shown in the browser build: the opening of "Salt and Silence", book 2 of
// The Tide Keepers, from the app screens canvas.

// Front matter per scene, as on the Board canvas: label, POV and cast, place and story time.
const META: Record<string, string> = {
  SAMPLE0101:
    'label: Main plot\npov: "[[Mara]]"\nlocation: "[[Île Basse]]"\nstory_time: Day 1, dawn\n',
  SAMPLE0102:
    'label: Subplot\npov: "[[Mara]]"\ncast: ["[[Rousse]]"]\nlocation: "[[The ferry]]"\nstory_time: Day 1, morning\n',
  SAMPLE0201:
    'label: Backstory\npov: "[[Rousse]]"\nmentioned: ["[[Mara]]"]\nlocation: "[[Wheelhouse]]"\nstory_time: Day 1, noon\n',
  SAMPLE0202:
    'label: Main plot\npov: "[[Mara]]"\ncast: ["[[Rousse]]"]\nlocation: "[[Open water]]"\nstory_time: Day 2, night\n',
  SAMPLE0203:
    'label: Subplot\npov: "[[Mara]]"\nmentioned: ["[[Joss]]"]\nlocation: "[[Cabin]]"\nstory_time: Day 2, night\n',
  SAMPLE0301:
    'label: Main plot\npov: "[[Mara]]"\ncast: ["[[Joss]]"]\nmentioned: ["[[Rousse]]"]\nlocation: "[[The Harbour]]"\nstory_time: Day 3, dusk\n',
  SAMPLE0302:
    'label: Backstory\npov: "[[Joss]]"\ncast: ["[[Mara]]"]\nlocation: "[[Lantern Inn]]"\nstory_time: Day 3, night\n',
  SAMPLE0303:
    'pov: "[[Mara]]"\ncast: ["[[Joss]]"]\nlocation: "[[The flats]]"\nstory_time: Day 4, before dawn\nbeats: ["They leave the inn in the dark", "The flats under the lamp", "The tide turns behind them"]\n',
  SAMPLE0401: 'pov: "[[Mara]]"\nlocation: "[[South beach]]"\nstory_time: Day 4\n',
}

const scene = (id: string, synopsis: string, body: string, extra = '') =>
  `---\nid: ${id}\ntype: scene\nstatus: ${body.trim() ? 'First draft' : 'To do'}\nsynopsis: ${JSON.stringify(synopsis)}\n${META[id] ?? extra}---\n\n${body.trim()}\n`

function iso(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Twelve days of writing ending yesterday, so the sample shows a streak. */
function recentDays(
  now: Date,
): Record<string, { added: number; removed: number; ai?: number; hours: number[] }> {
  const out: Record<string, { added: number; removed: number; ai?: number; hours: number[] }> = {}
  for (let i = 12; i >= 1; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const added = 400 + ((i * 137) % 700)
    const ai = i % 3 === 1 ? 40 + ((i * 29) % 90) : 0
    // Mornings on weekdays, later on weekends, and a little at night.
    const hours = Array<number>(24).fill(0)
    const weekend = d.getDay() === 0 || d.getDay() === 6
    const morning = Math.round((added - ai) * 0.7)
    hours[weekend ? 11 : 8 + (i % 2)] = morning
    hours[21] = added - ai - morning
    out[iso(d)] = {
      added,
      removed: (i * 53) % 120,
      ...(ai ? { ai } : {}),
      hours,
    }
  }
  return out
}

export function sampleVault(now = new Date()): Record<string, string> {
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  yesterday.setHours(23, 40, 0, 0)
  const deadline = new Date(now)
  deadline.setMonth(now.getMonth() + 11)
  return {
    '.shiro/cache/summary.json': `${JSON.stringify({
      words: 256,
      updatedAt: yesterday.toISOString(),
      last: {
        id: 'SAMPLE0301',
        scene: 'The Harbour',
        chapter: 'Chapter 3',
        line: 'He held the coat out to her instead, and after a moment she took it.',
      },
    })}\n`,
    '.shiro/stats/days.json': `${JSON.stringify(recentDays(now))}\n`,
    '.shiro/project.json': `${JSON.stringify(
      {
        id: '01JSAMPLESALTANDSILENCE0001',
        title: 'Salt and Silence',
        format: 'prose',
        fiction: true,
        genre: null,
        shape: 'book',
        extensions: ['people', 'places', 'timeline', 'lore', 'secrets', 'languages', 'diagrams'],
        language: 'en',
        spelling: 'en-GB',
        schema: 1,
        prefixes: true,
        cast: [
          { entry: 'Mara Vey', role: 'lead' },
          { entry: 'Joss Tamberlane', role: 'lead' },
          { entry: 'Rousse', role: 'supporting' },
          { entry: 'Harbour master', role: 'new' },
          { entry: 'Elin Vey', role: 'mentioned' },
        ],
        goals: { target: 85000, deadline: iso(deadline) },
        createdAt: '2026-09-01T09:00:00.000Z',
      },
      null,
      2,
    )}\n`,
    'Manuscript/01 Chapter 1/01 Salt Flats.md': scene(
      'SAMPLE0101',
      'Mara leaves the island for the first time.',
      `The flats ran white to the edge of the world, and the wind carried salt into everything: her collar, her teeth, the creases of the letter in her pocket.

Rousse raised one hand from the wheel when he saw her, the way you'd wave at weather.`,
    ),
    'Manuscript/01 Chapter 1/02 The Ferry.md': scene(
      'SAMPLE0102',
      'Rousse waves her off from the wheelhouse.',
      `The ferry smelled of tar and wet rope. Rousse kept his eyes on the channel markers and answered every question with the weather.`,
    ),
    'Manuscript/02 Chapter 2/01 Rousse.md': scene(
      'SAMPLE0201',
      'The captain’s side of the story.',
      `He had seen the lights go out one by one.`,
    ),
    'Manuscript/02 Chapter 2/02 Night Crossing.md': scene(
      'SAMPLE0202',
      'Storm on the water; the letter goes overboard.',
      `There was no moon. The water was a sound more than a thing, and Mara held the rail with both hands until the lamps of Port Laurent came up out of the black.`,
    ),
    'Manuscript/02 Chapter 2/03 The Letter.md': scene(
      'SAMPLE0203',
      'What it said, as far as Mara remembers.',
      `The handwriting was her mother's.`,
    ),
    'Manuscript/03 Chapter 3/01 The Harbour.md': scene(
      'SAMPLE0301',
      'The ferry is gone. Joss is waiting.',
      `Mara reached the harbour as the storm broke. Rain came in sideways off the water, and the lamps along the quay swung on their chains like something trying to get loose.

She ran the length of the pier. She looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.

Behind her, the door of the Lantern Inn banged open. Joss stood in the light with his coat over one arm, as if he had known all along that she would come back to this exact spot.

“You’re late,” he said.

“The ferry left early.” She was still out of breath. “You knew it would.”

He didn’t answer. He held the coat out to her instead, and after a moment she took it.`,
    ),
    'Manuscript/03 Chapter 3/02 What Joss Kept.md': scene(
      'SAMPLE0302',
      'Why he never sent the letter.',
      `Inside the box were her father's charts, folded small.`,
    ),
    'Manuscript/03 Chapter 3/03 Low Tide.md': scene(
      'SAMPLE0303',
      'They cross the flats on foot before dawn.',
      '',
    ),
    'Manuscript/04 Chapter 4/01 The Wreck.md': scene(
      'SAMPLE0401',
      'Her mother’s boat, upside down in the sand.',
      '',
    ),
    'Notes/Ideas.md': `Joss reads the letter aloud.\n`,
  }
}
