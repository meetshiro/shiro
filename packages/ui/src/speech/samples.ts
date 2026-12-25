/**
 * What Listen reads in Settings › Editor › Read aloud: one sentence per book language
 * (BOOK_LANGUAGES), so a voice is heard reading prose. Other languages hear their own name.
 */
const SAMPLES: Record<string, string> = {
  en: 'The wind came off the sea and carried salt to the city gates.',
  fr: 'Le vent venait de la mer et portait le sel jusqu’aux portes de la ville.',
  es: 'El viento venía del mar y llevaba la sal hasta las puertas de la ciudad.',
  de: 'Der Wind kam vom Meer und trug das Salz bis an die Tore der Stadt.',
  hi: 'हवा समुद्र की ओर से आई और नमक को शहर के फाटकों तक ले गई।',
  it: 'Il vento veniva dal mare e portava il sale fino alle porte della città.',
  pt: 'O vento vinha do mar e levava o sal até às portas da cidade.',
  nl: 'De wind kwam van zee en droeg het zout tot aan de poorten van de stad.',
  pl: 'Wiatr wiał od morza i niósł sól aż do bram miasta.',
  sv: 'Vinden kom från havet och bar saltet ända fram till stadens portar.',
  ja: '風は海から吹き、塩を町の門まで運んできた。',
  ko: '바람은 바다에서 불어와 소금을 도시의 성문까지 실어 왔다.',
  zh: '风从海上吹来，把盐一直带到城门口。',
}

export function sampleSentence(lang: string): string {
  if (SAMPLES[lang]) return SAMPLES[lang]
  try {
    return new Intl.DisplayNames([lang], { type: 'language' }).of(lang) ?? lang
  } catch {
    return lang
  }
}
