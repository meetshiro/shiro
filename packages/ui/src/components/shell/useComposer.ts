import { inLang } from '../../i18n/inLang'
import { langOf } from '@shiro/core'
import { chatTakes, dragTakes, fileDrag } from '../../drop/fileDrag'
import { droppedFiles } from '../../drop/scan'
import { itemDrag, itemOf, type DragItem } from '../../drop/itemDrag'
import {
  actionDescription,
  actionTitle,
  CHAT_COMMANDS,
  profileOf,
  type Action,
  type Scope,
} from '@shiro/ai'
import { shiroSees } from '@shiro/core'
import { computed, nextTick, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAttachments } from '../../composables/useAttachments'
import { useSkillLabels } from '../../composables/useSkillLabels'
import { useStarts } from '../../composables/useStarts'
import { useActionsStore } from '../../stores/actions'
import { useAiStore } from '../../stores/ai'
import { usePluginsStore } from '../../stores/plugins'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'
import { mentionRuns, tagEndingAt, taggedLabels } from './mentionTags'
import { isLongPaste, pasteName } from './pastedText'
import { dropSkillQuery, skillColour, skillInitials, skillQuery } from './skillDots'

export type { Pending } from '../../composables/useAttachments'

/**
 * The message box's brains, shared by the Shiro panel and the closed chat's one line, so both
 * answer the same keys: `/` for commands and analyses, `@` for what Shiro reads, `#` for skills,
 * files by paste, drop or the @ menu, and Enter to send.
 */
export function useComposer(o: {
  draft: Ref<string>
  input: Ref<HTMLTextAreaElement | HTMLInputElement | undefined>
  picker: Ref<HTMLInputElement | undefined>
  popup: Ref<HTMLElement | undefined>
  /** Runs before a message goes: dictation stops, so its last words are in the box. */
  beforeSend?: () => Promise<void>
}) {
  const { draft, input, picker, popup } = o
  const { t, locale } = useI18n()
  const shiro = useShiroStore()
  const ai = useAiStore()
  const workspace = useWorkspaceStore()
  const actions = useActionsStore()
  const plugins = usePluginsStore()
  const conv = computed(() => {
    void shiro.tick
    return { ...shiro.conv }
  })
  const modelName = computed(() => ai.nameOf(shiro.chatRef) || t('shiro.noModel'))
  const activeSkills = computed(() => conv.value.skills)
  const skillLabel = useSkillLabels()
  const starts = useStarts()

  /** Where Analyze reads: the scene in Write, unless the writer hid it from Shiro. */
  const analyzePlace = computed(() => {
    void workspace.version
    const f = shiro.focus
    if (f.view !== 'write' || ai.disabled) return null
    if (shiroSees(workspace.vault?.node(f.scene) ?? undefined) === 'never') return null
    return { scene: f.scene, ...(f.selection ? { selection: f.selection } : {}) }
  })
  /** The analyses `/` offers in Write (they used to be the ✦ menu in the header). */
  const analyzeActions = computed(() => actions.on('analyze', 'analyze'))
  /** The scope named after an analysis command: "/review chapter", "/scan livre". */
  function scopeOf(rest: string, a: Action): Scope {
    const w = rest.trim().toLowerCase()
    const asked: Scope = /^(chap)/.test(w)
      ? 'chapter'
      : /^(book|livre|whole|tout)/.test(w)
        ? 'book'
        : 'scene'
    const ok = a.input.scopes
    if (ok.includes(asked)) return asked
    return ok.includes('scene') ? 'scene' : ok[0]!
  }
  /** Runs `/id` as an analysis when it is one; its results land where the analysis puts them. */
  function runAnalysis(id: string, rest: string): boolean {
    const place = analyzePlace.value
    if (!place) return false
    if (actions.on('chat', 'chat').some((x) => x.id === id)) return false
    const a = analyzeActions.value.find((x) => x.id === id)
    if (a) {
      void actions.start(a, place, scopeOf(rest, a))
      return true
    }
    const p = plugins.analyzers.find((x) => x.id === id)
    if (!p) return false
    void p
      .run({ scene: place.scene })
      .then((n) => (actions.notice = { text: `comments:${n}` }))
      .catch((e: Error) => (actions.error = { action: p.id, message: e.message }))
    return true
  }

  // ---------------------------------------------------------------- composer menus

  /**
   * `/`: the chat's commands, then chat actions (Brainstorm, and plugins'). Skills have their own
   * key, `#`, and what Shiro reads has `@`.
   */
  const COMMANDS = computed(() => {
    const loc = langOf(locale.value)
    const list: { id: string; label: string; hint?: string; start?: string }[] = [
      ...CHAT_COMMANDS.map((c) => ({ id: c, label: t(`shiro.commands.${c}`) })),
      ...actions.on('chat', 'chat').map((a) => ({ id: a.id, label: actionTitle(a, loc) })),
    ]
    // Guided starts (docs/ai, "Guided starts"): each opens its card on a new conversation.
    for (const sp of starts.all.value) {
      const id = sp.id.startsWith('skill:') ? sp.id.slice('skill:'.length) : sp.id
      if (!list.some((c) => c.id === id))
        list.push({ id, label: sp.title, hint: t('starts.menuHint'), start: sp.id })
    }
    // In Write, the analyses that leave comments, fill the drawer or propose World entries: they
    // run on the scene, or on the chapter or book named after the command.
    if (analyzePlace.value) {
      const taken = new Set(list.map((c) => c.id))
      for (const a of analyzeActions.value)
        if (!taken.has(a.id))
          list.push({ id: a.id, label: actionTitle(a, loc), hint: actionDescription(a, loc) })
      for (const a of plugins.analyzers)
        if (!taken.has(a.id))
          list.push({
            id: a.id,
            label: inLang(a, 'title', loc) || a.title,
            hint: a.plugin.name,
          })
    }
    return list
  })
  const slash = computed(() => {
    const m = /^\/([\w-]*)$/.exec(draft.value)
    if (!m) return []
    return COMMANDS.value.filter((c) => c.id.startsWith(m[1]!.toLowerCase()))
  })
  /** `#`: skills by name (AI spec section 2). Picking one turns it on or off in this conversation. */
  const skillQ = computed(() => skillQuery(draft.value))
  const skillMatches = computed(() => {
    const q = skillQ.value
    if (q === null) return []
    const needle = q.toLocaleLowerCase()
    return shiro.skills
      .map((s) => ({ s, title: skillLabel.title(s) }))
      .filter(
        ({ s, title }) =>
          !needle || title.toLocaleLowerCase().includes(needle) || s.name.includes(needle),
      )
      .map(({ s, title }) => ({
        name: s.name,
        title,
        kind: s.kind,
        on: activeSkills.value.includes(s.name),
        initials: skillInitials(title),
        colour: skillColour(s.name),
      }))
  })
  const mention = computed(() => {
    void workspace.version
    const m = /(?:^|\s)@([^\s@]*)$/.exec(draft.value)
    if (!m) return null
    const q = m[1]!.toLowerCase()
    const v = workspace.vault
    const scenes = (v?.scenes() ?? [])
      .filter((s) => s.title.toLowerCase().includes(q))
      .map((s) => ({ kind: 'scene' as const, id: s.id, label: s.title }))
    const entries = (workspace.world?.list() ?? [])
      .filter((e) => e.name.toLowerCase().includes(q))
      .map((e) => ({ kind: 'entry' as const, id: e.id, label: e.name }))
    return [...scenes, ...entries].slice(0, 8)
  })
  /** What @ offers after the scenes and entries: a file from this computer. */
  const FILES_ROW = { kind: 'files' as const, id: 'files', label: '' }
  type MentionItem = NonNullable<typeof mention.value>[number] | typeof FILES_ROW
  const mentionItems = computed<MentionItem[]>(() =>
    mention.value ? [...mention.value, FILES_ROW] : [],
  )
  /** Escape closes the open menu and leaves what was typed as text, until the draft changes. */
  const dismissed = ref<string | null>(null)
  const openMenu = computed(() => {
    if (dismissed.value === draft.value) return null
    if (slash.value.length) return 'slash' as const
    if (skillQ.value !== null) return 'skill' as const
    if (mention.value) return 'mention' as const
    return null
  })
  const menuItems = computed<unknown[]>(() =>
    openMenu.value === 'slash'
      ? slash.value
      : openMenu.value === 'skill'
        ? skillMatches.value
        : openMenu.value === 'mention'
          ? mentionItems.value
          : [],
  )
  const menuIndex = ref(0)
  watch([slash, mention, skillMatches], () => (menuIndex.value = 0))
  // Keep the highlighted command in view as the arrows move through a long list.
  watch([menuIndex, slash, mention, skillMatches], async () => {
    await nextTick()
    popup.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  })

  // ---------------------------------------------------------------- @ tags

  /**
   * A scene or entry picked from the @ menu stays in the text as `@Name`, drawn as a tag, and goes
   * with the message. Taking the tag out of the text unpins what it pinned.
   */
  const pinLabels = computed(() => conv.value.pinned.map((p) => p.label))
  const draftRuns = computed(() => mentionRuns(draft.value, pinLabels.value))
  const inlineLabels = computed(() => taggedLabels(draft.value, pinLabels.value))
  /** Pins the box does not already show as tags. */
  const shownPins = computed(() =>
    conv.value.pinned.filter((p) => !inlineLabels.value.has(p.label)),
  )
  /** What this draft's tags pinned, so deleting a tag unpins only what it added. */
  const tagPinned = new Map<string, string>()
  watch(draft, (text) => {
    if (!tagPinned.size) return
    const present = taggedLabels(text, [...tagPinned.values()])
    for (const [id, label] of tagPinned)
      if (!present.has(label)) {
        tagPinned.delete(id)
        shiro.unpin(id)
      }
  })

  function pickCommand(c: string) {
    const start = COMMANDS.value.find((x) => x.id === c)?.start
    if (start) {
      draft.value = ''
      starts.begin(start)
      return
    }
    draft.value = `/${c} `
    input.value?.focus()
  }
  function pickSkill(name: string) {
    // A skill that asks something first opens its start card rather than only turning on.
    if (shiro.skills.find((s) => s.name === name)?.inputs?.length) {
      draft.value = dropSkillQuery(draft.value)
      starts.begin(`skill:${name}`)
      return
    }
    shiro.toggleSkill(name)
    draft.value = dropSkillQuery(draft.value)
    input.value?.focus()
  }
  function pickMention(item: MentionItem) {
    if (item.kind === 'files') {
      draft.value = draft.value.replace(/(^|\s)@[^\s@]*$/, '$1')
      picker.value?.click()
      return
    }
    if (!conv.value.pinned.some((p) => p.id === item.id)) tagPinned.set(item.id, item.label)
    shiro.pin(item)
    draft.value = draft.value.replace(/@[^\s@]*$/, `@${item.label} `)
    input.value?.focus()
  }
  function addContext() {
    draft.value = `${draft.value}${draft.value && !/\s$/.test(draft.value) ? ' ' : ''}@`
    input.value?.focus()
  }

  /**
   * A sign tapped on the row above a touch keyboard, where the signs are two boards away: it opens
   * its menu as if it had been typed. `/` and `#` head a message, so a draft in the way stays put.
   */
  function addSign(sign: '/' | '@' | '#') {
    if (sign === '@') return addContext()
    if (draft.value.trim() && openMenu.value === null) return
    draft.value = sign
    dismissed.value = null
    input.value?.focus()
  }

  // ---------------------------------------------------------------- files

  /**
   * Files added to the message (AI spec section 6.2): saved on the Uploads board of World or
   * Research as soon as they are added, sent with the message, and shown on it after.
   */
  const chatProfile = computed(() => {
    const r = shiro.chatRef
    return r ? profileOf(r.provider, r.modelId) : null
  })
  const files = useAttachments({
    profile: () => chatProfile.value,
    modelName: () => modelName.value,
  })
  const { pending, fileNote, saving, fileRoute, fileHint, fileHints, fileWarn } = files
  const dropping = ref(false)

  async function addFiles(list: File[]) {
    await files.addFiles(list)
    input.value?.focus()
  }
  function removeFile(id: number) {
    files.removeFile(id)
    input.value?.focus()
  }
  const onPick = files.onPick
  /**
   * A pasted screenshot or file is added. So is a long pasted text, as a text file named after its
   * first words; a sentence or a paragraph stays text in the box.
   */
  function onPaste(e: ClipboardEvent) {
    const text = e.clipboardData?.getData('text/plain') ?? ''
    if (isLongPaste(text)) {
      e.preventDefault()
      const name = pasteName(text, t('shiro.files.pasted'))
      void addFiles([new File([text], name, { type: 'text/plain' })])
      return
    }
    const files = [...(e.clipboardData?.files ?? [])]
    if (!files.length || e.clipboardData?.getData('text/plain')) return
    e.preventDefault()
    void addFiles(files)
  }
  /** A dragged file the chat cannot read is turned away while still in the air (pick 4A). */
  const dropRefused = computed(() =>
    fileDrag.active && !dragTakes(chatTakes) ? t('dropSpot.chatCannot') : null,
  )
  /**
   * Scenes, chapters and passages dragged out of Write join the message (nothing moves): a passage
   * as a quote above the box, a scene or a chapter as a pin.
   */
  function addItems(items: DragItem[]) {
    for (const item of items) {
      if (item.kind === 'passage') {
        if (shiro.quotes.some((q) => q.text === item.text && q.scene === item.scene)) continue
        const label = workspace.vault?.node(item.scene)?.title
        shiro.quotes = [
          ...shiro.quotes,
          { text: item.text, scene: item.scene, ...(label ? { label } : {}) },
        ]
      } else shiro.pin({ kind: item.kind, id: item.id, label: item.title })
    }
    input.value?.focus()
  }
  function onDragOver(e: DragEvent) {
    if (itemOf(e)) {
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'link'
      itemDrag.hint = t('drag.addToMessage')
      dropping.value = true
      return
    }
    if (!e.dataTransfer?.types.includes('Files') || dropRefused.value) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    dropping.value = true
  }
  function onDragLeave(e: DragEvent) {
    const to = e.relatedTarget as Node | null
    if (!to || !(e.currentTarget as HTMLElement).contains(to)) {
      dropping.value = false
      if (itemDrag.item) itemDrag.hint = ''
    }
  }
  function onDrop(e: DragEvent) {
    dropping.value = false
    const item = itemOf(e)
    if (item) {
      e.preventDefault()
      itemDrag.hint = ''
      addItems([item])
      return
    }
    const files = droppedFiles(e.dataTransfer)
    if (!files.length) return
    e.preventDefault()
    void addFiles(files)
  }

  function onKey(e: KeyboardEvent) {
    if (openMenu.value && e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      dismissed.value = draft.value
      return
    }
    // Escape stops the reply being written. A task has its own Pause and Stop.
    if (e.key === 'Escape' && shiro.busy && !shiro.steering) {
      e.preventDefault()
      e.stopPropagation()
      shiro.stop()
      return
    }
    const items = menuItems.value
    if (items.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const d = e.key === 'ArrowDown' ? 1 : -1
        menuIndex.value = (menuIndex.value + d + items.length) % items.length
        return
      }
      // Enter picks from @ and #, never from /, and never the file row alone: "@nobody" then Enter
      // sends the message.
      const enterPicks =
        openMenu.value === 'skill' || (openMenu.value === 'mention' && !!mention.value?.length)
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && enterPicks)) {
        e.preventDefault()
        const i = menuIndex.value
        if (openMenu.value === 'slash') pickCommand(slash.value[i]!.id)
        else if (openMenu.value === 'skill') pickSkill(skillMatches.value[i]!.name)
        else pickMention(mentionItems.value[i]!)
        return
      }
    }
    // Backspace right after a tag takes the whole tag.
    const el = input.value
    if (e.key === 'Backspace' && el && el.selectionStart === el.selectionEnd && !e.isComposing) {
      const caret = el.selectionStart ?? 0
      const start = tagEndingAt(draft.value, pinLabels.value, caret)
      if (start !== null) {
        e.preventDefault()
        draft.value = draft.value.slice(0, start) + draft.value.slice(caret)
        void nextTick(() => el.setSelectionRange(start, start))
        return
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      void send()
    }
  }

  // Messages handed back to the box (Stop while some waited, or the pencil on one): their words
  // go ahead of what is being typed, with their files and quotes.
  watch(
    () => shiro.returned,
    (q) => {
      if (!q.length) return
      const back = shiro.takeReturned()
      const words = back.map((m) => m.text).join('\n\n')
      draft.value = draft.value.trim() ? `${words}\n\n${draft.value}` : words
      for (const m of back) {
        for (const f of m.files ?? []) files.restore([f])
        for (const quote of m.quotes ?? [])
          if (!shiro.quotes.some((x) => x.text === quote.text && x.scene === quote.scene))
            shiro.quotes = [...shiro.quotes, quote]
      }
      void nextTick(() => {
        const el = input.value
        el?.focus()
        el?.setSelectionRange(draft.value.length, draft.value.length)
      })
    },
    { immediate: true },
  )

  async function send() {
    await o.beforeSend?.()
    const text = draft.value.trim()
    // Enter on the empty box while messages wait: they are sent now, over the reply.
    if (!text) {
      if (shiro.busy && shiro.queued.length) shiro.sendNow()
      return
    }
    if (saving.value) return
    // A task is running here: the message is for its next step, and nothing else starts.
    if (shiro.steering) {
      draft.value = ''
      await shiro.send(text)
      return
    }
    const m = /^\/([\w-]+)\s*([\s\S]*)$/.exec(text)
    // While Shiro writes a reply, words can always be sent: they wait to be read at its next
    // step. A command stays in the box until the reply ends, all but /new, which leaves it to
    // finish in its own conversation.
    if (shiro.busy && m && m[1]!.toLowerCase() !== 'new') return
    // The tags' pins stay with the conversation once the message goes.
    tagPinned.clear()
    draft.value = ''
    // A chat action by its id ("/brainstorm names for the ferry") becomes the message it writes.
    if (m && analyzePlace.value && runAnalysis(m[1]!.toLowerCase(), m[2]!)) return
    const a = m ? actions.on('chat', 'chat').find((x) => x.id === m[1]!.toLowerCase()) : undefined
    if (a) {
      const f = shiro.focus
      const place = f.view === 'write' ? { scene: f.scene, selection: f.selection ?? '' } : {}
      // An action with a form asks for it first (plugins spec section 5.1).
      if (a.form.length) await actions.start(a, place)
      else await actions.runAndDeliver(a, { place, guide: m![2]!.trim() })
      return
    }
    const held = pending.value
    const files = held.flatMap((p) => (p.att ? [p.att] : []))
    pending.value = []
    fileNote.value = ''
    await shiro.send(text, files)
    // With no model to answer, the words and files go back in the box rather than vanish.
    if (shiro.notice === 'noModel' || shiro.notice === 'locked') {
      if (!draft.value) draft.value = text
      if (!pending.value.length) pending.value = held
    }
  }

  return {
    conv,
    modelName,
    activeSkills,
    skillLabel,
    analyzePlace,
    COMMANDS,
    slash,
    skillQ,
    skillMatches,
    mention,
    mentionItems,
    dismissed,
    openMenu,
    menuItems,
    menuIndex,
    pinLabels,
    draftRuns,
    inlineLabels,
    shownPins,
    tagPinned,
    pickCommand,
    pickSkill,
    pickMention,
    addContext,
    addSign,
    pending,
    fileNote,
    dropping,
    dropRefused,
    saving,
    fileHints,
    fileWarn,
    fileRoute,
    fileHint,
    addFiles,
    removeFile,
    onPick,
    onPaste,
    onDragOver,
    onDragLeave,
    onDrop,
    addItems,
    onKey,
    send,
  }
}

export type Composer = ReturnType<typeof useComposer>
