/* global definePlugin */
// Mystery, an example Shiro plugin for story data (docs/analysis section 20): a Clues tracker
// (trackers/clues.md), a script check that every clue the reveal cites is planted before it, and a
// clue board drawn with Shiro's components. The check is deterministic and needs no model: it
// reads the `clue` and `cites` facts the tracker finds or the writer records.
//
// Shiro defines definePlugin in the plugin's worker, so this file runs as it is.
;(() => {
  const norm = (v) =>
    String(v ?? '')
      .trim()
      .toLowerCase()
  const at = (f) => f.scene || f.from

  definePlugin((shiro) => {
    shiro.checks.register('reveal-order', (ctx) => {
      const fr = ctx.language === 'fr'
      const scene = new Map(ctx.scenes.map((s) => [s.id, s]))
      const names = new Map(ctx.entries.map((e) => [e.id, e.name]))
      const planted = new Map()
      for (const f of ctx.facts) {
        if (f.type !== 'clue') continue
        const s = scene.get(at(f))
        if (!s) continue
        const k = norm(f.value)
        const old = planted.get(k)
        if (!old || s.index < old.index) planted.set(k, s)
      }
      const out = []
      for (const f of ctx.facts) {
        if (f.type !== 'cites') continue
        const reveal = scene.get(at(f))
        if (!reveal) continue
        const clue = String(f.value)
        const p = planted.get(norm(clue))
        const who = names.get(f.subject) || f.subject
        if (!p)
          out.push({
            key: `${reveal.id}:${norm(clue)}:never`,
            message: fr
              ? `${who} cite « ${clue} » dans ${reveal.title}, mais le livre ne le montre jamais au lecteur.`
              : `${who} cites “${clue}” in ${reveal.title}, but the book never shows it to the reader.`,
            passages: [{ scene: reveal.id }],
            subjects: [f.subject],
          })
        else if (p.index > reveal.index)
          out.push({
            key: `${reveal.id}:${norm(clue)}:late`,
            message: fr
              ? `${who} cite « ${clue} » dans ${reveal.title}, avant que le lecteur ne le découvre dans ${p.title}.`
              : `${who} cites “${clue}” in ${reveal.title}, before the reader finds it in ${p.title}.`,
            passages: [{ scene: reveal.id }, { scene: p.id }],
            subjects: [f.subject],
          })
      }
      return out
    })

    shiro.views.register('clue-board', async (ui) => {
      const [clues, cites, rows, entries] = await Promise.all([
        shiro.facts.list({ type: 'clue' }),
        shiro.facts.list({ type: 'cites' }),
        shiro.outline(),
        shiro.world.list(),
      ])
      const fr = (await shiro.project()).language === 'fr'
      const title = new Map(rows.map((r) => [r.id, r.title]))
      const name = new Map(entries.map((e) => [e.id, e.name]))
      const cited = new Map()
      for (const f of cites) cited.set(norm(f.value), title.get(at(f)) || '')
      const seen = new Set()
      const table = []
      for (const f of clues) {
        const k = norm(f.value)
        if (seen.has(k)) continue
        seen.add(k)
        table.push([
          String(f.value),
          name.get(f.subject) || f.subject,
          title.get(at(f)) || '',
          cited.get(k) || (fr ? 'Pas encore' : 'Not yet'),
        ])
      }
      if (!table.length)
        return ui.empty({
          title: fr ? 'Aucun indice pour l’instant' : 'No clues yet',
          text: fr
            ? 'Le suivi des indices les trouve dans les scènes, ou notez-en un dans Écrire.'
            : 'The Clues tracker finds them in your scenes, or record one in Write.',
        })
      return ui.stack([
        ui.text(
          fr
            ? `${table.length} indices, ${[...cited.keys()].length} cités dans la révélation.`
            : `${table.length} clues, ${[...cited.keys()].length} cited in the reveal.`,
        ),
        ui.table(
          fr
            ? ['Indice', 'Désigne', 'Posé dans', 'Cité dans']
            : ['Clue', 'Points to', 'Planted in', 'Cited in'],
          table,
        ),
      ])
    })
  })
})()
