// The trailer view: an MCP Apps page. It calls the plugin's tools through Shiro and never reaches
// the network itself.
;(() => {
  let next = 0
  const pending = new Map()
  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = ++next
      pending.set(id, { resolve, reject })
      parent.postMessage({ jsonrpc: '2.0', id, method, params }, '*')
    })
  const call = async (name, args) => {
    const r = await rpc('tools/call', { name, arguments: args || {} })
    if (r.isError) throw new Error((r.content && r.content[0] && r.content[0].text) || 'Failed')
    return r.structuredContent || JSON.parse(r.content[0].text)
  }
  addEventListener('message', (e) => {
    if (e.source !== parent) return
    const m = e.data
    if (!m || m.jsonrpc !== '2.0') return
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id)
      pending.delete(m.id)
      if (m.error) p.reject(new Error(m.error.message))
      else p.resolve(m.result)
    } else if (m.method === 'ui/notifications/tool-result' && m.params.structuredContent) {
      render(m.params.structuredContent)
    }
  })

  let fr = false
  const say = (en, frText) => (fr ? frText : en)
  const $ = (id) => document.getElementById(id)
  const status = (text) => ($('status').textContent = text || '')
  let state = { shots: [] }

  async function run(label, work) {
    status(label)
    document.body.setAttribute('aria-busy', 'true')
    try {
      render(await work())
      status('')
    } catch (err) {
      status(err.message)
    } finally {
      document.body.removeAttribute('aria-busy')
    }
  }

  function render(t) {
    state = t
    const list = $('shots')
    list.textContent = ''
    t.shots.forEach((shot, i) => {
      const li = document.createElement('li')
      const media = shot.clip ? document.createElement('video') : document.createElement('img')
      media.className = 'frame'
      if (shot.clip) {
        media.src = shot.clip
        media.muted = true
        media.loop = true
        media.autoplay = true
      } else if (shot.image) {
        media.src = shot.image
        media.alt = shot.text
      }
      const text = document.createElement('p')
      text.textContent = `${i + 1}. ${shot.text}`
      const row = document.createElement('div')
      row.className = 'row'
      const image = document.createElement('button')
      image.textContent = shot.image
        ? say('New image', 'Nouvelle image')
        : say('Make the image', 'Faire l’image')
      image.onclick = () =>
        run(say('Making the image', 'Image en cours'), () => call('frame', { shot: i }))
      row.append(image)
      if (shot.image) {
        const clip = document.createElement('button')
        clip.textContent = say('Make the clip', 'Faire le clip')
        clip.onclick = () =>
          run(say('Making the clip', 'Clip en cours'), () => call('clip', { shot: i }))
        row.append(clip)
      }
      li.append(media, text, row)
      list.append(li)
    })
    $('play').hidden = !t.shots.length || !t.shots.every((s) => s.clip)
  }

  // The short: every clip one after the other.
  $('play').onclick = () => {
    const clips = state.shots.map((s) => s.clip).filter(Boolean)
    const player = $('player')
    let i = 0
    player.hidden = false
    player.onended = () => {
      i += 1
      if (i < clips.length) {
        player.src = clips[i]
        player.play()
      }
    }
    player.src = clips[0]
    player.play()
  }
  $('write').onclick = () =>
    run(say('Writing the shot list', 'Liste de plans en cours'), () => call('shots'))

  ;(async () => {
    const init = await rpc('ui/initialize', {
      protocolVersion: '2025-06-18',
      appInfo: { name: 'Book trailer', version: '0.1.0' },
      appCapabilities: {},
    })
    fr = (init.hostContext && init.hostContext.locale) === 'fr'
    document
      .querySelectorAll('[data-en]')
      .forEach((el) => (el.textContent = fr ? el.dataset.fr : el.dataset.en))
    parent.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/initialized' }, '*')
    render(await call('state'))
  })()
})()
