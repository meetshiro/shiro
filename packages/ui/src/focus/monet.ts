import footbridge from '../assets/focus/monet/footbridge.webp?url'
import lilies from '../assets/focus/monet/lilies.webp?url'
import seine from '../assets/focus/monet/seine.webp?url'
import poppies from '../assets/focus/monet/poppies.webp?url'
import stacksThaw from '../assets/focus/monet/stacks-thaw.webp?url'
import stacksSnow from '../assets/focus/monet/stacks-snow.webp?url'
import stacksSunset from '../assets/focus/monet/stacks-sunset.webp?url'
import stacksSummer from '../assets/focus/monet/stacks-summer.webp?url'
import parliament from '../assets/focus/monet/parliament.webp?url'
import lazare from '../assets/focus/monet/lazare.webp?url'

// The Monet nook: seven paintings by Claude Monet (1840–1926), in the public domain, taken from the
// museums' own open-access files and brought gently to life by the Monet painter (monetPainter.ts).
// The pictures ship inside the app (assets/focus/monet, WebP), downloaded once from each museum's
// IIIF image server at the size it serves openly (studio/monet/paintings.py), so the nook never
// depends on a museum being reachable.
// Each scene says where its painting comes from, which parts of it are water, air or leaves (the
// masks the painter moves), and what lives on top of it. The colours are artwork (the token check
// leaves them out).

/** A painting in a museum's open-access collection. */
export interface Artwork {
  title: { en: string; fr: string; de: string; es: string; hi: string; ja: string }
  date: string
  museum: 'aic' | 'nga'
  /** The museum's own id for the work: its page and, for Chicago, its API record. */
  id: string
  /** The museum's IIIF image id the picture was taken from. */
  image: string
  /** The picture, as it ships in the app. */
  file: string
  /** What lives over this painting of a series, when it is not what the scene says. */
  particles?: Particles
}

/**
 * A soft region of the painting, in its own 0..1 coordinates: water shivers and takes the ripples,
 * air (mist, fog, steam, sky) breathes and drifts, leaves (grass, reeds, trees) sway in a gust.
 */
export interface Region {
  k: 'water' | 'air' | 'leaf'
  p: [number, number][]
  /** How strongly, 0 to 1. */
  a?: number
  /**
   * The painting's own tones narrow the region: it holds where the paint is darker than the first
   * and moves fully where it is lighter than the second (the other way round when the first is
   * the higher). So steam drifts and the locomotive under it stays put; trees sway and the sky
   * between them does not.
   */
  tone?: [number, number]
}

export type Particles = 'none' | 'motes' | 'petals' | 'snow'

export interface MonetScene {
  id: string
  /** One painting, or a series the scene turns through over a session. */
  works: Artwork[]
  regions: Region[]
  /** Where the eye rests, in the painting's coordinates: the crop stays around it. */
  focus: [number, number]
  /** The box the typing drops its rings in, for scenes with water. */
  drops?: [number, number, number, number]
  /** How much light catches on the water. */
  glint?: number
  /**
   * How flat the water lies to the eye, 0 to 1: a ring on it is that much less tall than wide
   * (1 looks straight down on it).
   */
  tilt?: number
  /** Where the air goes, in shares of the painting a second: mist slides, steam climbs. */
  wind?: [number, number]
  particles: Particles
  /** What is heard at a goal or a sprint's end: a burst of birdsong, a far bell, a whistle. */
  cheer?: 'birds' | 'toll' | 'whistle'
  /** A colour from the painting, for the dab of paint a letter lands as. */
  dab: string
  /** The two colours shown while the painting downloads, top and bottom. */
  ground: [string, string]
}

export const AIC_IIIF = 'https://www.artic.edu/iiif/2'
export const NGA_IIIF = 'https://api.nga.gov/iiif'

/** The work's page at its museum, for the credit. */
export function workPage(w: Artwork): string {
  return w.museum === 'aic'
    ? `https://www.artic.edu/artworks/${w.id}`
    : `https://www.nga.gov/collection/art-object-page.${w.id}.html`
}

/** The painter's name as each language writes it. */
export const PAINTER: Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', string> = {
  en: 'Claude Monet',
  fr: 'Claude Monet',
  de: 'Claude Monet',
  es: 'Claude Monet',
  hi: 'क्लॉड मोने',
  ja: 'クロード・モネ',
}
/** The line under a painting's title on its plate: the painter and the year. */
export const painterLine = (date: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  lang === 'ja' ? `${PAINTER.ja}、${date}年` : `${PAINTER[lang]}, ${date}`

export const MUSEUM_NAME: Record<
  Artwork['museum'],
  { en: string; fr: string; de: string; es: string; hi: string; ja: string }
> = {
  aic: {
    en: 'Art Institute of Chicago',
    fr: 'Art Institute of Chicago',
    de: 'Art Institute of Chicago',
    es: 'Art Institute of Chicago',
    hi: 'आर्ट इंस्टिट्यूट ऑफ़ शिकागो',
    ja: 'シカゴ美術館',
  },
  nga: {
    en: 'National Gallery of Art, Washington',
    fr: 'National Gallery of Art, Washington',
    de: 'National Gallery of Art, Washington',
    es: 'National Gallery of Art, Washington',
    hi: 'नेशनल गैलरी ऑफ़ आर्ट, वॉशिंगटन',
    ja: 'ワシントン・ナショナル・ギャラリー',
  },
}

const all: Region['p'] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
]

export const MONET: MonetScene[] = [
  {
    id: 'footbridge',
    works: [
      {
        title: {
          en: 'The Japanese Footbridge',
          fr: 'Le Pont japonais',
          de: 'Die japanische Brücke',
          es: 'El puente japonés',
          hi: 'जापानी पुल',
          ja: '日本の橋',
        },
        date: '1899',
        museum: 'nga',
        id: '74796',
        image: '0b9cefb5-1ee4-401a-8154-8d4039191a28',
        file: footbridge,
      },
    ],
    regions: [
      {
        k: 'water',
        p: [
          [0, 0.4],
          [1, 0.4],
          [1, 1],
          [0, 1],
        ],
      },
      {
        k: 'leaf',
        p: [
          [0, 0.3],
          [0.13, 0.3],
          [0.11, 0.8],
          [0, 0.8],
        ],
      },
      {
        k: 'leaf',
        p: [
          [0.86, 0.32],
          [1, 0.3],
          [1, 0.62],
          [0.9, 0.62],
        ],
      },
      {
        k: 'leaf',
        a: 0.8,
        p: [
          [0.16, 0.32],
          [0.4, 0.27],
          [0.6, 0.27],
          [0.85, 0.33],
          [0.85, 0.4],
          [0.16, 0.4],
        ],
      },
    ],
    focus: [0.5, 0.44],
    drops: [0.1, 0.52, 0.9, 0.9],
    glint: 0.7,
    tilt: 0.4,
    particles: 'motes',
    cheer: 'birds',
    dab: '#c46a8a',
    ground: ['#6f8f55', '#4f6f63'],
  },
  {
    id: 'lilies',
    works: [
      {
        title: {
          en: 'Water Lilies',
          fr: 'Nymphéas',
          de: 'Seerosen',
          es: 'Nenúfares',
          hi: 'कुमुदिनियाँ',
          ja: '睡蓮',
        },
        date: '1906',
        museum: 'aic',
        id: '16568',
        image: '3c27b499-af56-f0d5-93b5-a7f2f1ad5813',
        file: lilies,
      },
    ],
    regions: [
      { k: 'water', p: all },
      { k: 'air', p: all, a: 0.25 },
    ],
    focus: [0.5, 0.5],
    drops: [0.1, 0.1, 0.9, 0.9],
    glint: 0.9,
    tilt: 0.62,
    wind: [0.0022, 0.0006],
    particles: 'none',
    dab: '#d9738a',
    ground: ['#8fa6b8', '#5e7f8c'],
  },
  {
    id: 'seine',
    works: [
      {
        title: {
          en: 'Branch of the Seine near Giverny (Mist)',
          fr: 'Bras de Seine près de Giverny (brume)',
          de: 'Seinearm bei Giverny (Nebel)',
          es: 'Brazo del Sena cerca de Giverny (niebla)',
          hi: 'जिवर्नी के पास सेन नदी की एक शाखा (धुंध)',
          ja: 'ジヴェルニー近くのセーヌ川の支流（霧）',
        },
        date: '1897',
        museum: 'aic',
        id: '16564',
        image: '838d8c33-a3b4-68ea-587b-87ceec2011af',
        file: seine,
      },
    ],
    regions: [
      {
        k: 'air',
        p: [
          [0, 0],
          [1, 0],
          [1, 0.55],
          [0, 0.55],
        ],
      },
      {
        k: 'water',
        p: [
          [0, 0.5],
          [1, 0.5],
          [1, 1],
          [0, 1],
        ],
      },
      {
        k: 'air',
        a: 0.4,
        p: [
          [0, 0.5],
          [1, 0.5],
          [1, 1],
          [0, 1],
        ],
      },
    ],
    focus: [0.5, 0.5],
    drops: [0.1, 0.6, 0.9, 0.95],
    glint: 0.35,
    tilt: 0.3,
    wind: [0.0034, -0.0006],
    particles: 'none',
    dab: '#8f86c4',
    ground: ['#b9b3d6', '#8d8fb8'],
  },
  {
    id: 'poppies',
    works: [
      {
        title: {
          en: 'Poppy Field (Giverny)',
          fr: 'Champ de coquelicots (Giverny)',
          de: 'Mohnfeld (Giverny)',
          es: 'Campo de amapolas (Giverny)',
          hi: 'पोस्त का खेत (जिवर्नी)',
          ja: 'ひなげし畑（ジヴェルニー）',
        },
        date: '1890–91',
        museum: 'aic',
        id: '4783',
        image: 'db94c894-a24c-c2e0-9db9-0506567a0152',
        file: poppies,
      },
    ],
    regions: [
      {
        k: 'leaf',
        p: [
          [0, 0.56],
          [1, 0.56],
          [1, 1],
          [0, 1],
        ],
      },
      {
        k: 'leaf',
        a: 0.6,
        tone: [0.56, 0.4],
        p: [
          [0, 0.1],
          [1, 0.1],
          [1, 0.6],
          [0, 0.6],
        ],
      },
      {
        k: 'air',
        a: 0.8,
        tone: [0.44, 0.58],
        p: [
          [0, 0],
          [1, 0],
          [1, 0.5],
          [0, 0.5],
        ],
      },
    ],
    focus: [0.5, 0.6],
    glint: 0,
    wind: [0.003, 0],
    particles: 'petals',
    cheer: 'birds',
    dab: '#d2543c',
    ground: ['#b7c4c8', '#7f9a5c'],
  },
  {
    id: 'stacks',
    works: [
      {
        title: {
          en: 'Stack of Wheat (Thaw, Sunset)',
          fr: 'Meule (dégel, soleil couchant)',
          de: 'Heuschober (Tauwetter, Sonnenuntergang)',
          es: 'Almiar (deshielo, puesta de sol)',
          hi: 'गेहूँ का ढेर (पिघलती बर्फ़, सूर्यास्त)',
          ja: '積みわら（雪解け、日没）',
        },
        date: '1890–91',
        museum: 'aic',
        id: '100191',
        image: '8bd40b36-43ea-8b02-d76a-b325962b86db',
        file: stacksThaw,
      },
      {
        title: {
          en: 'Stack of Wheat (Snow Effect, Overcast Day)',
          fr: 'Meule (effet de neige, temps couvert)',
          de: 'Heuschober (Schnee, bedeckter Tag)',
          es: 'Almiar (efecto de nieve, día nublado)',
          hi: 'गेहूँ का ढेर (बर्फ़ का असर, बादलों भरा दिन)',
          ja: '積みわら（雪の効果、曇りの日）',
        },
        date: '1890–91',
        museum: 'aic',
        id: '16560',
        image: 'db36f74f-47d9-ad08-cdf9-b4b436e6d18c',
        file: stacksSnow,
        particles: 'snow',
      },
      {
        title: {
          en: 'Stacks of Wheat (Sunset, Snow Effect)',
          fr: 'Meules (soleil couchant, effet de neige)',
          de: 'Heuschober (Sonnenuntergang, Schnee)',
          es: 'Almiares (puesta de sol, efecto de nieve)',
          hi: 'गेहूँ के ढेर (सूर्यास्त, बर्फ़ का असर)',
          ja: '積みわら（日没、雪の効果）',
        },
        date: '1890–91',
        museum: 'aic',
        id: '81545',
        image: 'be0d3e50-a600-6f33-ea8f-16a34d892442',
        file: stacksSunset,
      },
      {
        title: {
          en: 'Stacks of Wheat (End of Summer)',
          fr: 'Meules (fin de l’été)',
          de: 'Heuschober (Ende des Sommers)',
          es: 'Almiares (final del verano)',
          hi: 'गेहूँ के ढेर (गर्मियों का अंत)',
          ja: '積みわら（夏の終わり）',
        },
        date: '1890–91',
        museum: 'aic',
        id: '64818',
        image: 'a38e2828-ec6f-ece1-a30f-70243449197b',
        file: stacksSummer,
        particles: 'motes',
      },
    ],
    regions: [
      {
        k: 'air',
        p: [
          [0, 0],
          [1, 0],
          [1, 0.3],
          [0, 0.3],
        ],
      },
      {
        k: 'air',
        a: 0.35,
        p: [
          [0, 0.7],
          [1, 0.7],
          [1, 1],
          [0, 1],
        ],
      },
    ],
    focus: [0.45, 0.55],
    glint: 0,
    wind: [0.0026, 0],
    particles: 'none',
    cheer: 'birds',
    dab: '#c0643a',
    ground: ['#d8c3b0', '#b58a77'],
  },
  {
    id: 'parliament',
    works: [
      {
        title: {
          en: 'Houses of Parliament, London',
          fr: 'Le Parlement de Londres',
          de: 'Das Parlament in London',
          es: 'El Parlamento de Londres',
          hi: 'लंदन का संसद भवन',
          ja: 'ロンドンの国会議事堂',
        },
        date: '1900–01',
        museum: 'aic',
        id: '16584',
        image: '03930df3-1e6c-eeca-8660-c0b22ca477ff',
        file: parliament,
      },
    ],
    regions: [
      {
        k: 'air',
        p: [
          [0, 0],
          [1, 0],
          [1, 0.62],
          [0, 0.62],
        ],
      },
      {
        k: 'water',
        p: [
          [0, 0.6],
          [1, 0.6],
          [1, 1],
          [0, 1],
        ],
      },
      {
        k: 'air',
        a: 0.3,
        p: [
          [0, 0.6],
          [1, 0.6],
          [1, 1],
          [0, 1],
        ],
      },
    ],
    focus: [0.5, 0.45],
    drops: [0.1, 0.68, 0.9, 0.95],
    glint: 1,
    tilt: 0.26,
    wind: [0.0032, 0.0002],
    particles: 'none',
    cheer: 'toll',
    dab: '#d98a4e',
    ground: ['#a9bdd0', '#7f98b4'],
  },
  {
    id: 'lazare',
    works: [
      {
        title: {
          en: 'Arrival of the Normandy Train, Gare Saint-Lazare',
          fr: 'Arrivée du train de Normandie, gare Saint-Lazare',
          de: 'Ankunft des Zuges aus der Normandie, Gare Saint-Lazare',
          es: 'Llegada del tren de Normandía, estación Saint-Lazare',
          hi: 'नॉर्मंडी ट्रेन का आगमन, सें-लाज़ार स्टेशन',
          ja: 'サン＝ラザール駅、ノルマンディー線の列車の到着',
        },
        date: '1877',
        museum: 'aic',
        id: '16571',
        image: '0f1cc0e0-e42e-be16-3f71-2022da38cb93',
        file: lazare,
      },
    ],
    regions: [
      {
        k: 'air',
        tone: [0.42, 0.62],
        p: [
          [0, 0.16],
          [1, 0.12],
          [1, 0.62],
          [0, 0.66],
        ],
      },
      {
        k: 'air',
        tone: [0.38, 0.56],
        p: [
          [0.3, 0],
          [0.85, 0],
          [0.85, 0.24],
          [0.3, 0.24],
        ],
      },
    ],
    focus: [0.55, 0.45],
    glint: 0,
    wind: [0.0016, -0.0036],
    particles: 'none',
    cheer: 'whistle',
    dab: '#6d8fa8',
    ground: ['#8ea2a8', '#4f6460'],
  },
]

/** How long each painting of a series holds before the next one comes through, in seconds. */
export const SERIES_HOLD = 10 * 60
/** How long one painting takes to give way to the next. */
export const SERIES_FADE = 150
