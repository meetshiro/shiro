import firstLight from '../assets/focus/first-light.mp3?url'
import type { Ambience } from './audio'
import type { Collection, CollectionTrack } from './collection'
import { PUBLISHED } from './music'
import { STILL_WATER } from './stillWater'
import { HACKER } from './hacker'
import { SYNTHWAVE } from './synthwave'
import { MONET, MUSEUM_NAME, PAINTER } from './monet'
import { MIST } from './mist'
import { FAR_WATERS_SCENES, type WatersWorldId } from './farWaters'
import { AFTER_HOURS } from './afterHours'
import { LIVE_PREFIX } from './synth'

// The collections that ship with Shiro. Still Water is the heron's pond; My space is the writer's
// own: a picture, video or animated page they bring, Shiro's default key sounds and music.

/** Each published track's loop, loudness, scale and chords, by its path (studio/publish.py). */
const published = (path: string) => {
  const t = PUBLISHED[path]
  return t ? { loop: t.loop, lufs: t.lufs, scale: t.scale, chords: t.chords } : {}
}

/** The music that ships inside the app, so focus has music before anything is downloaded. */
export const FIRST_LIGHT: CollectionTrack = {
  id: 'first-light',
  title: {
    en: 'First light',
    fr: 'Premières lueurs',
    de: 'Erstes Licht',
    es: 'Primera luz',
    hi: 'पहली किरण',
    ja: '夜明けの光',
  },
  file: firstLight,
  loop: [0, 274],
  lufs: -21,
  scale: 'D major pentatonic',
  ...published('still-water/first-light.mp3'),
}

/** Still Water's other tracks, downloaded from Shiro's mirror the first time each plays. */
const STILL_WATER_TRACKS: Record<
  string,
  { en: string; fr: string; de: string; es: string; hi: string; ja: string }
> = {
  'green-reeds': {
    en: 'Green reeds',
    fr: 'Roseaux verts',
    de: 'Grünes Schilf',
    es: 'Juncos verdes',
    hi: 'हरे सरकंडे',
    ja: '青い葦',
  },
  'rain-on-the-pond': {
    en: 'Rain on the pond',
    fr: 'Pluie sur l’étang',
    de: 'Regen auf dem Teich',
    es: 'Lluvia sobre el estanque',
    hi: 'तालाब पर बारिश',
    ja: '池に降る雨',
  },
  lotus: { en: 'Lotus', fr: 'Lotus', de: 'Lotus', es: 'Loto', hi: 'कमल', ja: '蓮' },
  'first-snow': {
    en: 'First snow',
    fr: 'Première neige',
    de: 'Erster Schnee',
    es: 'Primera nieve',
    hi: 'पहली बर्फ़',
    ja: '初雪',
  },
  'moon-on-water': {
    en: 'Moon on water',
    fr: 'Lune sur l’eau',
    de: 'Mond auf dem Wasser',
    es: 'Luna sobre el agua',
    hi: 'पानी पर चाँद',
    ja: '水面の月',
  },
  'evening-crossing': {
    en: 'Evening crossing',
    fr: 'Passage du soir',
    de: 'Abendflug',
    es: 'Travesía del atardecer',
    hi: 'शाम की उड़ान',
    ja: '夕暮れの渡り',
  },
}
export const DOWNLOADED: Record<string, CollectionTrack> = Object.fromEntries(
  Object.entries(STILL_WATER_TRACKS).map(([id, title]) => {
    const path = `still-water/${id}.mp3`
    return [id, { id, title, file: path, ...published(path) }]
  }),
)

/** The track each scene plays until the writer picks another. */
export const SCENE_TRACK: Record<string, string> = {
  'morning-mist': 'first-light',
  reeds: 'green-reeds',
  rain: 'rain-on-the-pond',
  lotus: 'lotus',
  'first-snow': 'first-snow',
  moon: 'moon-on-water',
  'evening-crossing': 'evening-crossing',
}

const POND_NAMES: Record<
  string,
  {
    en: string
    fr: string
    de: string
    es: string
    hi: string
    ja: string
    den: string
    dfr: string
    dde: string
    des: string
    dhi: string
    dja: string
  }
> = {
  'morning-mist': {
    en: 'Morning mist',
    fr: 'Brume du matin',
    de: 'Morgennebel',
    es: 'Neblina de la mañana',
    hi: 'सुबह की धुंध',
    ja: '朝霧',
    den: 'Pale fog lifts off the water. The heron is a shape before it is a bird.',
    dfr: 'Une brume pâle se lève sur l’eau. Le héron est une forme avant d’être un oiseau.',
    dde: 'Blasser Nebel hebt sich vom Wasser. Der Reiher ist eine Form, bevor er ein Vogel ist.',
    des: 'Una niebla pálida se levanta del agua. La garza es una forma antes de ser un pájaro.',
    dhi: 'पानी से हल्की धुंध उठती है। बगुला पंछी बनने से पहले बस एक आकार है।',
    dja: '淡い霧が水面から立ちのぼります。サギは鳥である前に、ひとつの影です。',
  },
  reeds: {
    en: 'Reeds',
    fr: 'Roseaux',
    de: 'Schilf',
    es: 'Juncos',
    hi: 'सरकंडे',
    ja: '葦',
    den: 'Green and straw, a slow wind through the reeds. The heron fishes.',
    dfr: 'Vert et paille, un vent lent dans les roseaux. Le héron pêche.',
    dde: 'Grün und Stroh, ein langsamer Wind im Schilf. Der Reiher fischt.',
    des: 'Verde y paja, un viento lento entre los juncos. La garza pesca.',
    dhi: 'हरा और पुआल-सा पीला, सरकंडों में धीमी हवा। बगुला मछली पकड़ रहा है।',
    dja: '緑と麦わら色、葦のあいだを渡るゆるやかな風。サギが魚をとっています。',
  },
  rain: {
    en: 'Rain on the pond',
    fr: 'Pluie sur l’étang',
    de: 'Regen auf dem Teich',
    es: 'Lluvia sobre el estanque',
    hi: 'तालाब पर बारिश',
    ja: '池に降る雨',
    den: 'Fine rain and rings on the water. The heron waits it out.',
    dfr: 'Une pluie fine, des cercles sur l’eau. Le héron attend qu’elle passe.',
    dde: 'Feiner Regen und Ringe auf dem Wasser. Der Reiher wartet, bis er vorbei ist.',
    des: 'Lluvia fina y círculos en el agua. La garza espera a que pase.',
    dhi: 'महीन बारिश और पानी पर बनते घेरे। बगुला उसके थमने का इंतज़ार करता है।',
    dja: '細かな雨と、水面に広がる波紋。サギは雨がやむのを待っています。',
  },
  lotus: {
    en: 'Lotus',
    fr: 'Lotus',
    de: 'Lotus',
    es: 'Loto',
    hi: 'कमल',
    ja: '蓮',
    den: 'Pads drift, a flower opens over the hour, a koi passes under them.',
    dfr: 'Les feuilles dérivent, une fleur s’ouvre dans l’heure, une carpe passe dessous.',
    dde: 'Blätter treiben, eine Blüte öffnet sich im Lauf der Stunde, ein Koi gleitet darunter hindurch.',
    des: 'Las hojas flotan, una flor se abre a lo largo de la hora, una carpa koi pasa por debajo.',
    dhi: 'पत्ते तैरते हैं, घंटे भर में एक फूल खिलता है, उनके नीचे से एक कोई मछली गुज़रती है।',
    dja: '葉が漂い、一時間かけて花がひらき、その下を鯉が通り過ぎます。',
  },
  'first-snow': {
    en: 'First snow',
    fr: 'Première neige',
    de: 'Erster Schnee',
    es: 'Primera nieve',
    hi: 'पहली बर्फ़',
    ja: '初雪',
    den: 'Snow on the pines and into dark water. Everything is very quiet.',
    dfr: 'La neige sur les pins et dans l’eau sombre. Tout est très calme.',
    dde: 'Schnee auf den Kiefern und ins dunkle Wasser. Alles ist ganz still.',
    des: 'Nieve sobre los pinos y en el agua oscura. Todo está muy en calma.',
    dhi: 'चीड़ों पर और गहरे पानी में गिरती बर्फ़। सब कुछ बहुत शांत है।',
    dja: '松に、暗い水に、雪が降ります。あたりはとても静かです。',
  },
  moon: {
    en: 'Moon on water',
    fr: 'Lune sur l’eau',
    de: 'Mond auf dem Wasser',
    es: 'Luna sobre el agua',
    hi: 'पानी पर चाँद',
    ja: '水面の月',
    den: 'Night, a column of moonlight, fireflies in the reeds. The heron sleeps.',
    dfr: 'La nuit, un reflet de lune, des lucioles dans les roseaux. Le héron dort.',
    dde: 'Nacht, eine Säule aus Mondlicht, Glühwürmchen im Schilf. Der Reiher schläft.',
    des: 'Noche, una columna de luz de luna, luciérnagas entre los juncos. La garza duerme.',
    dhi: 'रात, चाँदनी की एक लंबी लकीर, सरकंडों में जुगनू। बगुला सो रहा है।',
    dja: '夜、水面にのびる月の光、葦に舞う蛍。サギは眠っています。',
  },
  'evening-crossing': {
    en: 'Evening crossing',
    fr: 'Passage du soir',
    de: 'Abendflug',
    es: 'Travesía del atardecer',
    hi: 'शाम की उड़ान',
    ja: '夕暮れの渡り',
    den: 'Apricot to rose to blue. Far off, other herons cross the sky.',
    dfr: 'Abricot, rose, puis bleu. Au loin, d’autres hérons traversent le ciel.',
    dde: 'Aprikose, Rosa, dann Blau. In der Ferne ziehen andere Reiher über den Himmel.',
    des: 'Albaricoque, rosa y luego azul. A lo lejos, otras garzas cruzan el cielo.',
    dhi: 'खुबानी से गुलाबी, फिर नीला। दूर, दूसरे बगुले आसमान पार कर रहे हैं।',
    dja: 'あんず色から薔薇色、そして青へ。遠くで、ほかのサギたちが空を渡っていきます。',
  },
}

/** Each scene's sound bed. */
export const POND_AMBIENCE: Record<string, Ambience> = {
  'morning-mist': 'water',
  reeds: 'wind',
  rain: 'rain',
  lotus: 'water',
  'first-snow': 'wind',
  moon: 'night',
  'evening-crossing': 'water',
}

export const STILL_WATER_COLLECTION: Collection = {
  id: 'still-water',
  version: 1,
  builtIn: true,
  name: {
    en: 'The Heron',
    fr: 'Le Héron',
    de: 'Der Reiher',
    es: 'La garza',
    hi: 'बगुला',
    ja: 'サギ',
  },
  description: {
    en: 'A grey heron at the edge of a pond, from first light to evening.',
    fr: 'Un héron cendré au bord d’un étang, de l’aube au soir.',
    de: 'Ein Graureiher am Rand eines Teichs, vom ersten Licht bis zum Abend.',
    es: 'Una garza real a la orilla de un estanque, del alba al anochecer.',
    hi: 'तालाब के किनारे एक धूसर बगुला, भोर से शाम तक।',
    ja: '池のほとりのアオサギ。夜明けから夕暮れまで。',
  },
  author: 'Shiro',
  scenes: STILL_WATER.map((s) => {
    const n = POND_NAMES[s.id]!
    return {
      id: s.id,
      name: { en: n.en, fr: n.fr, de: n.de, es: n.es, hi: n.hi, ja: n.ja },
      description: { en: n.den, fr: n.dfr, de: n.dde, es: n.des, hi: n.dhi, ja: n.dja },
      source: { kind: 'painted', painter: 'pond', id: s.id },
      ...(s.night ? { light: true } : {}),
      ...(SCENE_TRACK[s.id] ? { track: SCENE_TRACK[s.id] } : {}),
    }
  }),
  music: [FIRST_LIGHT, ...Object.values(DOWNLOADED)],
  keys: 'drops',
  typing: 'ink',
  moods: ['calm', 'nature', 'water', 'rain', 'snow', 'night'],
  // The heron stands right of the middle: the page leans left, clear of it.
  page: { x: 0.4 },
}

/** Live music: scores the app plays itself (synth.ts), so nothing downloads. */
const live = (t: Omit<CollectionTrack, 'file'>): CollectionTrack => ({
  ...t,
  file: `${LIVE_PREFIX}${t.id}`,
})
export const HACKER_TRACKS: CollectionTrack[] = [
  live({
    id: 'night-shift',
    title: {
      en: 'Night shift',
      fr: 'Service de nuit',
      de: 'Nachtschicht',
      es: 'Turno de noche',
      hi: 'रात की पाली',
      ja: '夜勤',
    },
    scale: 'A minor',
  }),
  live({
    id: 'cold-boot',
    title: {
      en: 'Cold boot',
      fr: 'Démarrage à froid',
      de: 'Kaltstart',
      es: 'Arranque en frío',
      hi: 'कोल्ड बूट',
      ja: 'コールドブート',
    },
    scale: 'D dorian',
  }),
]
/** The Synthwave radio: four stations, each its own band, a burst of static between them. */
export const SYNTHWAVE_TRACKS: CollectionTrack[] = [
  live({
    id: 'dreamwave',
    title: {
      en: 'Dreamwave',
      fr: 'Dreamwave',
      de: 'Dreamwave',
      es: 'Dreamwave',
      hi: 'Dreamwave',
      ja: 'Dreamwave',
    },
    scale: 'Eb major',
  }),
  live({
    id: 'outrun',
    title: { en: 'Outrun', fr: 'Outrun', de: 'Outrun', es: 'Outrun', hi: 'Outrun', ja: 'Outrun' },
    scale: 'A minor',
  }),
  live({
    id: 'darksynth',
    title: {
      en: 'Darksynth',
      fr: 'Darksynth',
      de: 'Darksynth',
      es: 'Darksynth',
      hi: 'Darksynth',
      ja: 'Darksynth',
    },
    scale: 'C minor',
  }),
  live({
    id: 'chillwave',
    title: {
      en: 'Chillwave',
      fr: 'Chillwave',
      de: 'Chillwave',
      es: 'Chillwave',
      hi: 'Chillwave',
      ja: 'Chillwave',
    },
    scale: 'D major',
  }),
]

const HACKER_NAMES: Record<
  string,
  {
    en: string
    fr: string
    de: string
    es: string
    hi: string
    ja: string
    den: string
    dfr: string
    dde: string
    des: string
    dhi: string
    dja: string
  }
> = {
  'glyph-rain': {
    en: 'Glyph rain',
    fr: 'Pluie de signes',
    de: 'Zeichenregen',
    es: 'Lluvia de glifos',
    hi: 'अक्षरों की बारिश',
    ja: '文字の雨',
    den: 'Columns of signs fall in the dark. Each letter you type falls with them.',
    dfr: 'Des colonnes de signes tombent dans le noir. Chaque lettre tapée tombe avec elles.',
    dde: 'Spalten aus Zeichen fallen ins Dunkel. Jeder Buchstabe, den du tippst, fällt mit.',
    des: 'Columnas de signos caen en la oscuridad. Cada letra que escribes cae con ellas.',
    dhi: 'अँधेरे में चिह्नों की कतारें गिरती हैं। आपका टाइप किया हर अक्षर उनके साथ गिरता है।',
    dja: '暗闇に記号の列が降りそそぎます。打った文字もひとつずつ、その中を落ちていきます。',
  },
  phosphor: {
    en: 'Phosphor',
    fr: 'Phosphore',
    de: 'Phosphor',
    es: 'Fósforo',
    hi: 'फ़ॉस्फ़र',
    ja: '燐光',
    den: 'An old amber screen. Your words scroll past as a hex dump.',
    dfr: 'Un vieil écran ambre. Vos mots défilent en vidage hexadécimal.',
    dde: 'Ein alter Bernsteinbildschirm. Deine Wörter laufen als Hexdump vorbei.',
    des: 'Una vieja pantalla ámbar. Tus palabras desfilan como un volcado hexadecimal.',
    dhi: 'एक पुरानी एम्बर स्क्रीन। आपके शब्द हेक्स डंप बनकर स्क्रॉल होते जाते हैं।',
    dja: '古い琥珀色の画面。書いた言葉が16進ダンプになって流れていきます。',
  },
  'server-aisle': {
    en: 'Server aisle',
    fr: 'Allée des serveurs',
    de: 'Serverraum',
    es: 'Pasillo de servidores',
    hi: 'सर्वर गलियारा',
    ja: 'サーバーの通路',
    den: 'Racks into the distance. Every key sends a wave of lights down the aisle.',
    dfr: 'Des baies à perte de vue. Chaque touche envoie une vague de lumières dans l’allée.',
    dde: 'Racks bis zum Horizont. Jede Taste schickt eine Lichtwelle den Gang hinunter.',
    des: 'Racks hasta perderse de vista. Cada tecla envía una ola de luces por el pasillo.',
    dhi: 'दूर तक फैले रैक। हर कुंजी गलियारे में रोशनी की एक लहर दौड़ा देती है।',
    dja: '遠くまで続くラック。キーを打つたびに、光の波が通路を走ります。',
  },
  'neon-rain': {
    en: 'Neon rain',
    fr: 'Pluie de néons',
    de: 'Neonregen',
    es: 'Lluvia de neón',
    hi: 'नियॉन बारिश',
    ja: 'ネオンの雨',
    den: 'A city at night behind wet glass. Keys light windows, sentences send a train past.',
    dfr: 'Une ville la nuit derrière une vitre mouillée. Les touches allument des fenêtres, les phrases font passer un train.',
    dde: 'Eine Stadt bei Nacht hinter nassem Glas. Tasten lassen Fenster aufleuchten, Sätze schicken einen Zug vorbei.',
    des: 'Una ciudad de noche tras un cristal mojado. Las teclas encienden ventanas, las frases hacen pasar un tren.',
    dhi: 'भीगे काँच के पीछे रात का शहर। कुंजियाँ खिड़कियाँ रोशन करती हैं, वाक्य एक ट्रेन गुज़ार देते हैं।',
    dja: '濡れたガラス越しの夜の街。キーを打てば窓に灯りがともり、一文を書けば電車が通り過ぎます。',
  },
  mesh: {
    en: 'Mesh',
    fr: 'Maillage',
    de: 'Netz',
    es: 'Malla',
    hi: 'जाल',
    ja: 'メッシュ',
    den: 'A globe of points turns slowly. Packets fly between its nodes as you write.',
    dfr: 'Un globe de points tourne lentement. Des paquets volent entre ses nœuds pendant que vous écrivez.',
    dde: 'Ein Globus aus Punkten dreht sich langsam. Pakete fliegen zwischen seinen Knoten, während du schreibst.',
    des: 'Un globo de puntos gira despacio. Los paquetes vuelan entre sus nodos mientras escribes.',
    dhi: 'बिंदुओं से बना एक ग्लोब धीरे-धीरे घूमता है। आपके लिखते समय उसके नोड के बीच पैकेट उड़ते हैं।',
    dja: '点でできた地球儀がゆっくりと回ります。書いているあいだ、ノードのあいだをパケットが飛び交います。',
  },
  signal: {
    en: 'Signal',
    fr: 'Signal',
    de: 'Signal',
    es: 'Señal',
    hi: 'सिग्नल',
    ja: 'シグナル',
    den: 'An oscilloscope traces your rhythm. A sentence draws a figure, a goal an ensō.',
    dfr: 'Un oscilloscope trace votre rythme. Une phrase dessine une figure, un objectif un ensō.',
    dde: 'Ein Oszilloskop zeichnet deinen Rhythmus nach. Ein Satz zeichnet eine Figur, ein Ziel ein Ensō.',
    des: 'Un osciloscopio traza tu ritmo. Una frase dibuja una figura; una meta, un ensō.',
    dhi: 'एक ऑसिलोस्कोप आपकी लय खींचता है। एक वाक्य एक आकृति बनाता है, एक लक्ष्य एक एन्सो।',
    dja: 'オシロスコープが執筆のリズムを描きます。一文で図形を、目標で円相を描きます。',
  },
}

/** Each Hacker scene's sound bed and the track it starts on. */
export const HACKER_AMBIENCE: Record<string, Ambience> = {
  'glyph-rain': 'hum',
  phosphor: 'hum',
  'server-aisle': 'hum',
  'neon-rain': 'rain',
  mesh: 'hum',
  signal: 'hum',
}
const HACKER_SCENE_TRACK: Record<string, string> = {
  'glyph-rain': 'night-shift',
  phosphor: 'cold-boot',
  'server-aisle': 'night-shift',
  'neon-rain': 'cold-boot',
  mesh: 'night-shift',
  signal: 'cold-boot',
}

export const HACKER_COLLECTION: Collection = {
  id: 'hacker',
  version: 1,
  builtIn: true,
  name: { en: 'Hacker', fr: 'Hacker', de: 'Hacker', es: 'Hacker', hi: 'हैकर', ja: 'ハッカー' },
  description: {
    en: 'A night at the terminal, in six screens that answer your typing, with live synth music.',
    fr: 'Une nuit au terminal, en six écrans qui répondent à votre frappe, sur une musique synthé jouée en direct.',
    de: 'Eine Nacht am Terminal, in sechs Bildschirmen, die auf dein Tippen antworten, mit live gespielter Synthesizermusik.',
    es: 'Una noche ante el terminal, en seis pantallas que responden a lo que escribes, con música de sintetizador en directo.',
    hi: 'टर्मिनल पर एक रात, छह स्क्रीन में जो आपकी टाइपिंग का जवाब देती हैं, लाइव सिंथ संगीत के साथ।',
    ja: 'ターミナルで過ごす一夜。タイピングに応える6つの画面と、生演奏のシンセ音楽。',
  },
  author: 'Shiro',
  scenes: HACKER.map((s) => {
    const n = HACKER_NAMES[s.id]!
    return {
      id: s.id,
      name: { en: n.en, fr: n.fr, de: n.de, es: n.es, hi: n.hi, ja: n.ja },
      description: { en: n.den, fr: n.dfr, de: n.dde, es: n.des, hi: n.dhi, ja: n.dja },
      source: { kind: 'painted', painter: 'terminal', id: s.id },
      light: true,
      track: HACKER_SCENE_TRACK[s.id],
    }
  }),
  music: HACKER_TRACKS,
  keys: 'mech',
  typing: 'glow',
  font: { kind: 'standard', id: 'mono' },
  moods: ['night', 'city'],
  // Each scene keeps its subject right of the middle, like the heron.
  page: { x: 0.4 },
}

const SYNTHWAVE_NAMES: Record<
  string,
  {
    en: string
    fr: string
    de: string
    es: string
    hi: string
    ja: string
    den: string
    dfr: string
    dde: string
    des: string
    dhi: string
    dja: string
  }
> = {
  'sunset-grid': {
    en: 'Sunset grid',
    fr: 'Grille au couchant',
    de: 'Sonnenuntergangsraster',
    es: 'Cuadrícula al atardecer',
    hi: 'सूर्यास्त का ग्रिड',
    ja: '夕焼けのグリッド',
    den: 'Wire mountains either side and a banded sun ahead. The faster you type, the faster you go.',
    dfr: 'Des montagnes filaires de chaque côté, un soleil rayé devant. Plus vous tapez vite, plus vous allez vite.',
    dde: 'Drahtberge zu beiden Seiten und vorn eine gestreifte Sonne. Je schneller du tippst, desto schneller fährst du.',
    des: 'Montañas de alambre a ambos lados y un sol a franjas delante. Cuanto más rápido escribes, más rápido vas.',
    dhi: 'दोनों ओर तारों से बने पहाड़ और आगे धारीदार सूरज। आप जितनी तेज़ी से टाइप करते हैं, उतनी तेज़ी से आगे बढ़ते हैं।',
    dja: '両側にワイヤーフレームの山、前方に縞模様の太陽。速く打つほど、速く進みます。',
  },
  'night-drive': {
    en: 'Skyline',
    fr: 'Skyline',
    de: 'Skyline',
    es: 'Horizonte urbano',
    hi: 'स्काईलाइन',
    ja: 'スカイライン',
    den: 'A city strung along the horizon, its towers lit. Each sentence raises a neon gate ahead.',
    dfr: 'Une ville tendue sur l’horizon, ses tours allumées. Chaque phrase dresse une porte de néon devant vous.',
    dde: 'Eine Stadt am Horizont aufgereiht, ihre Türme erleuchtet. Jeder Satz lässt vorn ein Neontor aufsteigen.',
    des: 'Una ciudad tendida en el horizonte, con sus torres encendidas. Cada frase levanta una puerta de neón delante.',
    dhi: 'क्षितिज पर फैला एक शहर, उसकी मीनारें रोशन। हर वाक्य आगे एक नियॉन द्वार खड़ा कर देता है।',
    dja: '地平線に連なる街、灯りのともる塔。一文ごとに、前方にネオンのゲートが立ち上がります。',
  },
  palms: {
    en: 'Palms',
    fr: 'Palmiers',
    de: 'Palmen',
    es: 'Palmeras',
    hi: 'ताड़ के पेड़',
    ja: 'ヤシ並木',
    den: 'Palms rush past on both sides of the road under a hot sky.',
    dfr: 'Des palmiers défilent des deux côtés de la route sous un ciel brûlant.',
    dde: 'Palmen rauschen zu beiden Seiten der Straße vorbei, unter einem heißen Himmel.',
    des: 'Las palmeras pasan a toda velocidad a ambos lados de la carretera, bajo un cielo ardiente.',
    dhi: 'तपते आसमान के नीचे सड़क के दोनों ओर ताड़ के पेड़ तेज़ी से पीछे छूटते जाते हैं।',
    dja: '灼けつく空の下、道の両側をヤシの木が駆け抜けていきます。',
  },
  'coast-road': {
    en: 'Coast road',
    fr: 'Route côtière',
    de: 'Küstenstraße',
    es: 'Carretera de la costa',
    hi: 'तटीय सड़क',
    ja: '海沿いの道',
    den: 'The sea on your left, the sun laid on the water, cliffs ahead.',
    dfr: 'La mer à votre gauche, le soleil posé sur l’eau, des falaises devant.',
    dde: 'Links das Meer, die Sonne auf dem Wasser, vorn die Klippen.',
    des: 'El mar a tu izquierda, el sol tendido sobre el agua, acantilados delante.',
    dhi: 'बाईं ओर समुद्र, पानी पर लेटा सूरज, आगे ऊँची चट्टानें।',
    dja: '左手に海、水面に横たわる太陽、前方には断崖。',
  },
  'neon-tunnel': {
    en: 'Neon tunnel',
    fr: 'Tunnel de néon',
    de: 'Neontunnel',
    es: 'Túnel de neón',
    hi: 'नियॉन सुरंग',
    ja: 'ネオンのトンネル',
    den: 'Rings of light over the road. Each key sends a pulse running down them.',
    dfr: 'Des anneaux de lumière au-dessus de la route. Chaque touche y envoie une onde.',
    dde: 'Lichtringe über der Straße. Jede Taste schickt einen Impuls durch sie hindurch.',
    des: 'Anillos de luz sobre la carretera. Cada tecla envía un pulso que corre por ellos.',
    dhi: 'सड़क के ऊपर रोशनी के छल्ले। हर कुंजी उनमें एक स्पंदन दौड़ा देती है।',
    dja: '道を覆う光のリング。キーを打つたびに、パルスがその中を駆け抜けます。',
  },
  'desert-mesas': {
    en: 'Mesas',
    fr: 'Mesas',
    de: 'Tafelberge',
    es: 'Mesetas',
    hi: 'सपाट चोटियाँ',
    ja: 'メサ',
    den: 'Flat-topped rocks on a desert horizon, the road straight to the sun.',
    dfr: 'Des rochers tabulaires sur un horizon de désert, la route droit vers le soleil.',
    dde: 'Flache Felsen am Wüstenhorizont, die Straße schnurgerade zur Sonne.',
    des: 'Rocas de cima plana en el horizonte del desierto, la carretera recta hacia el sol.',
    dhi: 'रेगिस्तानी क्षितिज पर सपाट चोटी वाली चट्टानें, सूरज तक सीधी जाती सड़क।',
    dja: '砂漠の地平線に並ぶ頂の平らな岩山と、太陽へまっすぐ続く道。',
  },
  orbit: {
    en: 'Orbit',
    fr: 'Orbite',
    de: 'Umlaufbahn',
    es: 'Órbita',
    hi: 'कक्षा',
    ja: '軌道',
    den: 'A ringed planet overhead and the world curving away under the grid.',
    dfr: 'Une planète à anneaux au-dessus de vous, le monde qui s’arrondit sous la grille.',
    dde: 'Ein Planet mit Ringen über dir und die Welt, die sich unter dem Raster wegkrümmt.',
    des: 'Un planeta con anillos sobre ti y el mundo que se curva bajo la cuadrícula.',
    dhi: 'ऊपर छल्लों वाला एक ग्रह, और ग्रिड के नीचे दूर तक मुड़ती धरती।',
    dja: '頭上に環のある惑星、グリッドの下で弧を描いて遠ざかる地表。',
  },
}
/** Each destination's sound bed and the station it starts on. */
export const SYNTHWAVE_AMBIENCE: Record<string, Ambience> = {
  'sunset-grid': 'wind',
  'night-drive': 'night',
  palms: 'water',
  'coast-road': 'water',
  'neon-tunnel': 'hum',
  'desert-mesas': 'wind',
  orbit: 'hum',
}
const SYNTHWAVE_SCENE_TRACK: Record<string, string> = {
  'sunset-grid': 'outrun',
  'night-drive': 'darksynth',
  palms: 'chillwave',
  'coast-road': 'dreamwave',
  'neon-tunnel': 'darksynth',
  'desert-mesas': 'outrun',
  orbit: 'dreamwave',
}

export const SYNTHWAVE_COLLECTION: Collection = {
  id: 'synthwave',
  version: 1,
  builtIn: true,
  name: {
    en: 'Synthwave',
    fr: 'Synthwave',
    de: 'Synthwave',
    es: 'Synthwave',
    hi: 'Synthwave',
    ja: 'Synthwave',
  },
  description: {
    en: 'A night drive to seven destinations. Your words are the distance, your goal a city ahead.',
    fr: 'Une route de nuit vers sept destinations. Vos mots font la distance, votre objectif est une ville devant.',
    de: 'Eine Nachtfahrt zu sieben Zielen. Deine Wörter sind die Strecke, dein Ziel eine Stadt am Horizont.',
    es: 'Un viaje nocturno a siete destinos. Tus palabras son la distancia; tu meta, una ciudad en el horizonte.',
    hi: 'सात मंज़िलों तक रात का सफ़र। आपके शब्द दूरी हैं, आपका लक्ष्य आगे का एक शहर।',
    ja: '7つの目的地をめざす夜のドライブ。書いた言葉が距離になり、目標は前方の街です。',
  },
  author: 'Shiro',
  scenes: SYNTHWAVE.map((s) => {
    const n = SYNTHWAVE_NAMES[s.id]!
    return {
      id: s.id,
      name: { en: n.en, fr: n.fr, de: n.de, es: n.es, hi: n.hi, ja: n.ja },
      description: { en: n.den, fr: n.dfr, de: n.dde, es: n.des, hi: n.dhi, ja: n.dja },
      source: { kind: 'painted', painter: 'drive', id: s.id },
      light: true,
      track: SYNTHWAVE_SCENE_TRACK[s.id],
    }
  }),
  music: SYNTHWAVE_TRACKS,
  keys: 'mech',
  typing: 'glow',
  font: { kind: 'standard', id: 'sans' },
  moods: ['night', 'warm'],
  page: { x: 0.4 },
}

const MONET_NAMES: Record<
  string,
  {
    en: string
    fr: string
    de: string
    es: string
    hi: string
    ja: string
    den: string
    dfr: string
    dde: string
    des: string
    dhi: string
    dja: string
  }
> = {
  footbridge: {
    en: 'The Japanese footbridge',
    fr: 'Le pont japonais',
    de: 'Die japanische Brücke',
    es: 'El puente japonés',
    hi: 'जापानी पुल',
    ja: '日本の橋',
    den: 'Water lilies rock under the bridge, the reeds sway, motes of light hang in the shade. Fireflies after dark.',
    dfr: 'Les nymphéas bercés sous le pont, les roseaux qui ondulent, des grains de lumière dans l’ombre. Des lucioles à la nuit tombée.',
    dde: 'Seerosen schaukeln unter der Brücke, das Schilf wiegt sich, Lichtstäubchen schweben im Schatten. Nach Einbruch der Dunkelheit Glühwürmchen.',
    des: 'Los nenúfares se mecen bajo el puente, los juncos ondean, motas de luz flotan en la sombra. Luciérnagas al anochecer.',
    dhi: 'पुल के नीचे कुमुदिनियाँ डोलती हैं, सरकंडे झूमते हैं, छाँव में रोशनी के कण तैरते हैं। अँधेरा होने पर जुगनू।',
    dja: '橋の下で睡蓮が揺れ、葦がなびき、木陰に光の粒が漂います。日が暮れると蛍が舞います。',
  },
  lilies: {
    en: 'Water lilies',
    fr: 'Nymphéas',
    de: 'Seerosen',
    es: 'Nenúfares',
    hi: 'कुमुदिनियाँ',
    ja: '睡蓮',
    den: 'Only water: clouds slide through the reflection, and each key drops a ring.',
    dfr: 'Rien que l’eau : les nuages glissent dans le reflet, et chaque touche y pose un cercle.',
    dde: 'Nur Wasser: Wolken gleiten durch die Spiegelung, und jede Taste zieht einen Ring.',
    des: 'Solo agua: las nubes se deslizan por el reflejo y cada tecla deja caer un círculo.',
    dhi: 'बस पानी: प्रतिबिंब में बादल सरकते हैं, और हर कुंजी एक घेरा छोड़ जाती है।',
    dja: '水面だけ。映り込んだ雲が流れ、キーを打つたびに波紋がひとつ広がります。',
  },
  seine: {
    en: 'Morning on the Seine',
    fr: 'Matin sur la Seine',
    de: 'Morgen an der Seine',
    es: 'Mañana en el Sena',
    hi: 'सेन नदी पर सुबह',
    ja: 'セーヌ川の朝',
    den: 'The mist breathes and lifts; the river doubles the trees and trembles.',
    dfr: 'La brume respire et se lève ; la rivière double les arbres et frissonne.',
    dde: 'Der Nebel atmet und hebt sich; der Fluss verdoppelt die Bäume und zittert.',
    des: 'La niebla respira y se levanta; el río duplica los árboles y tiembla.',
    dhi: 'धुंध साँस लेती है और उठती है; नदी पेड़ों का अक्स दोहराती है और काँपती है।',
    dja: '霧が息づき、立ちのぼります。川は木々を映し、かすかに震えます。',
  },
  poppies: {
    en: 'Poppy field',
    fr: 'Champ de coquelicots',
    de: 'Mohnfeld',
    es: 'Campo de amapolas',
    hi: 'पोस्त का खेत',
    ja: 'ひなげし畑',
    den: 'Clouds cross the sky, petals blow over the field. Your typing stirs the grass, a new paragraph sends a gust.',
    dfr: 'Les nuages traversent le ciel, des pétales s’envolent sur le champ. Votre frappe agite les herbes, un nouveau paragraphe lève une rafale.',
    dde: 'Wolken ziehen über den Himmel, Blütenblätter wehen übers Feld. Dein Tippen bewegt das Gras, ein neuer Absatz schickt eine Böe.',
    des: 'Las nubes cruzan el cielo, los pétalos vuelan sobre el campo. Tu tecleo agita la hierba; un párrafo nuevo trae una ráfaga.',
    dhi: 'आसमान में बादल गुज़रते हैं, खेत पर पंखुड़ियाँ उड़ती हैं। आपकी टाइपिंग से घास हिलती है, नया अनुच्छेद हवा का एक झोंका भेजता है।',
    dja: '雲が空を渡り、花びらが畑の上を舞います。タイピングで草がそよぎ、新しい段落でひと吹きの風が起こります。',
  },
  stacks: {
    en: 'Stacks of wheat',
    fr: 'Meules',
    de: 'Heuschober',
    es: 'Almiares',
    hi: 'गेहूँ के ढेर',
    ja: '積みわら',
    den: 'Monet’s series is the clock: thaw at sunset, snow falling, winter sunset, end of summer.',
    dfr: 'La série de Monet sert d’horloge : dégel au couchant, la neige qui tombe, couchant d’hiver, fin d’été.',
    dde: 'Monets Serie ist die Uhr: Tauwetter bei Sonnenuntergang, fallender Schnee, Winterabend, Ende des Sommers.',
    des: 'La serie de Monet es el reloj: deshielo al atardecer, nieve que cae, ocaso de invierno, final del verano.',
    dhi: 'मोने की चित्र-शृंखला ही घड़ी है: सूर्यास्त में पिघलती बर्फ़, गिरती बर्फ़, सर्दियों का सूर्यास्त, गर्मियों का अंत।',
    dja: 'モネの連作が時計になります。日没の雪解け、降る雪、冬の夕日、夏の終わり。',
  },
  parliament: {
    en: 'Parliament in the fog',
    fr: 'Le Parlement dans le brouillard',
    de: 'Parlament im Nebel',
    es: 'El Parlamento en la niebla',
    hi: 'कोहरे में संसद',
    ja: '霧の国会議事堂',
    den: 'Fog rolls over the towers; the Thames glints where the sun gets through.',
    dfr: 'Le brouillard roule sur les tours ; la Tamise brille là où le soleil perce.',
    dde: 'Nebel rollt über die Türme; die Themse glitzert, wo die Sonne durchbricht.',
    des: 'La niebla rueda sobre las torres; el Támesis brilla donde se cuela el sol.',
    dhi: 'मीनारों पर कोहरा उमड़ता है; जहाँ धूप छनकर आती है, वहाँ टेम्स चमकती है।',
    dja: '塔の上を霧が流れ、日が差すところでテムズ川がきらめきます。',
  },
  lazare: {
    en: 'Gare Saint-Lazare',
    fr: 'Gare Saint-Lazare',
    de: 'Gare Saint-Lazare',
    es: 'Gare Saint-Lazare',
    hi: 'सें-लाज़ार स्टेशन',
    ja: 'サン＝ラザール駅',
    den: 'Steam climbs under the glass roof and drifts away; the engine waits beneath it.',
    dfr: 'La vapeur monte sous la verrière et s’en va ; la locomotive attend dessous.',
    dde: 'Dampf steigt unter das Glasdach und zieht davon; darunter wartet die Lokomotive.',
    des: 'El vapor sube bajo la cubierta de cristal y se aleja; la locomotora espera debajo.',
    dhi: 'काँच की छत के नीचे भाप उठती है और बह जाती है; उसके नीचे इंजन इंतज़ार करता है।',
    dja: 'ガラス屋根の下へ蒸気がのぼり、流れていきます。その下で機関車が待っています。',
  },
}
/** Each painting's sound bed. */
export const MONET_AMBIENCE: Record<string, Ambience> = {
  footbridge: 'garden',
  lilies: 'water',
  seine: 'water',
  poppies: 'garden',
  stacks: 'garden',
  parliament: 'city',
  lazare: 'station',
}

const SERIES = {
  en: 'Stacks of Wheat (series)',
  fr: 'Meules (série)',
  de: 'Heuschober (Serie)',
  es: 'Almiares (serie)',
  hi: 'गेहूँ के ढेर (शृंखला)',
  ja: '『積みわら』連作',
}
const PUBLIC_DOMAIN = {
  en: 'public domain',
  fr: 'domaine public',
  de: 'gemeinfrei',
  es: 'dominio público',
  hi: 'सार्वजनिक डोमेन',
  ja: 'パブリックドメイン',
}

/** The painting's credit, under its name: title, date and museum, all public domain. */
function monetCredit(id: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): string {
  const s = MONET.find((m) => m.id === id)!
  const w = s.works
  const museum = MUSEUM_NAME[w[0]!.museum][lang]
  // Japanese sets a title in 『』, the year with 年, and no spaces; Hindi ends with the danda.
  if (lang === 'ja') {
    const titles = w.length > 1 ? SERIES.ja : `『${w[0]!.title.ja}』`
    return `${PAINTER.ja}${titles}（${w[0]!.date}年）。${museum}、${PUBLIC_DOMAIN.ja}。`
  }
  const titles = w.length > 1 ? SERIES[lang] : w[0]!.title[lang]
  const stop = lang === 'hi' ? '।' : '.'
  return `${PAINTER[lang]}, ${titles}, ${w[0]!.date}${stop} ${museum}, ${PUBLIC_DOMAIN[lang]}${stop}`
}

/** Satie and Debussy on Shiro's piano (studio/monet), downloaded from the mirror like Still Water's. */
const MONET_TRACK_TITLES: Record<
  string,
  { en: string; fr: string; de: string; es: string; hi: string; ja: string }
> = {
  'gymnopedie-1': {
    en: 'Satie, Gymnopédie no. 1',
    fr: 'Satie, Gymnopédie no 1',
    de: 'Satie, Gymnopédie Nr. 1',
    es: 'Satie, Gymnopédie n.º 1',
    hi: 'साटी, जिम्नोपेडी नं. 1',
    ja: 'サティ：ジムノペディ第1番',
  },
  'gymnopedie-2': {
    en: 'Satie, Gymnopédie no. 2',
    fr: 'Satie, Gymnopédie no 2',
    de: 'Satie, Gymnopédie Nr. 2',
    es: 'Satie, Gymnopédie n.º 2',
    hi: 'साटी, जिम्नोपेडी नं. 2',
    ja: 'サティ：ジムノペディ第2番',
  },
  'gymnopedie-3': {
    en: 'Satie, Gymnopédie no. 3',
    fr: 'Satie, Gymnopédie no 3',
    de: 'Satie, Gymnopédie Nr. 3',
    es: 'Satie, Gymnopédie n.º 3',
    hi: 'साटी, जिम्नोपेडी नं. 3',
    ja: 'サティ：ジムノペディ第3番',
  },
  'arabesque-1': {
    en: 'Debussy, Arabesque no. 1',
    fr: 'Debussy, Arabesque no 1',
    de: 'Debussy, Arabesque Nr. 1',
    es: 'Debussy, Arabesque n.º 1',
    hi: 'डेब्यूसी, अरबेस्क नं. 1',
    ja: 'ドビュッシー：アラベスク第1番',
  },
  'clair-de-lune': {
    en: 'Debussy, Clair de lune',
    fr: 'Debussy, Clair de lune',
    de: 'Debussy, Clair de lune',
    es: 'Debussy, Clair de lune',
    hi: 'डेब्यूसी, क्लेयर द ल्यून',
    ja: 'ドビュッシー：月の光',
  },
}
export const MONET_TRACKS: CollectionTrack[] = Object.entries(MONET_TRACK_TITLES).map(
  ([id, title]) => {
    const path = `monet/${id}.mp3`
    return { id, title, file: path, ...published(path) }
  },
)
/** The piece each painting plays until the writer picks another. */
export const MONET_SCENE_TRACK: Record<string, string> = {
  footbridge: 'gymnopedie-1',
  lilies: 'clair-de-lune',
  seine: 'gymnopedie-3',
  poppies: 'arabesque-1',
  stacks: 'gymnopedie-2',
  parliament: 'clair-de-lune',
  lazare: 'arabesque-1',
}

export const MONET_COLLECTION: Collection = {
  id: 'monet',
  version: 1,
  builtIn: true,
  name: { en: 'Monet', fr: 'Monet', de: 'Monet', es: 'Monet', hi: 'मोने', ja: 'モネ' },
  description: {
    en: 'Seven paintings by Claude Monet, gently alive: each is painted in before you, then the water trembles, the mist drifts, the wind runs through the grass.',
    fr: 'Sept tableaux de Claude Monet, doucement vivants : chacun se peint sous vos yeux, puis l’eau frissonne, la brume dérive, le vent court dans les herbes.',
    de: 'Sieben Gemälde von Claude Monet, sanft lebendig: Jedes entsteht vor deinen Augen, dann zittert das Wasser, der Nebel zieht, der Wind streicht durchs Gras.',
    es: 'Siete cuadros de Claude Monet, suavemente vivos: cada uno se pinta ante tus ojos, luego el agua tiembla, la bruma se desliza, el viento corre por la hierba.',
    hi: 'क्लॉड मोने की सात पेंटिंग, हौले-हौले जीवंत: हर एक आपकी आँखों के सामने रंगी जाती है, फिर पानी काँपता है, धुंध बहती है, घास में हवा दौड़ती है।',
    ja: 'クロード・モネの7枚の絵が、静かに息づきます。目の前で描き上がると、水が震え、霧が流れ、風が草を渡ります。',
  },
  author: 'Shiro',
  scenes: MONET.map((s) => {
    const n = MONET_NAMES[s.id]!
    return {
      id: s.id,
      name: { en: n.en, fr: n.fr, de: n.de, es: n.es, hi: n.hi, ja: n.ja },
      description: {
        en: `${n.den} ${monetCredit(s.id, 'en')}`,
        fr: `${n.dfr} ${monetCredit(s.id, 'fr')}`,
        de: `${n.dde} ${monetCredit(s.id, 'de')}`,
        es: `${n.des} ${monetCredit(s.id, 'es')}`,
        hi: `${n.dhi} ${monetCredit(s.id, 'hi')}`,
        // No space between Japanese sentences.
        ja: `${n.dja}${monetCredit(s.id, 'ja')}`,
      },
      source: { kind: 'painted', painter: 'monet', id: s.id },
      track: MONET_SCENE_TRACK[s.id],
    }
  }),
  music: MONET_TRACKS,
  keys: 'brush',
  typing: 'dab',
  moods: ['calm', 'nature', 'water', 'warm', 'city'],
  page: { x: 0.5 },
  font: { kind: 'standard', id: 'cormorant' },
  credits: {
    art: 'Claude Monet (1840–1926); images from the Art Institute of Chicago and the National Gallery of Art, open access',
    music:
      'Erik Satie, Claude Debussy; public-domain editions from the Mutopia Project, played on Shiro’s piano',
  },
}

const MIST_NAMES: Record<
  string,
  {
    en: string
    fr: string
    de: string
    es: string
    hi: string
    ja: string
    den: string
    dfr: string
    dde: string
    des: string
    dhi: string
    dja: string
  }
> = {
  snowfield: {
    en: 'Snowfield',
    fr: 'Champ de neige',
    de: 'Schneefeld',
    es: 'Campo nevado',
    hi: 'बर्फ़ीला मैदान',
    ja: '雪原',
    den: 'A white field, a line of young trees, and the fog where the sky should begin.',
    dfr: 'Un champ blanc, une rangée de jeunes arbres, et la brume là où le ciel devrait commencer.',
    dde: 'Ein weißes Feld, eine Reihe junger Bäume und der Nebel, wo der Himmel beginnen sollte.',
    des: 'Un campo blanco, una hilera de árboles jóvenes y la niebla donde debería empezar el cielo.',
    dhi: 'एक सफ़ेद मैदान, नए पेड़ों की एक कतार, और वहाँ धुंध जहाँ आसमान शुरू होना चाहिए।',
    dja: '白い野原、若木の並び、そして空が始まるはずのところに霧。',
  },
  ridges: {
    en: 'Far ridges',
    fr: 'Crêtes lointaines',
    de: 'Ferne Kämme',
    es: 'Crestas lejanas',
    hi: 'दूर की पहाड़ियाँ',
    ja: '遠い尾根',
    den: 'Ridge after ridge going pale into a cream sky. Fog fills each valley.',
    dfr: 'Crête après crête, de plus en plus pâles, dans un ciel crème. La brume remplit chaque vallée.',
    dde: 'Kamm um Kamm verblasst in einen cremefarbenen Himmel. Nebel füllt jedes Tal.',
    des: 'Cresta tras cresta, palideciendo en un cielo color crema. La niebla llena cada valle.',
    dhi: 'एक के बाद एक पहाड़ियाँ, क्रीम रंग के आसमान में फीकी पड़ती हुईं। हर घाटी में धुंध भरी है।',
    dja: '尾根の向こうに尾根が重なり、クリーム色の空へ淡く溶けていきます。谷という谷に霧が満ちています。',
  },
  harbour: {
    en: 'Harbour',
    fr: 'Le port',
    de: 'Hafen',
    es: 'Puerto',
    hi: 'बंदरगाह',
    ja: '港',
    den: 'Two boats at rest on still water. The harbour behind them is only a rumour.',
    dfr: 'Deux barques au repos sur l’eau calme. Le port derrière n’est plus qu’une rumeur.',
    dde: 'Zwei Boote ruhen auf stillem Wasser. Der Hafen dahinter ist nur eine Ahnung.',
    des: 'Dos barcas en reposo sobre agua quieta. El puerto, detrás, es solo un rumor.',
    dhi: 'ठहरे पानी पर आराम करती दो नावें। उनके पीछे का बंदरगाह बस एक आभास है।',
    dja: '静かな水に休む2艘の舟。その向こうの港は、気配しかありません。',
  },
  pines: {
    en: 'Pine fog',
    fr: 'Sapins dans la brume',
    de: 'Kiefernnebel',
    es: 'Niebla entre pinos',
    hi: 'चीड़ों में धुंध',
    ja: '松林の霧',
    den: 'Rows of pines step back into the cloud, each row paler than the last.',
    dfr: 'Des rangées de sapins reculent dans le nuage, chacune plus pâle que la précédente.',
    dde: 'Reihen von Kiefern treten in die Wolke zurück, jede blasser als die vorige.',
    des: 'Hileras de pinos se adentran en la nube, cada una más pálida que la anterior.',
    dhi: 'चीड़ों की कतारें बादल में पीछे हटती जाती हैं, हर कतार पिछली से ज़्यादा फीकी।',
    dja: '松の列が雲の奥へと退いていきます。一列ごとに、前の列より淡く。',
  },
  dunes: {
    en: 'Dunes',
    fr: 'Dunes',
    de: 'Dünen',
    es: 'Dunas',
    hi: 'टीले',
    ja: '砂丘',
    den: 'Soft dunes under a peach haze, their crests catching a low sun.',
    dfr: 'Des dunes douces sous une brume pêche, leurs crêtes prises par un soleil bas.',
    dde: 'Weiche Dünen unter pfirsichfarbenem Dunst, ihre Kämme im Licht einer tiefen Sonne.',
    des: 'Dunas suaves bajo una bruma color melocotón, sus crestas tocadas por un sol bajo.',
    dhi: 'आड़ू रंग की धुंध के नीचे नरम टीले, उनकी चोटियों पर ढलते सूरज की रोशनी।',
    dja: '桃色のもやの下のなだらかな砂丘。その稜線に低い日が当たっています。',
  },
  islands: {
    en: 'Islands',
    fr: 'Îles',
    de: 'Inseln',
    es: 'Islas',
    hi: 'द्वीप',
    ja: '島々',
    den: 'Small wooded islands on a pink sea, and their reflections.',
    dfr: 'De petites îles boisées sur une mer rose, et leurs reflets.',
    dde: 'Kleine bewaldete Inseln auf einem rosa Meer, und ihre Spiegelbilder.',
    des: 'Pequeñas islas boscosas en un mar rosado, y sus reflejos.',
    dhi: 'गुलाबी समुद्र पर पेड़ों से ढके छोटे द्वीप, और उनके प्रतिबिंब।',
    dja: '薄紅の海に浮かぶ、木々に覆われた小さな島々と、その影。',
  },
  birches: {
    en: 'Birch wood',
    fr: 'Bois de bouleaux',
    de: 'Birkenwald',
    es: 'Bosque de abedules',
    hi: 'बर्च का जंगल',
    ja: '白樺の森',
    den: 'White trunks in falling snow, the far ones only grey lines.',
    dfr: 'Des troncs blancs sous la neige qui tombe, les plus lointains de simples traits gris.',
    dde: 'Weiße Stämme im fallenden Schnee, die fernen nur noch graue Linien.',
    des: 'Troncos blancos bajo la nieve que cae; los lejanos, solo líneas grises.',
    dhi: 'गिरती बर्फ़ में सफ़ेद तने, दूर वाले बस धूसर लकीरें।',
    dja: '降る雪の中の白い幹。遠くの木は灰色の線にすぎません。',
  },
  peaks: {
    en: 'Above the clouds',
    fr: 'Au-dessus des nuages',
    de: 'Über den Wolken',
    es: 'Sobre las nubes',
    hi: 'बादलों के ऊपर',
    ja: '雲の上',
    den: 'Snowy peaks standing out of a sea of cloud.',
    dfr: 'Des sommets enneigés qui sortent d’une mer de nuages.',
    dde: 'Verschneite Gipfel, die aus einem Wolkenmeer ragen.',
    des: 'Cumbres nevadas que asoman de un mar de nubes.',
    dhi: 'बादलों के समुद्र से उभरती बर्फ़ीली चोटियाँ।',
    dja: '雲海からそびえる雪の峰々。',
  },
}
/** Each Mist scene's sound bed. */
export const MIST_AMBIENCE: Record<string, Ambience> = {
  snowfield: 'wind',
  ridges: 'wind',
  harbour: 'water',
  pines: 'wind',
  dunes: 'wind',
  islands: 'water',
  birches: 'wind',
  peaks: 'wind',
}

/** Mist's own music, played live and very soft; the Heron's calmest tracks follow it. */
export const MIST_TRACKS: CollectionTrack[] = [
  live({
    id: 'low-cloud',
    title: {
      en: 'Low cloud',
      fr: 'Nuages bas',
      de: 'Tiefe Wolken',
      es: 'Nubes bajas',
      hi: 'झुके बादल',
      ja: '低い雲',
    },
    scale: 'D major',
  }),
  live({
    id: 'thaw',
    title: {
      en: 'Thaw',
      fr: 'Dégel',
      de: 'Tauwetter',
      es: 'Deshielo',
      hi: 'पिघलती बर्फ़',
      ja: '雪解け',
    },
    scale: 'F lydian',
  }),
]
const MIST_SCENE_TRACK: Record<string, string> = {
  snowfield: 'low-cloud',
  ridges: 'thaw',
  harbour: 'thaw',
  pines: 'low-cloud',
  dunes: 'thaw',
  islands: 'thaw',
  birches: 'low-cloud',
  peaks: 'low-cloud',
}

export const MIST_COLLECTION: Collection = {
  id: 'mist',
  version: 1,
  builtIn: true,
  name: { en: 'Mist', fr: 'Brume', de: 'Nebel', es: 'Bruma', hi: 'धुंध', ja: '霧' },
  description: {
    en: 'Quiet places half lost in fog: snow, ridges, still water. Almost nothing moves.',
    fr: 'Des lieux calmes à moitié perdus dans la brume : neige, crêtes, eau immobile. Presque rien ne bouge.',
    de: 'Stille Orte, halb im Nebel verloren: Schnee, Grate, ruhiges Wasser. Fast nichts bewegt sich.',
    es: 'Lugares tranquilos medio perdidos en la niebla: nieve, crestas, agua quieta. Casi nada se mueve.',
    hi: 'धुंध में आधी खोई शांत जगहें: बर्फ़, पहाड़ियाँ, ठहरा पानी। लगभग कुछ भी नहीं हिलता।',
    ja: '霧に半ば隠れた静かな場所。雪、尾根、静かな水面。動くものはほとんどありません。',
  },
  author: 'Shiro',
  scenes: MIST.map((s) => {
    const n = MIST_NAMES[s.id]!
    return {
      id: s.id,
      name: { en: n.en, fr: n.fr, de: n.de, es: n.es, hi: n.hi, ja: n.ja },
      description: { en: n.den, fr: n.dfr, de: n.dde, es: n.des, hi: n.dhi, ja: n.dja },
      source: { kind: 'painted', painter: 'mist', id: s.id },
      track: MIST_SCENE_TRACK[s.id],
    }
  }),
  music: [
    ...MIST_TRACKS,
    FIRST_LIGHT,
    DOWNLOADED.lotus!,
    DOWNLOADED['first-snow']!,
    DOWNLOADED['moon-on-water']!,
  ],
  keys: 'drops',
  typing: 'ink',
  moods: ['calm', 'nature', 'snow', 'water'],
}

// ------------------------------------------------------------------ Far waters

const FAR_WATERS_NAMES: Record<
  string,
  {
    en: string
    fr: string
    de: string
    es: string
    hi: string
    ja: string
    den: string
    dfr: string
    dde: string
    des: string
    dhi: string
    dja: string
  }
> = {
  crossing: {
    en: 'The crossing',
    fr: 'La traversée',
    de: 'Die Überfahrt',
    es: 'La travesía',
    hi: 'जलयात्रा',
    ja: '船旅',
    den: 'All six waters, one after another through the mist. Your words carry the boat.',
    dfr: 'Les six eaux, l’une après l’autre à travers la brume. Vos mots portent la barque.',
    dde: 'Alle sechs Gewässer, eines nach dem anderen, durch den Nebel. Deine Worte tragen das Boot.',
    des: 'Las seis aguas, una tras otra, a través de la niebla. Tus palabras llevan la barca.',
    dhi: 'धुंध के बीच से, एक के बाद एक, छहों जल। आपके शब्द नाव को आगे ले जाते हैं।',
    dja: '6つの水辺を、霧を抜けてひとつずつ。書いた言葉が舟を運びます。',
  },
  lotus: {
    en: 'Lotus sea',
    fr: 'Mer de lotus',
    de: 'Lotusmeer',
    es: 'Mar de lotos',
    hi: 'कमल सागर',
    ja: '蓮の海',
    den: 'Dawn among lotus taller than the boat, and leaves as wide as rooms.',
    dfr: 'L’aube parmi des lotus plus hauts que la barque, et des feuilles larges comme des chambres.',
    dde: 'Morgengrauen zwischen Lotus, höher als das Boot, und Blättern so groß wie Zimmer.',
    des: 'Amanecer entre lotos más altos que la barca y hojas tan grandes como habitaciones.',
    dhi: 'नाव से भी ऊँचे कमलों के बीच भोर, और कमरों जितने चौड़े पत्ते।',
    dja: '舟より背の高い蓮と、部屋ほどもある葉に囲まれた夜明け。',
  },
  islands: {
    en: 'Sky islands',
    fr: 'Îles du ciel',
    de: 'Himmelsinseln',
    es: 'Islas del cielo',
    hi: 'आसमानी द्वीप',
    ja: '空の島',
    den: 'Noon under islands that hang in the air and pour into the sea.',
    dfr: 'Midi sous des îles suspendues dans l’air, qui se déversent dans la mer.',
    dde: 'Mittag unter Inseln, die in der Luft hängen und sich ins Meer ergießen.',
    des: 'Mediodía bajo islas que cuelgan en el aire y se vierten en el mar.',
    dhi: 'हवा में लटके और समुद्र में झरते द्वीपों के नीचे दोपहर।',
    dja: '宙に浮かび、海へと水を注ぐ島々の下の昼。',
  },
  blades: {
    en: 'The fallen blades',
    fr: 'Les lames tombées',
    de: 'Die gefallenen Klingen',
    es: 'Las espadas caídas',
    hi: 'गिरी हुई तलवारें',
    ja: '倒れた剣',
    den: 'A misty afternoon where the swords of giants stand in the shallows.',
    dfr: 'Un après-midi de brume où les épées des géants se dressent dans l’eau.',
    dde: 'Ein nebliger Nachmittag, an dem die Schwerter von Riesen im seichten Wasser stehen.',
    des: 'Una tarde de niebla en la que las espadas de los gigantes se alzan en los bajíos.',
    dhi: 'धुंध भरी एक दोपहर, जहाँ उथले पानी में दानवों की तलवारें खड़ी हैं।',
    dja: '巨人たちの剣が浅瀬に突き立つ、霧の午後。',
  },
  gates: {
    en: 'Vermilion gates',
    fr: 'Portes vermillon',
    de: 'Zinnoberrote Tore',
    es: 'Puertas bermellón',
    hi: 'सिंदूरी द्वार',
    ja: '朱の門',
    den: 'Sunset through red gates that stand in the sea, stone lanterns at their feet.',
    dfr: 'Le couchant à travers des portes rouges dressées dans la mer, des lanternes de pierre à leurs pieds.',
    dde: 'Sonnenuntergang durch rote Tore, die im Meer stehen, Steinlaternen zu ihren Füßen.',
    des: 'Atardecer a través de puertas rojas que se alzan en el mar, con faroles de piedra a sus pies.',
    dhi: 'समुद्र में खड़े लाल द्वारों के बीच से सूर्यास्त, उनके पैरों में पत्थर के दीये।',
    dja: '海に立つ赤い門越しの夕日。足もとには石灯籠。',
  },
  glowcaps: {
    en: 'Glowcap wood',
    fr: 'Bois des lueurs',
    de: 'Leuchtpilzwald',
    es: 'Bosque de setas luminosas',
    hi: 'चमकते कुकुरमुत्तों का जंगल',
    ja: '光るキノコの森',
    den: 'Night in a wood of mushrooms as tall as towers, lit from inside.',
    dfr: 'La nuit dans un bois de champignons hauts comme des tours, éclairés du dedans.',
    dde: 'Nacht in einem Wald aus Pilzen, hoch wie Türme, von innen erleuchtet.',
    des: 'Noche en un bosque de setas altas como torres, iluminadas desde dentro.',
    dhi: 'मीनारों जितने ऊँचे, भीतर से रोशन कुकुरमुत्तों के जंगल में रात।',
    dja: '塔ほども高く、内側から光るキノコの森の夜。',
  },
  moon: {
    en: 'Moon gates',
    fr: 'Portes de lune',
    de: 'Mondtore',
    es: 'Puertas de la luna',
    hi: 'चंद्र द्वार',
    ja: '月の門',
    den: 'Rings of stone under a moon too large, paper lanterns on the water, whales in the sky.',
    dfr: 'Des anneaux de pierre sous une lune trop grande, des lanternes sur l’eau, des baleines dans le ciel.',
    dde: 'Steinringe unter einem zu großen Mond, Papierlaternen auf dem Wasser, Wale am Himmel.',
    des: 'Anillos de piedra bajo una luna demasiado grande, faroles de papel en el agua, ballenas en el cielo.',
    dhi: 'बहुत बड़े चाँद के नीचे पत्थर के छल्ले, पानी पर काग़ज़ की लालटेनें, आसमान में व्हेल।',
    dja: '大きすぎる月の下の石の輪、水に浮かぶ紙灯籠、空を泳ぐ鯨。',
  },
}
/** Each place's sound bed; the crossing takes the bed of the place it is passing through. */
export const FAR_WATERS_AMBIENCE: Record<WatersWorldId, Ambience> = {
  lotus: 'water',
  islands: 'wind',
  blades: 'wind',
  gates: 'water',
  glowcaps: 'night',
  moon: 'night',
}
/** Far waters' own music, played live and very soft; the Heron's calmest tracks follow it. */
export const FAR_WATERS_TRACKS: CollectionTrack[] = [
  live({
    id: 'far-waters',
    title: {
      en: 'Far waters',
      fr: 'Eaux lointaines',
      de: 'Ferne Gewässer',
      es: 'Aguas lejanas',
      hi: 'सुदूर जल',
      ja: 'はるかな水辺',
    },
    scale: 'A major',
  }),
  live({
    id: 'by-lantern',
    title: {
      en: 'By lantern',
      fr: 'À la lanterne',
      de: 'Im Laternenschein',
      es: 'A la luz del farol',
      hi: 'लालटेन की रोशनी में',
      ja: 'ランタンの灯りで',
    },
    scale: 'Eb major',
  }),
]
const FAR_WATERS_SCENE_TRACK: Record<string, string> = {
  crossing: 'far-waters',
  lotus: 'far-waters',
  islands: 'far-waters',
  blades: 'by-lantern',
  gates: 'far-waters',
  glowcaps: 'by-lantern',
  moon: 'by-lantern',
}

export const FAR_WATERS_COLLECTION: Collection = {
  id: 'far-waters',
  version: 1,
  builtIn: true,
  name: {
    en: 'Far waters',
    fr: 'Eaux lointaines',
    de: 'Ferne Gewässer',
    es: 'Aguas lejanas',
    hi: 'सुदूर जल',
    ja: 'はるかな水辺',
  },
  description: {
    en: 'A small boat, a lantern and the heron, drifting through waters no map shows. Your words carry it.',
    fr: 'Une barque, une lanterne et le héron, à la dérive sur des eaux qu’aucune carte ne montre. Vos mots la portent.',
    de: 'Ein kleines Boot, eine Laterne und der Reiher, unterwegs auf Gewässern, die keine Karte zeigt. Deine Wörter tragen es.',
    es: 'Una barca, un farol y la garza, a la deriva por aguas que ningún mapa muestra. Tus palabras la llevan.',
    hi: 'एक छोटी नाव, एक लालटेन और बगुला, ऐसे जल में बहते हुए जिसे कोई नक्शा नहीं दिखाता। आपके शब्द उसे आगे ले जाते हैं।',
    ja: '小さな舟とランタン、そしてサギ。どの地図にも載っていない水辺を漂います。舟を運ぶのは書いた言葉です。',
  },
  author: 'Shiro',
  scenes: FAR_WATERS_SCENES.map((id) => {
    const n = FAR_WATERS_NAMES[id]!
    return {
      id,
      name: { en: n.en, fr: n.fr, de: n.de, es: n.es, hi: n.hi, ja: n.ja },
      description: { en: n.den, fr: n.dfr, de: n.dde, es: n.des, hi: n.dhi, ja: n.dja },
      source: { kind: 'painted', painter: 'waters', id },
      track: FAR_WATERS_SCENE_TRACK[id],
    }
  }),
  music: [
    ...FAR_WATERS_TRACKS,
    ...MIST_TRACKS,
    FIRST_LIGHT,
    DOWNLOADED.lotus!,
    DOWNLOADED['moon-on-water']!,
  ],
  keys: 'drops',
  typing: 'ink',
  font: { kind: 'standard', id: 'cormorant' },
  // The boat sits right of the middle, so the page leans left.
  page: { x: 0.3 },
  moods: ['calm', 'water', 'nature', 'night', 'warm'],
}

// ------------------------------------------------------------------ After hours

const AFTER_HOURS_NAMES: Record<
  string,
  {
    en: string
    fr: string
    de: string
    es: string
    hi: string
    ja: string
    den: string
    dfr: string
    dde: string
    des: string
    dhi: string
    dja: string
  }
> = {
  tram: {
    en: 'Night tram',
    fr: 'Tram de nuit',
    de: 'Nachttram',
    es: 'Tranvía nocturno',
    hi: 'रात की ट्राम',
    ja: '夜の路面電車',
    den: 'Inside the last tram: the town slides past the rain on the glass.',
    dfr: 'Dans le dernier tram : la ville défile derrière la pluie sur la vitre.',
    dde: 'In der letzten Tram: Die Stadt gleitet hinter dem Regen auf der Scheibe vorbei.',
    des: 'Dentro del último tranvía: la ciudad desfila tras la lluvia en el cristal.',
    dhi: 'आख़िरी ट्राम के अंदर: शीशे पर बारिश के पार शहर सरकता जाता है।',
    dja: '最終の路面電車の中。窓ガラスの雨の向こうを、街が流れていきます。',
  },
  laundromat: {
    en: 'Laundromat',
    fr: 'Laverie',
    de: 'Waschsalon',
    es: 'Lavandería',
    hi: 'लॉन्ड्रोमैट',
    ja: 'コインランドリー',
    den: 'Machines turning under the neon. The middle one spins faster as you type.',
    dfr: 'Des machines qui tournent sous le néon. Celle du milieu accélère quand vous tapez.',
    dde: 'Maschinen drehen sich unter dem Neon. Die mittlere schleudert schneller, wenn du tippst.',
    des: 'Lavadoras girando bajo el neón. La del medio centrifuga más rápido cuando escribes.',
    dhi: 'नियॉन के नीचे घूमती मशीनें। आपके टाइप करते ही बीच वाली और तेज़ घूमती है।',
    dja: 'ネオンの下で回る洗濯機。打つほどに、真ん中の一台が速く回ります。',
  },
  noodles: {
    en: 'Noodle counter',
    fr: 'Comptoir à nouilles',
    de: 'Nudeltresen',
    es: 'Barra de fideos',
    hi: 'नूडल काउंटर',
    ja: '麺屋のカウンター',
    den: 'Steam from two bowls, paper lanterns, rain in the doorway.',
    dfr: 'La vapeur de deux bols, des lanternes, la pluie dans l’embrasure.',
    dde: 'Dampf aus zwei Schalen, Papierlaternen, Regen im Eingang.',
    des: 'Vapor de dos cuencos, faroles de papel, lluvia en la entrada.',
    dhi: 'दो कटोरों से उठती भाप, काग़ज़ की लालटेनें, दरवाज़े पर बारिश।',
    dja: '2つの丼から立つ湯気、提灯、戸口の雨。',
  },
  bookshop: {
    en: 'Bookshop after closing',
    fr: 'Librairie fermée',
    de: 'Buchladen nach Ladenschluss',
    es: 'Librería tras el cierre',
    hi: 'बंद होने के बाद किताबों की दुकान',
    ja: '閉店後の書店',
    den: 'One green lamp left on, a moth, dust in the light.',
    dfr: 'Une lampe verte restée allumée, un papillon de nuit, de la poussière dans la lumière.',
    dde: 'Eine grüne Lampe brennt noch, eine Motte, Staub im Licht.',
    des: 'Una lámpara verde aún encendida, una polilla, polvo en la luz.',
    dhi: 'जलता रह गया एक हरा लैंप, एक पतंगा, रोशनी में धूल।',
    dja: 'ひとつだけ灯った緑のランプ、一匹の蛾、光の中の埃。',
  },
  rooftop: {
    en: 'Rooftop',
    fr: 'Sur le toit',
    de: 'Dachterrasse',
    es: 'Azotea',
    hi: 'छत',
    ja: '屋上',
    den: 'String lights and a water tank. The skyline fills with lit windows as you write.',
    dfr: 'Des guirlandes et un château d’eau. Les fenêtres s’allument à mesure que vous écrivez.',
    dde: 'Lichterketten und ein Wassertank. Die Skyline füllt sich mit hellen Fenstern, während du schreibst.',
    des: 'Guirnaldas de luces y un depósito de agua. El horizonte se llena de ventanas encendidas mientras escribes.',
    dhi: 'झालर वाली लाइटें और पानी की एक टंकी। आपके लिखते-लिखते क्षितिज रोशन खिड़कियों से भर जाता है।',
    dja: 'ストリングライトと給水タンク。書き進めるほど、街並みに灯る窓が増えていきます。',
  },
  canal: {
    en: 'Canal bridge',
    fr: 'Pont du canal',
    de: 'Kanalbrücke',
    es: 'Puente del canal',
    hi: 'नहर का पुल',
    ja: '運河の橋',
    den: 'Lamps in the water and a heron on its post, waiting for your goal.',
    dfr: 'Des réverbères dans l’eau et un héron sur son poteau, qui attend votre objectif.',
    dde: 'Laternen im Wasser und ein Reiher auf seinem Pfahl, der auf dein Ziel wartet.',
    des: 'Farolas en el agua y una garza en su poste, esperando tu meta.',
    dhi: 'पानी में लैंपों की परछाईं और खंभे पर बैठा एक बगुला, आपके लक्ष्य का इंतज़ार करता हुआ।',
    dja: '水に映る街灯と、杭の上のサギ。目標の達成を待っています。',
  },
  terminus: {
    en: 'Last stop, dawn',
    fr: 'Terminus, l’aube',
    de: 'Endstation, Morgengrauen',
    es: 'Última parada, al alba',
    hi: 'आख़िरी स्टॉप, भोर',
    ja: '終点、夜明け',
    den: 'The end of the line by the sea. The kiosk opens with your words.',
    dfr: 'Le bout de la ligne, au bord de la mer. Le kiosque ouvre avec vos mots.',
    dde: 'Das Ende der Linie am Meer. Der Kiosk öffnet mit deinen Worten.',
    des: 'El final de la línea junto al mar. El quiosco abre con tus palabras.',
    dhi: 'समुद्र किनारे लाइन का आख़िरी छोर। आपके शब्दों के साथ कियोस्क खुलता है।',
    dja: '海辺の終着駅。書いた言葉とともに売店が開きます。',
  },
}
/** Each stop's sound bed. */
export const AFTER_HOURS_AMBIENCE: Record<string, Ambience> = {
  tram: 'rain',
  laundromat: 'rain',
  noodles: 'rain',
  bookshop: 'rain',
  rooftop: 'city',
  canal: 'water',
  terminus: 'water',
}
/** The lofi band's four tunes, played live (synth.ts). */
export const AFTER_HOURS_TRACKS: CollectionTrack[] = [
  live({
    id: 'last-tram',
    title: {
      en: 'Last tram',
      fr: 'Dernier tram',
      de: 'Letzte Tram',
      es: 'Último tranvía',
      hi: 'आख़िरी ट्राम',
      ja: '最終電車',
    },
    scale: 'C major',
  }),
  live({
    id: 'spin-cycle',
    title: {
      en: 'Spin cycle',
      fr: 'Essorage',
      de: 'Schleudergang',
      es: 'Centrifugado',
      hi: 'स्पिन साइकिल',
      ja: '脱水',
    },
    scale: 'C major',
  }),
  live({
    id: 'small-hours',
    title: {
      en: 'Small hours',
      fr: 'Petites heures',
      de: 'Frühe Stunden',
      es: 'Altas horas',
      hi: 'देर रात',
      ja: '夜更け',
    },
    scale: 'Eb major',
  }),
  live({
    id: 'dawn-bell',
    title: {
      en: 'Dawn bell',
      fr: 'Cloche de l’aube',
      de: 'Morgenglocke',
      es: 'Campana del alba',
      hi: 'भोर की घंटी',
      ja: '夜明けの鐘',
    },
    scale: 'G major',
  }),
]
const AFTER_HOURS_SCENE_TRACK: Record<string, string> = {
  tram: 'last-tram',
  laundromat: 'spin-cycle',
  noodles: 'spin-cycle',
  bookshop: 'small-hours',
  rooftop: 'small-hours',
  canal: 'last-tram',
  terminus: 'dawn-bell',
}

export const AFTER_HOURS_COLLECTION: Collection = {
  id: 'after-hours',
  version: 1,
  builtIn: true,
  name: {
    en: 'After hours',
    fr: 'Après minuit',
    de: 'Nach Mitternacht',
    es: 'Pasada la medianoche',
    hi: 'आधी रात के बाद',
    ja: '深夜の街',
  },
  description: {
    en: 'Lofi on the night tram: seven stops in a pixel town that lights up as you write.',
    fr: 'Du lofi dans le tram de nuit : sept arrêts dans une ville en pixels qui s’allume à mesure que vous écrivez.',
    de: 'Lofi in der Nachttram: sieben Haltestellen in einer Pixelstadt, die beim Schreiben aufleuchtet.',
    es: 'Lofi en el tranvía nocturno: siete paradas en una ciudad de píxeles que se ilumina mientras escribes.',
    hi: 'रात की ट्राम में लोफ़ाई: पिक्सेल शहर में सात स्टॉप, जो आपके लिखते-लिखते रोशन होता जाता है।',
    ja: '夜の路面電車でLo-Fi。書くほどに灯りがともるピクセルの街の、7つの停留所。',
  },
  author: 'Shiro',
  scenes: AFTER_HOURS.map((s) => {
    const n = AFTER_HOURS_NAMES[s.id]!
    return {
      id: s.id,
      name: { en: n.en, fr: n.fr, de: n.de, es: n.es, hi: n.hi, ja: n.ja },
      description: { en: n.den, fr: n.dfr, de: n.dde, es: n.des, hi: n.dhi, ja: n.dja },
      source: { kind: 'painted', painter: 'lofi', id: s.id },
      light: true,
      track: AFTER_HOURS_SCENE_TRACK[s.id],
    }
  }),
  music: AFTER_HOURS_TRACKS,
  keys: 'felt',
  typing: 'ink',
  font: { kind: 'standard', id: 'lato' },
  moods: ['night', 'city', 'rain', 'warm'],
}

/** My space: Shiro's paper, or what the writer brings (stored on this device, see myspace.ts). */
export const MY_SPACE_COLLECTION: Collection = {
  id: 'my-space',
  version: 1,
  builtIn: true,
  name: {
    en: 'My space',
    fr: 'Mon espace',
    de: 'Mein Bereich',
    es: 'Mi espacio',
    hi: 'मेरी जगह',
    ja: 'マイスペース',
  },
  description: {
    en: 'Your own picture, video or animated page, with Shiro’s sounds or your music.',
    fr: 'Votre image, vidéo ou page animée, avec les sons de Shiro ou votre musique.',
    de: 'Dein eigenes Bild, Video oder deine animierte Seite, mit Shiros Klängen oder deiner Musik.',
    es: 'Tu propia imagen, vídeo o página animada, con los sonidos de Shiro o tu música.',
    hi: 'आपका अपना चित्र, वीडियो या एनिमेटेड पेज, Shiro की ध्वनियों या आपके संगीत के साथ।',
    ja: '自分の画像、動画、アニメーションページに、Shiroのサウンドか自分の音楽を添えて。',
  },
  author: 'Shiro',
  scenes: [
    {
      id: 'paper',
      name: { en: 'Paper', fr: 'Papier', de: 'Papier', es: 'Papel', hi: 'कागज़', ja: '紙' },
      source: { kind: 'painted', painter: 'paper', id: 'paper' },
    },
  ],
  // Three of Still Water's calmest tracks: the one in the app, then two to download.
  music: [FIRST_LIGHT, DOWNLOADED.lotus!, DOWNLOADED['first-snow']!],
  keys: 'drops',
  typing: 'ink',
  moods: ['calm'],
}

/**
 * The built-in nooks every Shiro Cloud plan includes, Core too (docs/extras.md, decided
 * 2026-11-24), each with the backdrop that stays free for everyone. Without a plan a nook narrows
 * to that backdrop and its track; the writer's picks are kept for when a plan comes back. The
 * Heron, Mist and My space are free whole; Midnight train and Blue hour are sold on their own.
 * Far waters keeps its first place free, not the crossing, which goes through all six.
 */
export const IN_PLAN: Readonly<Record<string, string>> = {
  'far-waters': 'lotus',
  hacker: HACKER[0]!.id,
  synthwave: SYNTHWAVE[0]!.id,
  monet: MONET[0]!.id,
  'after-hours': AFTER_HOURS[0]!.id,
}

export const BUILT_IN: Collection[] = [
  STILL_WATER_COLLECTION,
  FAR_WATERS_COLLECTION,
  HACKER_COLLECTION,
  SYNTHWAVE_COLLECTION,
  MONET_COLLECTION,
  MIST_COLLECTION,
  AFTER_HOURS_COLLECTION,
  MY_SPACE_COLLECTION,
]
