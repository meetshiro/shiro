import type { PondScene } from './pond'

// Still Water (Eau dormante): a grey heron at the edge of a pond, from first light to evening.
// Each scene turns slowly through its palettes over a session; one quiet detail sets it apart.

export const STILL_WATER: PondScene[] = [
  {
    id: 'morning-mist',
    heron: 'stand',
    seed: 3,
    layers: ['sun', 'mist', 'reeds'],
    palettes: [
      {
        sky: ['#d3dbe0', '#e2e5e5', '#ecebe5'],
        far: '#93a1a9',
        water: ['#cfd6d8', '#aab7bd'],
        ink: '#283034',
        glow: '#fff4e2',
      },
      {
        sky: ['#d9d4de', '#e9dfde', '#f2e6da'],
        far: '#a59ba8',
        water: ['#dad1d3', '#b6adb7'],
        ink: '#2e2930',
        glow: '#ffe6d0',
      },
      {
        sky: ['#dfe0d4', '#ede6d2', '#f5ecd3'],
        far: '#a6a491',
        water: ['#dcd7c3', '#bbb7a0'],
        ink: '#2d2d26',
        glow: '#fff0c8',
      },
    ],
  },
  {
    id: 'reeds',
    heron: 'hunt',
    seed: 8,
    layers: ['reeds', 'sun'],
    palettes: [
      {
        sky: ['#d6e2de', '#e2eadc', '#edf0d8'],
        far: '#8fa592',
        water: ['#c6d4c4', '#a2b6a2'],
        ink: '#232e27',
        glow: '#fffbe4',
      },
      {
        sky: ['#e2e4cf', '#ece9cf', '#f4eecb'],
        far: '#a3a683',
        water: ['#d4d4b6', '#b1b38f'],
        ink: '#2b2d20',
        glow: '#fff2c6',
      },
      {
        sky: ['#d2e0df', '#dde9e2', '#e8efdf'],
        far: '#89a29d',
        water: ['#bdd0ca', '#99b2ac'],
        ink: '#1f2e28',
        glow: '#f2fbf0',
      },
    ],
  },
  {
    id: 'rain',
    heron: 'rest',
    seed: 13,
    layers: ['rain'],
    palettes: [
      {
        sky: ['#b2bdc7', '#c4ccd3', '#d0d6d9'],
        far: '#8592a0',
        water: ['#b0bcc5', '#8a99a5'],
        ink: '#1d242b',
        glow: '#e7edf2',
      },
      {
        sky: ['#bbb8c7', '#cac6d2', '#d5d2d8'],
        far: '#8f8a9f',
        water: ['#b7b2c1', '#938e9d'],
        ink: '#23212a',
        glow: '#eee9f1',
      },
      {
        sky: ['#b0c1c2', '#c1cfcc', '#cdd8d3'],
        far: '#829999',
        water: ['#a9bcba', '#869d9c'],
        ink: '#1b2626',
        glow: '#e7f1ed',
      },
    ],
  },
  {
    id: 'lotus',
    heron: 'hunt',
    seed: 21,
    layers: ['lotus', 'koi', 'sun'],
    palettes: [
      {
        sky: ['#dce8e2', '#e7efe6', '#f0f3e6'],
        far: '#9bb2a5',
        water: ['#c8d9cf', '#a2bcae'],
        ink: '#233028',
        glow: '#fffbec',
      },
      {
        sky: ['#e8dcdd', '#f0e6e2', '#f6ede4'],
        far: '#b3a3a6',
        water: ['#d8cccd', '#b9aaad'],
        ink: '#30282a',
        glow: '#ffeee4',
      },
      {
        sky: ['#e2e6d6', '#ecedda', '#f3f1de'],
        far: '#a5ad97',
        water: ['#cfd6c3', '#abb59f'],
        ink: '#292e26',
        glow: '#fffbe2',
      },
    ],
  },
  {
    id: 'first-snow',
    heron: 'stand',
    seed: 34,
    layers: ['pines', 'snow'],
    palettes: [
      {
        sky: ['#d8dfe8', '#e6ebf0', '#f0f2f4'],
        far: '#9eabb8',
        water: ['#8996a3', '#58646f'],
        ink: '#1b2128',
        glow: '#ffffff',
      },
      {
        sky: ['#dddae6', '#e9e7ee', '#f2f1f4'],
        far: '#a5a1b3',
        water: ['#8f8a9c', '#605a6e'],
        ink: '#201e28',
        glow: '#ffffff',
      },
      {
        sky: ['#dfe2de', '#eaece7', '#f3f3ee'],
        far: '#a3aaa3',
        water: ['#8d9690', '#5d6660'],
        ink: '#1e2320',
        glow: '#ffffff',
      },
    ],
  },
  {
    id: 'moon',
    heron: 'rest',
    seed: 55,
    night: true,
    layers: ['moon', 'stars', 'reeds', 'fireflies', 'mist'],
    palettes: [
      {
        sky: ['#0d162c', '#1b2846', '#2b3b5a'],
        far: '#18243c',
        water: ['#1a2741', '#0b1325'],
        ink: '#04070d',
        glow: '#f2eedb',
      },
      {
        sky: ['#13132d', '#232343', '#383454'],
        far: '#1c1b34',
        water: ['#1f1e3c', '#0d0c21'],
        ink: '#05050c',
        glow: '#f1e9d4',
      },
      {
        sky: ['#0a1b25', '#15323e', '#244853'],
        far: '#122932',
        water: ['#132f39', '#07191f'],
        ink: '#030a0d',
        glow: '#e8f0e4',
      },
    ],
  },
  {
    id: 'evening-crossing',
    heron: 'stand',
    seed: 89,
    layers: ['sun', 'clouds', 'flock'],
    palettes: [
      {
        sky: ['#c3c8de', '#e7c6bf', '#f6d4b2'],
        far: '#9a8797',
        water: ['#d6b6ae', '#9b8c9d'],
        ink: '#2a222e',
        glow: '#ffd7a4',
      },
      {
        sky: ['#aeb0cf', '#d9afba', '#efc0b0'],
        far: '#827693',
        water: ['#c6a2b0', '#807995'],
        ink: '#24202d',
        glow: '#ffc49c',
      },
      {
        sky: ['#868cb5', '#b1a6c3', '#d5b4bf'],
        far: '#616585',
        water: ['#a493ab', '#5c5f80'],
        ink: '#181a29',
        glow: '#f4cfbc',
      },
    ],
  },
]

/**
 * The pond for the time of year (northern seasons), painted behind the ways into an account and at
 * the top of Home, so both show the same water: first snow in winter, rain in spring, lotus in
 * summer, the geese crossing in autumn.
 */
export function seasonScene(date = new Date()): string {
  const m = date.getMonth()
  if (m === 11 || m <= 1) return 'first-snow'
  if (m <= 4) return 'rain'
  if (m <= 7) return 'lotus'
  return 'evening-crossing'
}
