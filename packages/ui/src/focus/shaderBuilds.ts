/**
 * The shader builds a WebGL scene is waiting on.
 *
 * three.js's `compileAsync` checks every 10 ms, from a timer, whether each material's program is
 * ready, reading the renderer's record of that material. Disposing the material or the renderer
 * empties that record, so the next check throws from the timer, where no `catch` reaches it (the
 * Far waters nook left while its shaders built). A scene that goes while a build runs is let go
 * only once every build has ended.
 */
export class ShaderBuilds {
  private running = new Set<Promise<void>>()

  /** Waits for a build to end, `limit` ms at most; the build is still followed after that. */
  wait(build: Promise<unknown>, limit: number): Promise<void> {
    const ended: Promise<void> = build.then(
      () => void this.running.delete(ended),
      () => void this.running.delete(ended),
    )
    this.running.add(ended)
    return Promise.race([ended, new Promise<void>((done) => setTimeout(done, limit))])
  }

  /** Calls `release` once no build is running: at once when none is. */
  whenIdle(release: () => void) {
    if (!this.running.size) return release()
    void Promise.allSettled([...this.running]).then(() => this.whenIdle(release))
  }
}
