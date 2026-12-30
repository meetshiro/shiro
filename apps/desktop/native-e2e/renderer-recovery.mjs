// Linux only. The application and every process targeted here belong to this test.
// The assertion waits for Vue to mount again, not just for another process to start.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const minutes = Number(process.env.SHIRO_SOAK_MINUTES ?? 0)
if (!Number.isSafeInteger(minutes) || minutes < 0) throw new Error('Invalid SHIRO_SOAK_MINUTES')
const dir = await mkdtemp(join(tmpdir(), 'shiro-renderer-'))
const app = spawn(process.argv[2], [], {
  stdio: 'inherit',
  env: {
    ...process.env,
    HOME: dir,
    XDG_CONFIG_HOME: join(dir, 'config'),
    XDG_CACHE_HOME: join(dir, 'cache'),
    XDG_DATA_HOME: join(dir, 'data'),
  },
})
const log = join(dir, 'data', 'com.meetshiro.app', 'diagnostics', 'health.log')
const running = () => app.exitCode === null && app.signalCode === null
async function waitForMount(count) {
  for (let i = 0; i < 300 && running(); i++) {
    const events = await readFile(log, 'utf8').catch(() => '')
    if ((events.match(/ renderer-ready /g) ?? []).length >= count) {
      if (count === 1 || events.includes(' webkit-termination ')) return
    }
    await sleep(100)
  }
  throw new Error('Expected Shiro frontend mount ' + count)
}

try {
  await waitForMount(1)
  const children = await readFile('/proc/' + app.pid + '/task/' + app.pid + '/children', 'utf8')
  let killed = 0
  for (const pid of children.trim().split(/\s+/).filter(Boolean)) {
    const status = await readFile('/proc/' + pid + '/status', 'utf8').catch(() => '')
    if (
      running() &&
      status.startsWith('Name:\tWebKitWeb') &&
      status.includes('\nPPid:\t' + app.pid + '\n')
    ) {
      process.kill(Number(pid), 'SIGKILL')
      killed++
    }
  }
  if (!killed) throw new Error('No WebKit web process found in the test app')
  await waitForMount(2)
  console.log('Renderer recovered in the same Shiro process')
  // The regular check stops here. A long run samples each minute and fails if
  // there is another crash or the largest web process grows by more than 512 MiB.
  let baseline
  let previous = await readFile(log, 'utf8')
  for (let minute = 1; minute <= minutes; minute++) {
    await sleep(60_000)
    if (!running()) throw new Error('Shiro exited during the soak')
    const current = await readFile(log, 'utf8')
    const events = current.startsWith(previous) ? current.slice(previous.length) : current
    previous = current
    if (events.includes(' webkit-termination ')) throw new Error('Additional renderer crash')
    const rss = [...events.matchAll(/ renderer-kib (\d+)/g)].map((m) => Number(m[1]))
    if (rss.length) {
      const peak = Math.max(...rss)
      baseline ??= peak
      console.log('Minute', minute, 'largest renderer KiB', peak)
      if (peak - baseline > 512 * 1024) throw new Error('Renderer grew by over 512 MiB')
    }
  }
  if (minutes >= 2 && !baseline) throw new Error('No renderer memory samples')
} finally {
  if (running()) {
    const exited = once(app, 'exit')
    app.kill('SIGTERM')
    await exited
  }
  await rm(dir, { recursive: true, force: true })
}
