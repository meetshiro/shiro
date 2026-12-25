// The Hacker nook: a night at the terminal, in six painted scenes that answer the writing. Each
// scene turns slowly through its palettes over a session, like Still Water's. The colours here are
// artwork, not interface, so they live in this file (the token check leaves it out).

export type TerminalKind = 'rain' | 'phosphor' | 'aisle' | 'neon' | 'mesh' | 'signal'

export interface TerminalPalette {
  /** The ground: top, then bottom. */
  bg: [string, string]
  /** The scene's main light: glyphs, traces, grid lines. */
  ink: string
  /** The brightest light, for what is new: the letter just typed, a packet, a pulse. */
  hot: string
  /** Things far off or asleep. */
  dim: string
  /** A second light the scene answers a goal with. */
  accent: string
}

export interface TerminalScene {
  id: string
  kind: TerminalKind
  seed: number
  palettes: TerminalPalette[]
}

export const HACKER: TerminalScene[] = [
  {
    id: 'glyph-rain',
    kind: 'rain',
    seed: 7,
    palettes: [
      {
        bg: ['#020805', '#000201'],
        ink: '#2fe07a',
        hot: '#e9fff1',
        dim: '#0b4a26',
        accent: '#f6d77a',
      },
      {
        bg: ['#020709', '#000203'],
        ink: '#38d6d0',
        hot: '#effffe',
        dim: '#0b3f45',
        accent: '#ff9bd2',
      },
      {
        bg: ['#05030b', '#010004'],
        ink: '#9b7bff',
        hot: '#f6f0ff',
        dim: '#2b1d5a',
        accent: '#7cffc4',
      },
    ],
  },
  {
    id: 'phosphor',
    kind: 'phosphor',
    seed: 11,
    palettes: [
      {
        bg: ['#0c0702', '#050301'],
        ink: '#ffb547',
        hot: '#fff3d6',
        dim: '#5a3a10',
        accent: '#ffe08a',
      },
      {
        bg: ['#020a04', '#010401'],
        ink: '#5dff8f',
        hot: '#eaffef',
        dim: '#14502a',
        accent: '#d8ff7a',
      },
      {
        bg: ['#05080c', '#020305'],
        ink: '#a9d8ff',
        hot: '#f4fbff',
        dim: '#26425e',
        accent: '#ffd28a',
      },
    ],
  },
  {
    id: 'server-aisle',
    kind: 'aisle',
    seed: 19,
    palettes: [
      {
        bg: ['#03070d', '#010205'],
        ink: '#3fb6ff',
        hot: '#e8f7ff',
        dim: '#0e2438',
        accent: '#47ff9a',
      },
      {
        bg: ['#06040c', '#020105'],
        ink: '#9a7dff',
        hot: '#f3eeff',
        dim: '#211a3a',
        accent: '#ffb35c',
      },
      {
        bg: ['#020a09', '#010303'],
        ink: '#33e6c0',
        hot: '#e9fffa',
        dim: '#0c3330',
        accent: '#ff6f8e',
      },
    ],
  },
  {
    id: 'neon-rain',
    kind: 'neon',
    seed: 23,
    palettes: [
      {
        bg: ['#0b0716', '#020106'],
        ink: '#ff4fb4',
        hot: '#fff0fa',
        dim: '#2a1838',
        accent: '#41e8ff',
      },
      {
        bg: ['#07101a', '#010307'],
        ink: '#3fd8ff',
        hot: '#effbff',
        dim: '#152634',
        accent: '#ffb347',
      },
      {
        bg: ['#120a0a', '#040202'],
        ink: '#ff8a3d',
        hot: '#fff3e6',
        dim: '#33201a',
        accent: '#b07dff',
      },
    ],
  },
  {
    id: 'mesh',
    kind: 'mesh',
    seed: 31,
    palettes: [
      {
        bg: ['#020812', '#000206'],
        ink: '#43c8ff',
        hot: '#eefaff',
        dim: '#0e2a40',
        accent: '#ffcf5a',
      },
      {
        bg: ['#020a06', '#000302'],
        ink: '#4dffa0',
        hot: '#effff5',
        dim: '#0f3a22',
        accent: '#ff7ad1',
      },
      {
        bg: ['#0a0612', '#030106'],
        ink: '#c48bff',
        hot: '#f8f1ff',
        dim: '#2b1a40',
        accent: '#5affea',
      },
    ],
  },
  {
    id: 'signal',
    kind: 'signal',
    seed: 37,
    palettes: [
      {
        bg: ['#030a06', '#010302'],
        ink: '#54ff9c',
        hot: '#f0fff6',
        dim: '#123a24',
        accent: '#fff07a',
      },
      {
        bg: ['#03080b', '#010204'],
        ink: '#4fe3ff',
        hot: '#effcff',
        dim: '#123544',
        accent: '#ff8fcf',
      },
      {
        bg: ['#0b0703', '#030201'],
        ink: '#ffc04d',
        hot: '#fff6e0',
        dim: '#4a3412',
        accent: '#8affd0',
      },
    ],
  },
]
