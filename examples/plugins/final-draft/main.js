/* global definePlugin */
// Final Draft export: each scene becomes a scene heading, then its paragraphs become action,
// character cues and dialogue. Lines in capitals are cues; a line in brackets is a parenthetical.
definePlugin((shiro) => {
  const esc = (s) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const para = (type, text) => `    <Paragraph Type="${type}"><Text>${esc(text)}</Text></Paragraph>`
  const plain = (s) => s.replace(/[*_`]/g, '').trim()

  /** One scene's body as Final Draft paragraphs. */
  function paragraphs(body) {
    const out = []
    let speaking = false
    for (const raw of body.split(/\n+/)) {
      const line = plain(raw)
      if (!line) continue
      if (/^(INT|EXT|INT\/EXT|I\/E)[ .]/.test(line)) {
        out.push(para('Scene Heading', line))
        speaking = false
      } else if (/^[A-ZÀ-Ý0-9 .'’-]{2,40}( \((V\.O\.|O\.S\.|CONT'D)\))?$/.test(line)) {
        out.push(para('Character', line))
        speaking = true
      } else if (speaking && /^\(.*\)$/.test(line)) {
        out.push(para('Parenthetical', line))
      } else if (speaking) {
        out.push(para('Dialogue', line))
        speaking = false
      } else {
        out.push(para('Action', line))
      }
    }
    return out
  }

  shiro.exporters.register('fdx', async () => {
    const rows = await shiro.outline()
    const body = []
    for (const r of rows) {
      const s = await shiro.scene(r.id)
      const own = paragraphs(s.body)
      // A scene without its own heading gets one from its title.
      if (!own[0] || !own[0].includes('Scene Heading'))
        body.push(para('Scene Heading', r.title.toUpperCase()))
      body.push(...own)
    }
    return {
      data: [
        '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>',
        '<FinalDraft DocumentType="Script" Template="No" Version="5">',
        '  <Content>',
        ...body,
        '  </Content>',
        '</FinalDraft>',
        '',
      ].join('\n'),
    }
  })
})
