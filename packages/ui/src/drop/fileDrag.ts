import { reactive, shallowReactive, shallowRef } from 'vue'

/**
 * A file being dragged over the window, from the computer.
 *
 * While one is, the drop spots show themselves (DropSpot.vue) and the rest of the app goes under
 * a paper mist (DropMist.vue). `mimes` holds the types of the dragged files, which the webview
 * gives before the drop (not their names): '' when it does not know one.
 */
export const fileDrag = reactive({ active: false, mimes: [] as string[] })

/** The spots on screen that take files: the mist leaves a clear window over each. */
export const dropSpots = shallowReactive(new Set<HTMLElement>())

/**
 * Drag events a drop spot has taken (DropSpot.vue): a spot inside another lights first, as the
 * event rises, and the spots around it see the event taken and stay unlit.
 */
export const takenDrags = new WeakSet<Event>()

/** Files dropped on the closed chat's seal, for the chat panel to take once it opens. */
export const chatDrop = shallowRef<File[]>([])

/**
 * Whether the dragged files include one that `takes` accepts. A file of unknown type counts as
 * taken: the spot decides once it has the file, rather than turning a good file away.
 */
export function dragTakes(takes: (mime: string) => boolean): boolean {
  if (!fileDrag.mimes.length) return true
  return fileDrag.mimes.some((m) => !m || takes(m))
}

export const takesImage = (m: string) => m.startsWith('image/')
/** The chat takes images, PDFs, text and Word files (attachmentKind in @shiro/ai). */
export const chatTakes = (m: string) =>
  takesImage(m) ||
  m === 'application/pdf' ||
  m.startsWith('text/') ||
  m === 'application/json' ||
  m.includes('wordprocessingml')

const hasFiles = (e: DragEvent) =>
  Array.from((e.dataTransfer?.types ?? []) as ArrayLike<string>).includes('Files')
const mimesOf = (e: DragEvent) =>
  Array.from(e.dataTransfer?.items ?? [])
    .filter((i) => i.kind === 'file')
    .map((i) => i.type)

/**
 * Follows file drags over the window. Enter and leave pair up over every element, so a count
 * of them reaching zero is the file leaving the window; a drop or the end of the drag stops it
 * too, and so does a second without any dragover (a drag cancelled outside the window).
 */
export function trackFileDrags(target: Window = window): () => void {
  let depth = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = () => {
    depth = 0
    clearTimeout(timer)
    if (!fileDrag.active) return
    fileDrag.active = false
    fileDrag.mimes = []
  }
  const alive = (e: DragEvent) => {
    clearTimeout(timer)
    timer = setTimeout(stop, 1200)
    if (fileDrag.active) return
    fileDrag.mimes = mimesOf(e)
    fileDrag.active = true
  }
  const enter = (e: DragEvent) => {
    if (!hasFiles(e)) return
    depth++
    alive(e)
  }
  const over = (e: DragEvent) => {
    if (hasFiles(e)) alive(e)
  }
  const leave = (e: DragEvent) => {
    if (!hasFiles(e)) return
    depth = Math.max(0, depth - 1)
    if (!depth) stop()
  }
  const on = [
    ['dragenter', enter],
    ['dragover', over],
    ['dragleave', leave],
    ['drop', stop],
    ['dragend', stop],
  ] as const
  for (const [type, fn] of on) target.addEventListener(type, fn as EventListener, true)
  return () => {
    stop()
    for (const [type, fn] of on) target.removeEventListener(type, fn as EventListener, true)
  }
}
