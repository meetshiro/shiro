// The writing desk (docs/desk): Shiro outside its main window, in the desktop app. The shell holds
// the system shortcut, the tray and the two small windows; this is how the client talks to it.

/** The desk's settings on this computer (the shell's `desk.json`), never on the account. */
export interface DeskSettings {
  /** The keys that open the capture window, as the shell reads them (`Shift+Super+KeyI`). */
  captureKey: string | null
  /** The keys that open it already recording a memo. */
  voiceKey: string | null
  /** The memo records while the voice keys are held. */
  voiceHold: boolean
  /** Shiro stays in the tray once its last window closes. Null: on while a shortcut is set. */
  keepReady: boolean | null
  /** The pill shows during a sprint while Shiro is not in front. */
  pill: boolean
  /** The capture field starts with the clipboard's text. */
  clipboard: boolean
  /** The address of the browser's page is added to a capture (macOS). */
  browserUrl: boolean
}

/** Why a shortcut does not work, or keys cannot be one. */
export type DeskKeyProblem = 'taken' | 'invalid' | 'bare' | 'reserved' | 'wayland'

export interface DeskState {
  settings: DeskSettings
  os: 'macos' | 'windows' | 'linux'
  /** Whether Shiro does stay once its last window closes: the setting, and a tray to show it. */
  ready: boolean
  /** The tray item is there. Without one (Linux, no tray library) Shiro never stays. */
  tray: boolean
  /** A GNOME desktop, which shows tray icons only with an extension. */
  gnome: boolean
  /** A Wayland session: no app can take system keys by itself there. */
  wayland: boolean
  /** The desktop's shortcuts portal answered, and holds the keys. */
  portal: boolean
  /** The keys the portal gave, as the desktop writes them. */
  portalKeys: { capture?: string; voice?: string }
  /** The tray's Pause shortcut is on. */
  paused: boolean
  problems: { capture?: DeskKeyProblem; voice?: DeskKeyProblem }
  /** Keys to offer, the default first, when the ones set are taken. */
  suggested: string[]
  /** A command that opens the capture window of the running copy, to bind in the desktop. */
  command: string
  /** Whether Shiro starts with the computer; null where that cannot be told. */
  autostart: boolean | null
}

/** What the capture window is told each time it is shown. */
export interface DeskCapture {
  /** How it was opened; null when the window only looks again (a second take). */
  shown: { voice: boolean; text: string | null; hold: boolean } | null
  /** The book open in the app window last in front, by project id. */
  project: string | null
  /** The clipboard's text, when the writer turned that on. */
  clipboard: string | null
  /** An app window is open: it keeps the tray's numbers, so this window need not. */
  appOpen: boolean
}

/** The lines of the tray, made by the client in the writer's language. */
export interface DeskTray {
  /** Beside the icon in the Mac's menu bar: `412/1,000`. */
  title: string
  /** Today's words, the goal and the run in one line. */
  status: string
  capture: string
  voice: string
  sprint: string
  sprints: { id: string; text: string }[]
  pause: string
  open: string
  quit: string
}

/** The sprint the pill shows, as the window that runs it sees it. */
export interface DeskSprint {
  phase: 'sprint' | 'break' | 'done'
  /** When the phase ends, in milliseconds since the epoch; null while paused. */
  endsAt: number | null
  /** Milliseconds left when paused. */
  left: number
  words: number
  target?: number
  /** `done`: the writer's run after it, in days or weeks; 0 for none, as when writing freely. */
  run?: number
  mode?: 'daily' | 'weekly' | 'free'
}

/** Something the tray asks of an app window. */
export type DeskAction = { kind: 'sprint'; minutes: number | null } | { kind: 'new-project' }

export interface Desk {
  get(): Promise<DeskState>
  /** Changes settings; keys that cannot be a shortcut reject with their problem's code. */
  set(patch: Partial<DeskSettings> & { autostart?: boolean }): Promise<DeskState>
  /** Calls back when the shell's side changed (a pause from the tray, the portal answering). */
  onChange(cb: () => void): Promise<() => void>

  showCapture(opts?: { voice?: boolean; text?: string }): Promise<void>
  hideCapture(): Promise<void>
  /** What the capture window was asked when shown, handed over once. */
  takeCapture(): Promise<DeskCapture>
  /** Calls back each time the capture window is shown. */
  onCapture(cb: () => void): Promise<() => void>
  /** The capture window was hidden by the shell (the shortcut pressed again). */
  onCaptureHidden(cb: () => void): Promise<() => void>
  /** The voice keys: pressed again while the window shows, or let go after being held. */
  onVoice(cb: (what: 'toggle' | 'release') => void): Promise<() => void>
  /** The address of the browser's page, when it could be read (macOS). */
  onCaptureUrl(cb: (url: string) => void): Promise<() => void>
  /** Whether dictation is listening in a book: a memo is written out after it. */
  dictationLive(): Promise<boolean>

  /** An app window says which book it shows. */
  project(id: string | null): void
  tray(text: DeskTray): void
  sprint(s: DeskSprint | null): void
  /** The sprint as last sent, for the pill when its page loads. */
  sprintNow(): Promise<DeskSprint | null>
  onSprint(cb: (s: DeskSprint | null) => void): Promise<() => void>
  /** What the tray asked of this app window, handed over once. */
  takeAction(): Promise<DeskAction | null>
  onAction(cb: () => void): Promise<() => void>
  /** Opens the app's window from a desk window, with something to do there. */
  open(action?: DeskAction): Promise<void>
}
