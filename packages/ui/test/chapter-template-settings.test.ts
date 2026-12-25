import { setFolderTemplate, setTemplateDefault, templateDefaultsOf } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  defaultTargets,
  libraryList,
  removeTemplate,
  SETTINGS_KINDS,
  templateRows,
} from '../src/components/templates/templateSettings'
import { book, scene, tpl } from './template-fixtures'

// Chapter templates in Settings › Book › Templates (docs/templates/README.md,
// “Templates in Settings” and “Chapter templates”): a kind of its own, with Default for new
// chapters, and Remove from this book clearing the parts that used it, with Undo.

const CHAPTER = `---
template: chapter
name: 'Reveal chapter'
for: [mystery]
scenes:
  - { title: The reveal, pov: cast.detective }
  - { title: The reaction }
---

> Who learns what, and what does it cost them?
`
const chapter = (where: 'own' | 'builtin' = 'own') => tpl('reveal-chapter', CHAPTER, where)

describe('chapter templates in Settings › Book › Templates', () => {
  it('lists them as a kind of their own, before the scenes', () => {
    expect(SETTINGS_KINDS[0]).toBe('chapter')
    const g = templateRows([scene('reveal', 'The reveal'), chapter()], {}, [])
    expect(g.map((x) => x.kind)).toEqual(['chapter', 'scene'])
    expect(g[0]!.rows.map((r) => r.template.id)).toEqual(['reveal-chapter'])
  })

  it('has one switch, Default for new chapters, on when the book’s default names it', () => {
    expect(defaultTargets(chapter(), ['lead'])).toEqual([{ kind: 'chapter' }])
    const [row] = templateRows([chapter()], { chapter: 'reveal-chapter' }, [])[0]!.rows
    expect(row!.switches).toEqual([{ at: { kind: 'chapter' }, key: 'chapter', on: true }])
  })

  it('offers the library’s for the book’s genre in Add from the library', () => {
    expect(libraryList([chapter('builtin')], 'mystery').more.map((t) => t.id)).toEqual([
      'reveal-chapter',
    ])
    expect(libraryList([chapter('builtin')], 'romance').elsewhere.map((t) => t.id)).toEqual([
      'reveal-chapter',
    ])
  })

  it('clears the parts that used it when removed, and Undo gives it back to them', async () => {
    const v = await book()
    await v.fs.mkdir('Templates/Chapters')
    await v.fs.write('Templates/Chapters/reveal-chapter.md', CHAPTER)
    await setTemplateDefault(v, { kind: 'chapter' }, 'reveal-chapter')
    const part = await v.createFolder(v.manuscript.id, 'Part 1', undefined, { part: true })
    await setFolderTemplate(v, part.id, 'chapter', 'reveal-chapter')

    const { removed, undo } = await removeTemplate(v, { kind: 'chapter', id: 'reveal-chapter' })
    expect(removed).toEqual({ defaults: [{ kind: 'chapter' }], folders: [part.id] })
    expect(v.node(part.id)?.meta.chapter_template).toBeUndefined()
    expect(await v.fs.exists('Templates/Chapters/reveal-chapter.md')).toBe(false)

    await undo()
    expect(await v.fs.exists('Templates/Chapters/reveal-chapter.md')).toBe(true)
    expect(templateDefaultsOf(v.project).chapter).toBe('reveal-chapter')
    expect(v.node(part.id)?.meta.chapter_template).toBe('reveal-chapter')
    expect(v.node(part.id)?.meta.template).toBeUndefined()
  })
})
