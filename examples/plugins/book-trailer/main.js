/* global definePlugin */
// Book trailer: the script keeps the trailer (storage), writes the shot list (ai) and makes the
// images and clips (media). The view is an HTML panel that calls these tools over MCP Apps.
definePlugin((shiro) => {
  const empty = { shots: [] }
  const load = async () => (await shiro.storage.get('trailer')) ?? empty
  const save = async (t) => (await shiro.storage.set('trailer', t), t)
  const shotAt = (t, input) => {
    const i = Number(input && input.shot)
    const shot = t.shots[i]
    if (!shot) throw new Error('No shot ' + (i + 1))
    return shot
  }

  shiro.commands.register('open', () => shiro.panels.open('trailer'))

  shiro.tools.register('state', load)

  shiro.tools.register('shots', async () => {
    const project = await shiro.project()
    const outline = await shiro.outline()
    const answer = await shiro.ai.complete({
      kind: 'analyze',
      prompt: [
        `Write the shot list for a 25-second trailer of "${project.title}" (${project.type}).`,
        'Five shots that build tension without giving away the ending. For each: one sentence of',
        'what the viewer sees, and an image prompt that names the subject, the light, the framing',
        'and the mood. No text in the images.',
        `Write in ${project.language === 'fr' ? 'French' : 'English'}.`,
        '',
        'The outline:',
        ...outline.map((r) => `${r.n}. ${r.title}${r.synopsis ? ': ' + r.synopsis : ''}`),
      ].join('\n'),
      schema: {
        type: 'object',
        properties: {
          shots: {
            type: 'array',
            items: {
              type: 'object',
              properties: { text: { type: 'string' }, prompt: { type: 'string' } },
              required: ['text', 'prompt'],
            },
          },
        },
        required: ['shots'],
      },
    })
    const value = typeof answer === 'string' ? JSON.parse(answer) : answer
    return save({ shots: value.shots.slice(0, 8).map((s) => ({ text: s.text, prompt: s.prompt })) })
  })

  shiro.tools.register('frame', async (input) => {
    const t = await load()
    const shot = shotAt(t, input)
    const image = await shiro.media.image({ prompt: shot.prompt, aspect: '16:9' })
    shot.image = image.url
    delete shot.clip
    return save(t)
  })

  shiro.tools.register('clip', async (input) => {
    const t = await load()
    const shot = shotAt(t, input)
    if (!shot.image) throw new Error('Make the image first')
    const clip = await shiro.media.video({ image: shot.image, seconds: 5, aspect: '16:9' })
    shot.clip = clip.url
    return save(t)
  })
})
