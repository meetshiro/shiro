import type { InjectionKey, Ref } from 'vue'
import type { BoardScene } from './useBoard'

/**
 * Moving scenes on the Board (docs/board, "Moving cards"), shared by Cards and List. The Board
 * holds one move at a time: the card or row taken, where it would land, what that would change
 * (the scene numbers, each chapter's words), and the card in hand that follows the pointer. Cards
 * and List only say where the pointer is aiming; the Board does the rest the same way for both.
 */
export interface BoardMovePending {
  id: string
  ids: string[]
  fromCol: number
  fromIndex: number
  col: number
  index: number
  keyboard: boolean
}

export interface BoardMove {
  pending: Ref<BoardMovePending | null>
  /** A scene is in hand by the pointer: the moving ones show as the gap they would land in. */
  dragging: Ref<boolean>
  movingIds: Ref<Set<string>>
  /** A chapter that will not take the moving scenes (the writer's role), while one is over it. */
  refused: Ref<number | null>
  /** Scenes on their way to their place (still hidden), then just landed (lit once). */
  arriving: Ref<string[]>
  landed: Ref<string[]>
  /** Scene numbers as they would be with the moving scenes where they are shown. */
  liveNumbers: Ref<Map<string, number>>
  /** The words each chapter would gain or lose, by column. */
  wordShift: Ref<Map<number, number>>
  /** "+342" or "−342", for a chapter's heading. */
  shiftLabel: (col: number) => string
  /** A chapter's colour: the label all its scenes carry, else the focus ink. */
  tint: (col: number) => string
  /** A column's scenes that are not moving: where a moving scene's place is counted. */
  staying: (col: number) => BoardScene[]
  mayTake: (col: number) => boolean
  pickUp: (id: string, keyboard: boolean) => boolean
  moveTo: (col: number, index: number) => void
  cancel: () => void
  /** Writes a keyboard move. */
  drop: () => Promise<boolean>
  /** The system drag of a card or row: picks it up and shows the card in hand. */
  onDragStart: (e: DragEvent, id: string) => void
  onDragEnd: (e: DragEvent) => void
  /** Lets go over the Board: the move is written and the card in hand flies into place. */
  onDrop: (e: DragEvent) => void
  /** Puts aside what aiming had refused (the pointer left a refused chapter). */
  accept: (e: DragEvent) => void
  refuse: (col: number) => void
  /** Cards or rows by scene, and chapter headings by folder, so they glide and are landed on. */
  setCardEl: (id: string, el: unknown) => void
  setHeadEl: (id: string, el: unknown) => void
  /** What scrolls under the card in hand, and what a landed scene is brought into sight in. */
  setScroller: (el: HTMLElement | null) => void
  /** Scenes picked with Shift or Cmd: they travel together, and List edits them together. */
  chosen: Ref<string[]>
  announce: Ref<string>
  titleOf: (id: string) => string
  folderOf: (id: string) => string
  /** The Board's New scene (its shortcut, the command): List starts its own new row. */
  onNewScene: Ref<((near: string | null) => void) | null>
}

export const BOARD_MOVE: InjectionKey<BoardMove> = Symbol('board-move')
