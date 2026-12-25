import { setSettingUp, settingUpOf, type SettingUp } from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { forgetCoverPictures } from '../coverPictures'
import { rememberSettingUp } from '../settingUpCache'
import { useNextScenesStore } from './nextScenes'
import { useWorkspaceStore } from './workspace'

/** With AI's steps taken on the Board, after the book is made; the others show over the book. */
export const BOARD_STEPS: readonly string[] = ['outline', 'beats', 'draft']

/**
 * The open book's setting up (docs/start-with-ai, "Coming back"): where it stands, kept in its
 * project file, and whether its steps show. A book opened while it is being set up goes back to
 * its step; closed, the steps wait behind a strip that says where they stand.
 */
export const useSettingUpStore = defineStore('settingUp', () => {
  const workspace = useWorkspaceStore()

  const current = computed<SettingUp | null>(() => {
    void workspace.version
    const v = workspace.vault
    return v ? settingUpOf(v.project) : null
  })
  /** The steps are showing (With AI's sheet, a template's setup screen). */
  const showing = ref(false)
  /** The setup stands over the book (With AI's steps before the Board, a template's setup screen),
   *  so the book behind is not the writer's yet. */
  const over = computed(() => {
    const s = current.value
    return showing.value && !!s && (s.by !== 'ai' || !BOARD_STEPS.includes(s.step))
  })

  /**
   * With AI made the book before Reading, so whether it is fiction is not known yet: its Notebook
   * lens (World or Research) waits until Reading says, or until the writer leaves the setting up.
   */
  const notebookWaits = computed(() => current.value?.kind === 'unread')
  /**
   * With AI's outline, once the book is made: on the setup sheet, beside the chat (AiSetupDialog),
   * until the writer keeps it.
   */
  const outlining = computed(() => current.value?.by === 'ai' && current.value.step === 'outline')
  /** With AI's beats, after the outline is kept: on the same sheet, as Shiro plans each scene. */
  const beating = computed(() => current.value?.by === 'ai' && current.value.step === 'beats')
  /** With AI's first draft, after the beats: on the same sheet, as Shiro writes each scene. */
  const drafting = computed(() => current.value?.by === 'ai' && current.value.step === 'draft')
  /**
   * The book stands behind With AI's sheet (the outline, the beats, the draft): bare, no tips. Closed
   * (Finish later), the book is the writer's again, the strip saying where the setting up stands.
   */
  /**
   * With AI talks through comments only (2026-12-04, pick 1A): from its first question to
   * the book opening in Write, no chat panel and no Ask Shiro seal, the draft streaming in Write
   * included. Comments are the one way to talk to Shiro there.
   */
  const chatless = computed(() => showing.value && current.value?.by === 'ai')
  /**
   * The first draft being written (docs/start-with-ai, "The first draft"): the sheet shows the
   * whole book as Shiro writes it, in Read (2026-12-04: on the wizard's sheet, not in
   * Write). Paused by the writer, it stays there to type in.
   */
  const streaming = computed(() => {
    if (!drafting.value) return false
    const next = useNextScenesStore()
    const s = next.book.job?.state
    return s === 'running' || (s === 'paused' && next.ledger.taste !== 'asked')
  })
  const onSheet = computed(
    () => showing.value && (outlining.value || beating.value || drafting.value),
  )
  /**
   * With AI's sheet holds the window, from the idea until the book is made (SH4): the shell behind
   * is inert, so neither Tab, a screen reader nor a click reaches the book that is not the
   * writer's yet. What answers the writer over it (the credit card, the notices) stays live.
   */
  const holding = computed(
    () => showing.value && current.value?.by === 'ai' && !BOARD_STEPS.includes(current.value.step),
  )

  /**
   * With AI's sheet is in the window: in the book it sets up, `projectId` the route's. Its ✕ goes
   * Home with the book still open and the sheet still "showing", which held tips back on Home and
   * in Settings until another book opened (SH7).
   */
  function sheetIn(projectId: unknown) {
    return (
      showing.value &&
      current.value?.by === 'ai' &&
      !!projectId &&
      projectId === workspace.currentId
    )
  }

  // A book opened while being set up goes back to its step.
  watch(
    () => workspace.currentId,
    () => {
      showing.value = !!current.value
    },
    { immediate: true },
  )

  // What the book's own project file says is what Home says of it on this device, whichever
  // device moved it on or finished it: a cloud book's line comes from this device's memory alone.
  watch(
    () => [workspace.currentId, JSON.stringify(current.value)] as const,
    ([id]) => {
      if (id && workspace.vault) rememberSettingUp(id, current.value, !!workspace.current?.e2e)
    },
    { immediate: true },
  )

  /** Keeps where the setting up stands, or (null) ends it: the book is set up. */
  async function save(s: SettingUp | null) {
    const v = workspace.vault
    if (!v) return
    await setSettingUp(v, s)
    if (workspace.currentId) rememberSettingUp(workspace.currentId, s, !!workspace.current?.e2e)
    // The setting up ends: the covers kept on the device for its step go.
    if (!s && workspace.currentId) void forgetCoverPictures(workspace.currentId)
    workspace.touch()
  }
  /** Moves on to another step, keeping the rest. */
  async function step(step: string, label?: string) {
    const s = current.value
    if (s) await save({ ...s, step, ...(label ? { label } : {}) })
  }
  /** The writer leaves the setting up and starts the book as it is. */
  async function drop() {
    showing.value = false
    await save(null)
  }

  return {
    current,
    showing,
    over,
    notebookWaits,
    outlining,
    beating,
    drafting,
    streaming,
    onSheet,
    holding,
    sheetIn,
    chatless,
    save,
    step,
    drop,
  }
})
