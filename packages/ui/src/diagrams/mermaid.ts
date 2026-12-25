import type { MermaidConfig } from 'mermaid'

/**
 * Diagrams (docs/world/README.md, "Diagrams and mind maps"): a fenced ```mermaid block draws in
 * Shiro's ink (option D3 A): filled shapes with no outline, thin lines and the interface face, in
 * the theme's own colours. Mermaid is large, so it loads the first time a diagram draws.
 */

type Mermaid = (typeof import('mermaid'))['default']
let loading: Promise<Mermaid> | null = null
let configured = ''
let seq = 0

const raw = (name: string) =>
  typeof document !== 'undefined'
    ? getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    : ''

let probe: CanvasRenderingContext2D | null | undefined
/**
 * A colour token as plain rgb that Mermaid can compute with: tokens may be `color-mix()` or
 * see-through, so the colour is painted over the sheet and read back.
 */
function solid(value: string): string | undefined {
  if (!value) return undefined
  probe ??=
    typeof document !== 'undefined'
      ? document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      : null
  if (!probe) return value
  probe.globalCompositeOperation = 'source-over'
  probe.fillStyle = raw('--sheet') || 'white'
  probe.fillRect(0, 0, 1, 1)
  probe.fillStyle = value
  probe.fillRect(0, 0, 1, 1)
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data
  return `rgb(${r}, ${g}, ${b})`
}

/** A token's value; none outside the app (tests), where Mermaid's own colours stand. */
const css = (name: string, fallback?: string): string | undefined =>
  (name.startsWith('--font') ? raw(name) : solid(raw(name))) || fallback

const defined = (o: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))

/** The theme's colours as Mermaid's variables, read when a diagram draws. */
function themeConfig(): MermaidConfig {
  const ink = css('--ink')
  const muted = css('--ink-muted')
  const faint = css('--ink-faint')
  const fill = css('--sheet-sunken')
  const hover = css('--hover')
  const sheet = css('--sheet')
  const line = css('--line-strong')
  const accent = css('--ai-soft')
  const font = css('--font-sans', 'Figtree, "Helvetica Neue", Arial, sans-serif')
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    // Flat shapes in ink, with no drop shadows (Mermaid's "neo" look has them).
    look: 'classic',
    fontFamily: font,
    themeVariables: defined({
      fontFamily: font,
      fontSize: '13px',
      background: sheet,
      primaryColor: hover,
      primaryBorderColor: hover,
      primaryTextColor: ink,
      secondaryColor: fill,
      secondaryBorderColor: fill,
      secondaryTextColor: ink,
      tertiaryColor: accent,
      tertiaryBorderColor: accent,
      tertiaryTextColor: ink,
      lineColor: faint,
      textColor: ink,
      mainBkg: hover,
      nodeBorder: hover,
      clusterBkg: fill,
      clusterBorder: fill,
      titleColor: ink,
      edgeLabelBackground: sheet,
      noteBkgColor: accent,
      noteBorderColor: accent,
      noteTextColor: ink,
      actorBkg: hover,
      actorBorder: hover,
      actorTextColor: ink,
      actorLineColor: line,
      signalColor: muted,
      signalTextColor: ink,
      labelBoxBkgColor: hover,
      labelBoxBorderColor: hover,
      labelTextColor: ink,
      loopTextColor: muted,
      sequenceNumberColor: sheet,
      // Timelines, journeys and pies take the label colours, softened by the theme.
      cScale0: hover,
      cScale1: fill,
      cScale2: accent,
      git0: faint,
      pie1: css('--label-indigo'),
      pie2: css('--label-moss'),
      pie3: css('--label-ochre'),
      pie4: css('--label-plum'),
      pie5: css('--label-slate'),
      pie6: css('--label-vermilion'),
      pieStrokeColor: sheet,
      pieOuterStrokeColor: sheet,
    }),
    flowchart: { curve: 'basis', htmlLabels: false, padding: 12 },
  }
}

async function mermaid(): Promise<Mermaid> {
  loading ??= import('mermaid').then((m) => m.default)
  const m = await loading
  const config = themeConfig()
  const key = JSON.stringify(config)
  if (key !== configured) {
    m.initialize(config)
    configured = key
  }
  return m
}

export interface Drawn {
  svg?: string
  /** What Mermaid says is wrong, in its words. */
  error?: string
}

/** Draws a diagram's code as SVG, in the theme open now. */
export async function drawDiagram(code: string): Promise<Drawn> {
  if (!code.trim()) return {}
  try {
    const m = await mermaid()
    const { svg } = await m.render(`shiro-diagram-${++seq}`, code)
    return { svg }
  } catch (e) {
    // Mermaid leaves its error drawing in the page; take it out.
    document.getElementById(`dshiro-diagram-${seq}`)?.remove()
    const msg = e instanceof Error ? e.message : String(e)
    return { error: msg.split('\n').slice(0, 3).join(' ').trim() }
  }
}

/** The slash menu's starters (option D4 A), in the book's language. */
export const DIAGRAM_STARTERS = ['flowchart', 'timeline', 'family', 'sequence'] as const
export type DiagramStarter = (typeof DIAGRAM_STARTERS)[number]

const STARTERS: Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', Record<DiagramStarter, string>> = {
  en: {
    flowchart:
      'flowchart LR\n  A[The flood] --> B[The Accord]\n  B --> C[House Vey]\n  B --> D[House Orme]',
    timeline:
      'timeline\n  title Timeline\n  Year 1 : The flood\n  Year 3 : The Accord\n  Year 12 : The Accord fails',
    family:
      'flowchart TD\n  T[Teodor Vey] --- M[Mara Vey]\n  T --- J[Joss Vey]\n  A[Alba Orme] --- M',
    sequence:
      'sequenceDiagram\n  Mara->>Joss: You’re late\n  Joss-->>Mara: The ferry is gone\n  Note over Mara,Joss: The storm breaks',
  },
  fr: {
    flowchart:
      'flowchart LR\n  A[La crue] --> B[Le pacte]\n  B --> C[Maison Vey]\n  B --> D[Maison Orme]',
    timeline:
      'timeline\n  title Chronologie\n  An 1 : La crue\n  An 3 : Le pacte\n  An 12 : Le pacte se rompt',
    family:
      'flowchart TD\n  T[Teodor Vey] --- M[Mara Vey]\n  T --- J[Joss Vey]\n  A[Alba Orme] --- M',
    sequence:
      'sequenceDiagram\n  Mara->>Joss: Tu es en retard\n  Joss-->>Mara: Le bac est parti\n  Note over Mara,Joss: La tempête éclate',
  },
  de: {
    flowchart:
      'flowchart LR\n  A[Die Flut] --> B[Der Pakt]\n  B --> C[Haus Vey]\n  B --> D[Haus Orme]',
    timeline:
      'timeline\n  title Zeitleiste\n  Jahr 1 : Die Flut\n  Jahr 3 : Der Pakt\n  Jahr 12 : Der Pakt zerbricht',
    family:
      'flowchart TD\n  T[Teodor Vey] --- M[Mara Vey]\n  T --- J[Joss Vey]\n  A[Alba Orme] --- M',
    sequence:
      'sequenceDiagram\n  Mara->>Joss: Du bist spät dran\n  Joss-->>Mara: Die Fähre ist weg\n  Note over Mara,Joss: Der Sturm bricht los',
  },
  es: {
    flowchart:
      'flowchart LR\n  A[La riada] --> B[El pacto]\n  B --> C[Casa Vey]\n  B --> D[Casa Orme]',
    timeline:
      'timeline\n  title Cronología\n  Año 1 : La riada\n  Año 3 : El pacto\n  Año 12 : El pacto se rompe',
    family:
      'flowchart TD\n  T[Teodor Vey] --- M[Mara Vey]\n  T --- J[Joss Vey]\n  A[Alba Orme] --- M',
    sequence:
      'sequenceDiagram\n  Mara->>Joss: Llegas tarde\n  Joss-->>Mara: El ferri se ha ido\n  Note over Mara,Joss: Estalla la tormenta',
  },
  hi: {
    flowchart: 'flowchart LR\n  A[बाढ़] --> B[समझौता]\n  B --> C[Vey घराना]\n  B --> D[Orme घराना]',
    timeline:
      'timeline\n  title टाइमलाइन\n  वर्ष 1 : बाढ़\n  वर्ष 3 : समझौता\n  वर्ष 12 : समझौता टूट जाता है',
    family:
      'flowchart TD\n  T[Teodor Vey] --- M[Mara Vey]\n  T --- J[Joss Vey]\n  A[Alba Orme] --- M',
    sequence:
      'sequenceDiagram\n  Mara->>Joss: तुम्हें देर हो गई\n  Joss-->>Mara: फ़ेरी जा चुकी है\n  Note over Mara,Joss: तूफ़ान टूट पड़ता है',
  },
  ja: {
    flowchart: 'flowchart LR\n  A[洪水] --> B[盟約]\n  B --> C[Vey家]\n  B --> D[Orme家]',
    timeline:
      'timeline\n  title タイムライン\n  1年目 : 洪水\n  3年目 : 盟約\n  12年目 : 盟約が破れる',
    family:
      'flowchart TD\n  T[Teodor Vey] --- M[Mara Vey]\n  T --- J[Joss Vey]\n  A[Alba Orme] --- M',
    sequence:
      'sequenceDiagram\n  Mara->>Joss: 遅刻だぞ\n  Joss-->>Mara: フェリーはもう出た\n  Note over Mara,Joss: 嵐が襲う',
  },
}

export function starterCode(
  kind: DiagramStarter,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): string {
  return STARTERS[lang][kind]
}

/** A fenced block for the starter, as it goes in a file. */
export const starterBlock = (
  kind: DiagramStarter,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
) => `\`\`\`mermaid\n${starterCode(kind, lang)}\n\`\`\``
