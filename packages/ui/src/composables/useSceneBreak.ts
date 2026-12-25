import {
  breakLook,
  ORNAMENTS,
  ornamentById,
  ornamentSvg,
  TEXT_BREAKS,
  type BreakLook,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePublishStore } from '../stores/publish'

/** A look for the line between scenes: one of Shiro's ornaments, or text ('' a blank line). */
export type BreakChoice = { ornament: string } | { text: string }

/** Every look the writer can choose, in the order Export › Design shows them. */
export const BREAK_CHOICES: readonly BreakChoice[] = [
  ...ORNAMENTS.map((o) => ({ ornament: o.id })),
  ...TEXT_BREAKS.map((text) => ({ text })),
]

export const lookOf = (c: BreakChoice): BreakLook =>
  'ornament' in c
    ? { kind: 'ornament', ornament: ornamentById(c.ornament)! }
    : { kind: 'text', text: c.text }

/** Text marks match whatever their spaces: an edition's "* * *" is the offered "*\u2003*\u2003*". */
const squeeze = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Whether a choice is the look the book has now. */
export function isLook(c: BreakChoice, look: BreakLook): boolean {
  if ('ornament' in c) return look.kind === 'ornament' && look.ornament.id === c.ornament
  return look.kind === 'text' && squeeze(look.text) === squeeze(c.text)
}

/** A CSS string holding the text, for `content`. */
const cssString = (s: string) => `"${s.replace(/["\\]/g, '\\$&').replace(/\s/g, ' ')}"`

/**
 * The line between scenes as the open book's edition prints it (Publish › Export › Design), for
 * the manuscript to draw its section breaks the same way, and the writer to change it from there.
 * The choice is the book's: every break changes, here and in the export.
 */
export function useSceneBreak() {
  const { t } = useI18n()
  const pub = usePublishStore()
  /** The look shown while the writer points at a choice, before choosing it. */
  const preview = ref<BreakChoice | null>(null)

  const saved = computed(() => breakLook(pub.style.style, pub.settings.sceneBreak))
  const look = computed(() => (preview.value ? lookOf(preview.value) : saved.value))

  /** The look's name, for the toolbar and screen readers. */
  function nameOf(l: BreakLook): string {
    if (l.kind === 'ornament') return t(`publish.export.design.ornaments.${l.ornament.id}`)
    if (l.kind === 'image') return t('write.sceneBreak.picture')
    return squeeze(l.text) || t('publish.export.blankLine')
  }

  /** How the manuscript draws its breaks: a class on the editor and the values it reads. */
  const drawing = computed(() => {
    const l = look.value
    if (l.kind === 'ornament') {
      // A mask: only its shape counts, the break's colour comes from the theme's ink.
      const svg = ornamentSvg(l.ornament, 'black')
      return {
        class: 'break-ornament',
        style: {
          '--break-mask': `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
          '--break-w': `${l.ornament.width / 10}em`,
          '--break-h': `${l.ornament.height / 10}em`,
        },
      }
    }
    // A picture in the project keeps the usual asterisks here; the export draws the picture.
    if (l.kind === 'image') return { class: '', style: {} }
    if (!l.text.trim())
      return { class: 'break-blank', style: { '--break-text': cssString(nameOf(l)) } }
    return { class: '', style: { '--break-text': cssString(l.text) } }
  })

  /** Gives every break in the book this look, as Export › Design does. */
  async function choose(c: BreakChoice) {
    preview.value = null
    if (isLook(c, saved.value)) return
    if ('ornament' in c) await pub.changeStyle({ ornament: c.ornament })
    else await pub.changeStyle({ ornament: undefined, sceneBreak: c.text })
  }

  return { look, saved, preview, drawing, nameOf, choose }
}
