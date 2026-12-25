/* global definePlugin */
// The Structure board (docs/structures), an Official plugin bundled with Shiro. A Board mode that
// lays the book out by its structure: a column per part, every scene in manuscript order, and a
// divider where each beat starts. Dragging a divider onto another scene changes where the beat
// starts (the scene's `structure_beat`, with Undo); it never moves a scene. A check of the draft
// against any structure shows here too, read-only.
definePlugin((shiro) => {
  const STRINGS = {
    en: {
      none: 'This book has no structure',
      noneText:
        'Choose one in Settings › Project › Structure, or check the draft against any structure from the Analyze menu.',
      aim: (n) => `aim ${n}%`,
      share: (share, aim) => `${share}% · aim ${aim}%`,
      lands: (lands, aim) => `${lands}% · aim ${aim}%`,
      notWritten: 'not written yet',
      pick: 'drag to the scene where it starts',
      add: 'Add a scene here',
      words: (n) => `${n} words`,
      heading: (ratio, projected) =>
        projected
          ? `Your beats land at about ${ratio}% of their aims. At this pace the book ends near ${projected} words.`
          : `Your beats land at about ${ratio}% of their aims.`,
      check: (name) => `Checking against ${name}. Nothing is saved.`,
      checkOwn: (name) => `Checking against ${name}, this book’s structure. Nothing is saved.`,
      found: (n, of) => `${n} of ${of} beats found.`,
      tag: 'Tag these scenes',
      close: 'Close',
      notFound: 'not found',
    },
    fr: {
      none: 'Ce livre n’a pas de structure',
      noneText:
        'Choisissez-en une dans Réglages › Projet › Structure, ou vérifiez le brouillon par rapport à n’importe quelle structure depuis le menu Analyser.',
      aim: (n) => `visé ${n}\u00a0%`,
      share: (share, aim) => `${share}\u00a0% · visé ${aim}\u00a0%`,
      lands: (lands, aim) => `${lands}\u00a0% · visé ${aim}\u00a0%`,
      notWritten: 'pas encore écrit',
      pick: 'glissez-le sur la scène où il commence',
      add: 'Ajouter une scène ici',
      words: (n) => `${n} mots`,
      heading: (ratio, projected) =>
        projected
          ? `Vos temps forts tombent à environ ${ratio}\u00a0% de leur visée. À ce rythme, le livre finira vers ${projected} mots.`
          : `Vos temps forts tombent à environ ${ratio}\u00a0% de leur visée.`,
      check: (name) => `Vérification par rapport à ${name}. Rien n’est enregistré.`,
      checkOwn: (name) =>
        `Vérification par rapport à ${name}, la structure de ce livre. Rien n’est enregistré.`,
      found: (n, of) => `${n} temps forts trouvés sur ${of}.`,
      tag: 'Placer ces temps forts',
      close: 'Fermer',
      notFound: 'introuvable',
    },
  }

  /** A scene's beats as the field holds them: one name, a list, or nothing. */
  const value = (list) => (list.length === 0 ? null : list.length === 1 ? list[0] : list)

  /** The beats each scene carries in this view, by scene id. */
  function carried(view) {
    const out = {}
    for (const b of view.beats) if (b.scene) (out[b.scene] = out[b.scene] || []).push(b.name)
    return out
  }

  shiro.panels.register('structure', async (ui) => {
    const project = await shiro.project()
    const s = STRINGS[project.language] || STRINGS.en
    const n = (x) => Math.round(x).toLocaleString(project.language)
    const view = await shiro.structure.book()
    if (!view) return ui.empty({ title: s.none, text: s.noneText })

    const scenes = Object.fromEntries(view.scenes.map((x) => [x.id, x]))
    const beats = Object.fromEntries(view.beats.map((b) => [b.name, b]))
    const check = view.check

    /** Moves a beat to the scene it was dropped on, in one undoable step. */
    async function move(beat, onto) {
      const by = carried(view)
      const from = beats[beat] && beats[beat].scene
      if (from === onto) return
      const changes = []
      if (from)
        changes.push({
          scene: from,
          field: 'structure_beat',
          value: value(by[from].filter((x) => x !== beat)),
        })
      changes.push({
        scene: onto,
        field: 'structure_beat',
        value: value([...(by[onto] || []), beat]),
      })
      await shiro.setFields(changes)
      ui.refresh()
    }

    /** Adds an empty scene for an empty beat, after the scene before it. */
    async function addScene(beat, after) {
      await shiro.scenes.add({
        after: after || '',
        title: beat,
        synopsis: beats[beat].text || undefined,
        fields: { structure_beat: beat },
      })
      ui.refresh()
    }

    /** Writes the check's matches as the book's beat tags, replacing the old ones. */
    async function tagAll() {
      const by = carried(view)
      await shiro.setFields(
        view.scenes.map((x) => ({
          scene: x.id,
          field: 'structure_beat',
          value: value(by[x.id] || []),
        })),
      )
      await shiro.structure.closeCheck()
      ui.refresh()
    }

    const header = []
    if (check) {
      const found = view.beats.filter((b) => b.scene).length
      header.push(
        ui.text(
          [
            check.own ? s.checkOwn(view.structure.name) : s.check(view.structure.name),
            s.found(found, view.beats.length),
            check.summary || '',
          ]
            .filter(Boolean)
            .join(' '),
        ),
      )
      if (check.own) header.push(ui.button({ title: s.tag, run: tagAll, primary: true }))
      header.push(
        ui.button({
          title: s.close,
          run: async () => {
            await shiro.structure.closeCheck()
            ui.refresh()
          },
        }),
      )
    } else if (view.ratio !== null) {
      header.push(
        ui.text(
          s.heading(Math.round(view.ratio * 100), view.projected ? n(view.projected) : null),
          'muted',
        ),
      )
    }

    let lastScene = ''
    const columns = view.parts.map((part, i) => ({
      id: `part-${i}`,
      title: part.name,
      detail: view.written
        ? s.share(Math.round(part.share), Math.round(part.aim))
        : s.aim(Math.round(part.aim)),
      items: part.items.map((item) => {
        if (item.scene) {
          lastScene = item.scene
          const sc = scenes[item.scene]
          return {
            kind: 'card',
            id: sc.id,
            title: sc.title,
            detail: sc.words ? s.words(n(sc.words)) : s.notWritten,
            scene: sc.id,
          }
        }
        const b = beats[item.beat]
        const empty = !b.scene
        const note = check && check.notes[b.name]
        const after = lastScene
        return {
          kind: 'divider',
          id: b.name,
          title: b.name,
          detail: [
            b.lands !== null
              ? s.lands(Math.round(b.lands), b.aim)
              : check
                ? `${s.notFound} · ${s.aim(b.aim)}`
                : b.future
                  ? s.aim(b.aim)
                  : `${s.aim(b.aim)} · ${s.pick}`,
            note || '',
          ]
            .filter(Boolean)
            .join(' · '),
          empty,
          draggable: !check,
          ...(empty && b.future && !check
            ? { actions: [{ title: s.add, run: () => addScene(b.name, after) }] }
            : {}),
        }
      }),
    }))

    return ui.board({
      header,
      columns,
      ...(check ? {} : { onDrop: ({ item, onto }) => move(item, onto) }),
    })
  })
})
