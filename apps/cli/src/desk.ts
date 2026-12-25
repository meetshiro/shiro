// `shiro capture`: opens the desktop app's capture window (docs/desk) from a terminal, a script or
// a desktop shortcut. It reaches the copy of the app that is running through its shiro://capture
// link, or by starting the app's own program again, which hands the request over and exits. On
// Wayland, where no app can take a system shortcut by itself, this is what a shortcut runs.
import { spawn } from 'node:child_process'
import { parseArgs } from 'node:util'

interface Io {
  out: (line: string) => void
  err: (line: string) => void
}

/** `shiro://capture`, with the text to start with and whether to record a memo at once. */
export function captureLink(text = '', voice = false): string {
  const query = [
    ...(voice ? ['voice=1'] : []),
    ...(text.trim() ? [`text=${encodeURIComponent(text.trim())}`] : []),
  ]
  return `shiro://capture${query.length ? `?${query.join('&')}` : ''}`
}

/** The program that opens the link: the app itself when `app` names it, else the system's opener. */
export function captureLauncher(
  link: string,
  platform: NodeJS.Platform,
  app?: string,
): { command: string; args: string[] } {
  if (app) return { command: app, args: [link] }
  if (platform === 'darwin') return { command: 'open', args: [link] }
  // Not `start`: the command shell would read the link's `&` as its own.
  if (platform === 'win32')
    return { command: 'rundll32', args: ['url.dll,FileProtocolHandler', link] }
  return { command: 'xdg-open', args: [link] }
}

export type Launch = (command: string, args: string[]) => Promise<void>

/** Starts the program and lets it go: the capture window is the app's, not this command's. */
const detached: Launch = (command, args) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'ignore', detached: true })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })

export async function captureCommand(
  args: string[],
  io: Io,
  launch: Launch = detached,
  env: { platform: NodeJS.Platform; app?: string } = {
    platform: process.platform,
    ...(process.env.SHIRO_APP ? { app: process.env.SHIRO_APP } : {}),
  },
): Promise<number> {
  let parsed
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: { voice: { type: 'boolean' } },
    })
  } catch (e) {
    io.err((e as Error).message)
    return 2
  }
  const link = captureLink(parsed.positionals.join(' '), !!parsed.values.voice)
  const { command, args: with_ } = captureLauncher(link, env.platform, env.app)
  try {
    await launch(command, with_)
  } catch {
    io.err(
      env.app
        ? `Could not start ${env.app}. SHIRO_APP must be the desktop app's own program.`
        : `Could not open ${link}. Is the Shiro desktop app installed? Set SHIRO_APP to its program to start it directly.`,
    )
    return 1
  }
  return 0
}
