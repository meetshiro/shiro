import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { checkEpub, checkPdf, copyFileName, guessReadingApp, watermarkEpub } from '../src/copies'

// Copies to give (docs/reader-delivery, step 3): checked files and the reader's stamp.

function epub(withCopyright = true) {
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(
      '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    ),
    'OEBPS/content.opf': strToU8(
      '<?xml version="1.0"?><package version="3.0" xmlns="http://www.idpf.org/2007/opf"><metadata><dc:title>The Salt Archive</dc:title></metadata><manifest><item id="t1" href="text/001-title.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="t1"/></spine></package>',
    ),
    'OEBPS/text/001-title.xhtml': strToU8('<html><body><h1>The Salt Archive</h1></body></html>'),
  }
  if (withCopyright)
    files['OEBPS/text/002-copyright.xhtml'] = strToU8(
      '<html><body class="copyright"><p>© 2026 Mara Vell</p></body></html>',
    )
  return zipSync(files)
}

describe('checked files', () => {
  it('knows an EPUB and a PDF', () => {
    expect(checkEpub(epub())).toBe(true)
    // `mimetype` not first: refused.
    const wrong = zipSync({ 'a.txt': strToU8('x'), mimetype: strToU8('application/epub+zip') })
    expect(checkEpub(wrong)).toBe(false)
    expect(checkEpub(strToU8('%PDF-1.7 nope'))).toBe(false)
    expect(checkPdf(strToU8('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n%%EOF\n'))).toBe(true)
    expect(checkPdf(strToU8('%PDF-1.7 cut short'))).toBe(false)
    expect(checkPdf(epub())).toBe(false)
  })
})

describe('the reader’s stamp', () => {
  it('goes on the copyright page and in the OPF, and keeps the EPUB valid', () => {
    const out = watermarkEpub(epub(), 'Camille <D>', 'fr', new Date('2026-11-04T10:00:00Z'))
    expect(checkEpub(out)).toBe(true)
    const files = unzipSync(out)
    const page = strFromU8(files['OEBPS/text/002-copyright.xhtml']!)
    expect(page).toContain('Exemplaire de : Camille &lt;D&gt;')
    expect(page.indexOf('shiro-copy-for')).toBeLessThan(page.indexOf('© 2026'))
    const opf = strFromU8(files['OEBPS/content.opf']!)
    expect(opf).toContain('<meta property="shiro:copy-for">Camille &lt;D&gt;</meta>')
    expect(opf).toContain('<meta property="shiro:copy-date">2026-11-04</meta>')
    expect(opf).toContain('prefix="shiro: https://meetshiro.com/ns/epub#"')
    // The title page is unchanged.
    expect(strFromU8(files['OEBPS/text/001-title.xhtml']!)).not.toContain('Camille')
  })

  it('uses the first page in the spine when there is no copyright page', () => {
    const files = unzipSync(watermarkEpub(epub(false), 'Jo', 'en'))
    expect(strFromU8(files['OEBPS/text/001-title.xhtml']!)).toContain('Copy for Jo')
  })

  it('leaves what is not an EPUB alone', () => {
    const junk = strToU8('not a zip')
    expect(watermarkEpub(junk, 'Jo', 'en')).toBe(junk)
  })
})

describe('the download page', () => {
  it('names files and guesses where the reader reads', () => {
    expect(copyFileName('L’Archive du sel', 'epub')).toBe('LArchive-du-sel.epub')
    expect(copyFileName('***', 'pdf')).toBe('book.pdf')
    expect(guessReadingApp('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)')).toBe('apple')
    expect(guessReadingApp('Mozilla/5.0 (Linux; Android 15)')).toBe('google')
    expect(guessReadingApp('Mozilla/5.0 (X11; Linux x86_64)')).toBe('other')
  })
})
