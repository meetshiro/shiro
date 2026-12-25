// Word frequency, an example Shiro plugin. A real plugin imports definePlugin from @shiro/sdk and
// bundles it; this one carries the few lines of the protocol it needs, so it runs as it is.
;(() => {
  let next = 1
  const waiting = new Map()
  const handlers = {}
  const send = (m) => self.postMessage(Object.assign({ shiro: 1 }, m))
  const call = (method, params) =>
    new Promise((resolve, reject) => {
      const id = next++
      waiting.set(id, { resolve, reject })
      send({ kind: 'call', id, method, params })
    })
  self.addEventListener('message', async (e) => {
    const m = e.data
    if (!m || m.shiro !== 1) return
    if (m.kind === 'result') {
      const w = waiting.get(m.id)
      waiting.delete(m.id)
      if (w && m.error !== undefined) w.reject(new Error(m.error))
      else if (w) w.resolve(m.value)
      return
    }
    try {
      const h = handlers[m.method]
      if (!h) throw new Error('Unknown method: ' + m.method)
      send({ kind: 'result', id: m.id, value: await h(m.params) })
    } catch (err) {
      send({ kind: 'result', id: m.id, error: String(err && err.message) })
    }
  })

  const STOP = new Set(
    'the a an and or but of to in on at for with as is was were be been it its he she they them his her their i you we that this from by not had have has le la les un une des et ou de du au aux en dans sur pour par avec est était il elle ils elles son sa ses leur que qui ne pas'.split(
      ' ',
    ),
  )
  async function counts() {
    const rows = await call('outline')
    const tally = new Map()
    for (const r of rows) {
      const s = await call('scene', { id: r.id })
      for (const w of s.body.toLowerCase().match(/\p{L}[\p{L}’'-]*/gu) || [])
        if (w.length > 2 && !STOP.has(w)) tally.set(w, (tally.get(w) || 0) + 1)
    }
    return [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }

  const commands = {
    'top-words': async () => {
      const top = (await counts()).slice(0, 5)
      await call('notify', {
        text: top.map(([w, n]) => w + ' (' + n + ')').join(', ') || 'No words yet.',
      })
    },
  }
  const exporters = {
    csv: async () => ({
      data: 'word,count\n' + (await counts()).map(([w, n]) => w + ',' + n).join('\n') + '\n',
    }),
  }
  handlers.command = async (p) => (await commands[p.id](), null)
  handlers.export = (p) => exporters[p.id]()
  call('ready', { commands: Object.keys(commands), exporters: Object.keys(exporters) })
})()
