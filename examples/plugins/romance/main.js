/* global definePlugin */
// Romance, Shiro's official plugin for romance (docs/templates, "The Romance genre template").
// The Romance template sets a book up as plain files: beat cards in lanes, each with a slot
// (`beat.first-kiss`), and in project.json the answers and the reader's contract, the scenes
// readers of the genre count on and where they fall. This plugin reads them back:
//
// - two script checks with no model: the reader's contract (every promised scene is in the book,
//   near where readers expect it) and the romance offstage (a long run of scenes outside its lane);
// - two views in Board › Charts: Chemistry (tension and heat across the book, and what the leads
//   long for) and the Trope deck (each trope picked, what readers expect, which of its scenes
//   the book holds);
// - a tracker, Longing and what keeps them apart, marks, a Together field and a Romance pass;
// - three read-only tools for Ask Shiro: the next beat, the contract and the tropes.
//
// Shiro defines definePlugin in the plugin's worker, so this file runs as it is.
;(() => {
  /** Under this many words, a card's scene is still to write: only its prompts are there. */
  const WRITTEN = 150
  /** How far from where readers expect it, in percent of the book, a promised scene may fall. */
  const DRIFT = 20

  const percent = (i, n) => (n > 1 ? Math.round((i / (n - 1)) * 100) : 0)

  definePlugin((shiro) => {
    /** The book, its setup and its outline, each card scene placed in percent of the book. */
    async function book() {
      const [p, rows] = await Promise.all([shiro.project(), shiro.outline()])
      const fr = p.language === 'fr'
      const placed = rows.map((r, i) => ({ ...r, at: percent(i, rows.length) }))
      const bySlot = new Map(placed.filter((r) => r.slot).map((r) => [r.slot, r]))
      return { p, fr, rows: placed, bySlot, setup: p.setup ?? null }
    }

    /** Each promise with the scene that keeps it, where it falls, and whether it is written. */
    function contract(b) {
      return (b.setup?.promises ?? []).map((pr) => {
        const s = b.bySlot.get(pr.slot)
        return {
          name: pr.name,
          slot: pr.slot,
          expected: pr.at,
          scene: s ? { id: s.id, title: s.title, chapter: s.chapter, at: s.at } : null,
          written: !!s && s.words >= WRITTEN,
        }
      })
    }

    // ---------------------------------------------------------------- checks

    shiro.checks.register('reader-contract', async (ctx) => {
      const b = await book()
      if (!b.setup?.promises.length) return []
      const fr = ctx.language === 'fr'
      const scenes = [...ctx.scenes].sort((x, y) => x.index - y.index)
      if (!scenes.length) return []
      const at = (s) => percent(scenes.indexOf(s), scenes.length)
      const near = (pos) =>
        scenes[Math.min(scenes.length - 1, Math.round((pos / 100) * (scenes.length - 1)))]
      const out = []
      for (const pr of b.setup.promises) {
        const s = scenes.find((x) => x.fields && x.fields.slot === pr.slot)
        if (!s) {
          out.push({
            key: `${pr.slot}:missing`,
            message: fr
              ? `Le livre a promis « ${pr.name} » à ses lecteurs, vers ${pr.at} % du livre, et aucune scène ne le tient.`
              : `The book promised its readers “${pr.name}”, around ${pr.at}% of the way in, and no scene holds it now.`,
            passages: [{ scene: near(pr.at).id }],
            severity: 'warning',
          })
          continue
        }
        const where = at(s)
        if (Math.abs(where - pr.at) < DRIFT) continue
        out.push({
          key: `${pr.slot}:far`,
          message: fr
            ? `« ${pr.name} » tombe à ${where} % du livre ; ses lecteurs l’attendent vers ${pr.at} %.`
            : `“${pr.name}” falls ${where}% of the way in; its readers look for it around ${pr.at}%.`,
          passages: [{ scene: s.id }],
          severity: 'note',
        })
      }
      return out
    })

    shiro.checks.register('romance-offstage', async (ctx) => {
      const b = await book()
      // The outline's first lane is the romance.
      const lane = b.setup ? b.p.plotlines?.[0]?.name : null
      if (!lane) return []
      const fr = ctx.language === 'fr'
      const scenes = [...ctx.scenes].sort((x, y) => x.index - y.index)
      const inLane = (s) => Array.isArray(s.fields?.plotlines) && s.fields.plotlines.includes(lane)
      if (!scenes.some(inLane)) return []
      const longest = Math.max(4, Math.ceil(scenes.length * 0.15))
      const out = []
      let run = []
      const close = () => {
        if (run.length >= longest)
          out.push({
            key: `offstage:${run[0].id}`,
            message: fr
              ? `${run.length} scènes de suite sans « ${lane} », de ${run[0].title} à ${run[run.length - 1].title}. Les lecteurs de romance attendent le couple.`
              : `${run.length} scenes in a row without “${lane}”, from ${run[0].title} to ${run[run.length - 1].title}. Romance readers are waiting for the couple.`,
            passages: [{ scene: run[0].id }, { scene: run[run.length - 1].id }],
            severity: 'note',
          })
        run = []
      }
      for (const s of scenes) {
        if (inLane(s)) close()
        else run.push(s)
      }
      close()
      return out
    })

    // ---------------------------------------------------------------- views

    shiro.views.register('chemistry', async (ui) => {
      const b = await book()
      const fr = b.fr
      const rated = (key) =>
        b.rows
          .filter((r) => typeof r.values?.[key] === 'number')
          .map((r) => ({ x: r.title, y: r.values[key] }))
      const tension = rated('tension')
      const heat = rated('heat')
      const longing = await shiro.facts.list({ type: 'longing' })
      const entries = await shiro.world.list({ kind: 'character' })
      const name = new Map(entries.map((e) => [e.id, e.name]))
      const title = new Map(b.rows.map((r) => [r.id, r.title]))
      if (!tension.length && !heat.length && !longing.length)
        return ui.empty({
          title: fr ? 'Pas encore de courbe' : 'No curve yet',
          text: fr
            ? 'Notez la tension et la sensualité de chaque scène dans son tiroir, ou lancez le suivi Désir et ce qui les sépare.'
            : 'Rate each scene’s tension and heat in its drawer, or run the Longing and what keeps them apart tracker.',
        })
      const parts = []
      if (tension.length)
        parts.push(ui.chart({ kind: 'line', label: fr ? 'Tension' : 'Tension', points: tension }))
      if (heat.length)
        parts.push(ui.chart({ kind: 'line', label: fr ? 'Sensualité' : 'Heat', points: heat }))
      if (longing.length)
        parts.push(
          ui.heading(fr ? 'Ce qu’ils désirent' : 'What they long for'),
          ui.table(
            fr ? ['Scène', 'Qui', 'Désire'] : ['Scene', 'Who', 'Longs for'],
            longing.map((f) => [
              title.get(f.scene || f.from) || '',
              name.get(f.subject) || f.subject,
              String(f.value),
            ]),
          ),
        )
      return ui.stack(parts)
    })

    shiro.views.register('trope-deck', async (ui) => {
      const b = await book()
      const fr = b.fr
      const tropes = b.setup?.tropes ?? []
      if (!tropes.length)
        return ui.empty({
          title: fr ? 'Aucun trope choisi' : 'No tropes picked',
          text: fr
            ? 'Choisissez-en dans Réglages › Livre › Préparation : chacun ajoute les scènes que ses lecteurs attendent.'
            : 'Pick some in Settings › Book › Setup: each adds the scenes its readers wait for.',
        })
      return ui.list({
        items: tropes.map((t) => {
          const cards = t.cards.map((c) => {
            const s = b.bySlot.get(c.slot)
            const state = !s
              ? fr
                ? 'pas dans le livre'
                : 'not in the book'
              : s.words >= WRITTEN
                ? fr
                  ? `écrite, ${s.chapter}`
                  : `written, ${s.chapter}`
                : fr
                  ? `à écrire, ${s.chapter}`
                  : `to write, ${s.chapter}`
            return `- **${s ? s.title : c.name}**: ${state}`
          })
          const lines = [
            ...(t.expect
              ? [`**${fr ? 'Les lecteurs attendent' : 'Readers expect'}** ${t.expect}`]
              : []),
            ...(t.fresh ? [`**${fr ? 'Faites-le vôtre' : 'Make it yours'}** ${t.fresh}`] : []),
            ...(cards.length ? ['', ...cards] : []),
          ]
          return ui.item({
            title: t.name,
            ...(t.description ? { subtitle: t.description } : {}),
            detail: lines.join('\n'),
          })
        }),
      })
    })

    // ---------------------------------------------------------------- tools for Ask Shiro

    shiro.tools.register('next-beat', async () => {
      const b = await book()
      if (!b.setup) return { error: 'This book was not made from the Romance genre template.' }
      const promised = new Set(b.setup.promises.map((p) => p.slot))
      const next = b.rows.find((r) => r.slot && /^beat\.[^.]+$/.test(r.slot) && r.words < WRITTEN)
      if (!next)
        return { done: true, message: 'Every beat card of the romance has its scene written.' }
      const { meta } = await shiro.scene(next.id)
      // The card's tips still open, a question with the writer's answer.
      const tips = (Array.isArray(meta.tips) ? meta.tips : [])
        .map((x) => (typeof x === 'string' ? { text: x } : x))
        .filter((x) => x && typeof x.text === 'string' && x.text.trim() && !x.done)
      return {
        scene: next.id,
        title: next.title,
        chapter: next.chapter,
        at: next.at,
        promised: promised.has(next.slot),
        lanes: next.plotlines ?? [],
        // What it must do (its aim), then the card's tips: what readers expect, the trap and what
        // to try when it stalls (docs/templates, “The scene's plan”).
        ...(typeof meta.synopsis === 'string' && meta.synopsis.trim()
          ? { aim: meta.synopsis.trim() }
          : {}),
        guidance: tips.map((x) =>
          x.answer && x.answer.trim() ? `${x.text.trim()} ${x.answer.trim()}` : x.text.trim(),
        ),
      }
    })

    shiro.tools.register('contract', async () => {
      const b = await book()
      if (!b.setup) return { error: 'This book was not made from the Romance genre template.' }
      return { promises: contract(b) }
    })

    shiro.tools.register('tropes', async () => {
      const b = await book()
      if (!b.setup) return { error: 'This book was not made from the Romance genre template.' }
      return {
        tropes: b.setup.tropes.map((t) => ({
          id: t.id,
          name: t.name,
          expect: t.expect ?? null,
          fresh: t.fresh ?? null,
          scenes: t.cards.map((c) => {
            const s = b.bySlot.get(c.slot)
            return {
              name: c.name,
              promised: c.promise,
              expected: c.at,
              scene: s ? { id: s.id, title: s.title, chapter: s.chapter, at: s.at } : null,
              written: !!s && s.words >= WRITTEN,
            }
          }),
        })),
      }
    })
  })
})()
