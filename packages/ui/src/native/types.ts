import type { AppLink } from '@shiro/core'

/**
 * What the iPhone and iPad app adds to the client from the system (the iOS shell, plugins/phone in
 * the private repository). Absent on the web, the desktop and Android: every part of the client
 * that uses it asks for it first, and does nothing without it.
 */
export interface NativeApp {
  /** An iPhone, or an iPad (its own layout, several windows, a keyboard and a Pencil). */
  device: 'phone' | 'tablet'
  /** A tap felt in the hand (the Taptic Engine). Nothing on a phone set to no vibration. */
  haptic(kind: HapticKind): void
  /**
   * Links that open the app at a place or start a sprint: iPhone search, Handoff, a notification,
   * Siri and Shortcuts, a Control Center control. Captures keep `captureLinks`.
   */
  links: { listen(heard: (link: Exclude<AppLink, { kind: 'capture' }>) => void): () => void }
  /** iPhone search (Spotlight): a book's scenes and characters, kept on this phone only. */
  spotlight: {
    /** The book's entries, in place of what it had. */
    set(book: string, entries: SpotlightEntry[]): Promise<void>
    /** One book's entries, or every book's. */
    clear(book?: string): Promise<void>
  }
  /** Handoff: where the writer is, for their other devices to pick up. Null when nowhere. */
  handoff: { set(place: HandoffPlace | null): void }
  /** A sprint on the Lock Screen and in the Dynamic Island (a Live Activity). Null ends it. */
  sprint: {
    show(sprint: SprintActivity | null): void
    /** A sprint started from a widget while the page was away, said once (ms since 1970). */
    take?(): Promise<{ at: number; endsAt: number } | null>
  }
  /**
   * The keyboard's commands (iPad with a keyboard): holding ⌘ lists them. A command pressed is
   * heard by its id, since the system takes its keys before the page sees them.
   */
  keys: { set(keys: NativeKey[]): void; listen(run: (id: string) => void): () => void }
  /**
   * What Shiro adds to the system's own menu over selected text (Copy, Look Up), each by the id of the
   * shortcut it stands for, heard through `keys`. Empty when nothing of Shiro's is selected.
   */
  selectionMenu?(items: { id: string; title: string }[]): void
  /** The next caret the page puts in a text may open the keyboard, as no finger tapped the text. */
  keyboard?(): void
  /** Pages photographed with the document camera, and their text read on the phone. */
  scan(): Promise<NativeScan | null>
  /** A note written with Apple Pencil or a finger, and its text read on the phone. */
  handwrite(): Promise<NativeHandwriting | null>
  /** The app's icon on the Home Screen. */
  icons: {
    /** The other icons, by name; the default icon is null. */
    names: readonly string[]
    current(): Promise<string | null>
    set(name: string | null): Promise<void>
  }
  /** Notifications: the ones this phone schedules itself, and push from Shiro Cloud. */
  notifications: {
    /** Whether the writer allowed them; `unasked` before the system's question. */
    status(): Promise<'granted' | 'denied' | 'unasked'>
    /** Asks the system's question (once: after that, only Settings can change it). */
    ask(): Promise<boolean>
    /** Shows one now, while the app is open. */
    show(title: string, body: string, link?: string): Promise<void>
    /** The writing reminders to come, in place of the ones scheduled before. */
    remind(reminders: NativeReminder[]): Promise<void>
    /** The token for push, once allowed: null before, and on a simulator. */
    pushToken(): Promise<{ token: string; environment: 'production' | 'sandbox' } | null>
  }
  /** Read aloud by the system's own voice, which goes on with the screen locked. */
  listen?: NativeListen
  /** Another window of the app at a route (iPad): Split View, Stage Manager. */
  openWindow?(route: string): Promise<void>
}

export type HapticKind =
  /** A selection changing: the next scene, a tab, a picker's value. */
  | 'tick'
  /** Something put down: a card dropped on the Board, a row in the outline. */
  | 'drop'
  /** Something kept: a capture in the Inbox, a comment sent. */
  | 'light'
  /** Something done: the day's goal, a sprint's end. */
  | 'success'
  /** Something refused. */
  | 'warning'

export interface SpotlightEntry {
  /** Unique within the book. */
  id: string
  kind: 'scene' | 'character'
  title: string
  /** A line under the title: a scene's first sentence, a character's description. */
  text: string
  /** The web app's address of the place (placeUrl), which the app opens. */
  url: string
}

export interface HandoffPlace {
  title: string
  /** The web app's address of the place (placeUrl): a Mac without the app opens it in Safari. */
  url: string
}

export interface SprintActivity {
  book: string
  /** The scene, when the sprint was started on one. */
  scene?: string
  phase: 'sprint' | 'break'
  /** When it ends (ms since 1970); null while paused. */
  endsAt: number | null
  /** Time left, for a pause (ms). */
  left: number
  /** The phase's length (ms). */
  length: number
  words: number
  target?: number
  /** The lines the Lock Screen shows, in the app's language. */
  labels: { words: string; paused: string; break: string; done: string }
}

export interface NativeKey {
  /** The command's id (shortcuts.ts). */
  id: string
  title: string
  /** `mod+shift+k`, as shortcuts.ts writes keys. */
  keys: string
  /** The group it is listed under while ⌘ is held. */
  group: string
}

export interface NativeReminder {
  id: string
  title: string
  body: string
  /** The day, YYYY-MM-DD, and local time, HH:MM. */
  day: string
  time: string
  /** What opens when it is tapped (an app link). */
  link?: string
}

export interface NativeScan {
  text: string
  /** The pages as pictures, in order. */
  pages: { name: string; data: Uint8Array }[]
}

export interface NativeHandwriting {
  /** What could be read of it; empty when nothing could. */
  text: string
  /** The note as a picture. */
  image: { name: string; data: Uint8Array }
}

/**
 * Read aloud outside the page: a web view's voice stops with the screen, the app's does not. The
 * shell takes the passages and speaks them in turn, with the Lock Screen's, Control Center's and
 * the earphones' buttons; the page follows by what it hears (composables/useReadAloud.ts).
 */
export interface NativeListen {
  voices(): Promise<{ id: string; name: string; lang: string; default?: boolean }[]>
  /** Speaks a reading from its first passage, in place of any before it. */
  start(reading: NativeReading): Promise<void>
  /** Holds the reading: the Lock Screen's button can carry it on. */
  pause(): Promise<void>
  stop(): Promise<void>
  on(heard: (e: NativeListenEvent) => void): () => void
}

export interface NativeReading {
  /** Said back with every event, so one from the reading before is not taken for this one's. */
  id: number
  book: string
  voice: string
  /** 1 is the voice's normal speed. */
  rate: number
  passages: NativePassage[]
}

export interface NativePassage {
  /** One sentence; empty for a break in the scene, which is a silence. */
  text: string
  /** Its scene, and that scene's title for the Lock Screen. */
  scene: string
  title: string
}

export type NativeListenEvent = { id: number } & (
  | { kind: 'passage'; index: number }
  | { kind: 'word'; index: number; at: number; length: number }
  /** Held or carried on from outside the page: a button, a call, the earphones taken out. */
  | { kind: 'paused' }
  | { kind: 'playing' }
  /** Read to its end, or taken away before it: stopped, or another reading in its place. */
  | { kind: 'ended' }
  | { kind: 'stopped' }
)
