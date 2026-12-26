/**
 * The keys that take the caret to an edge, on the computer the tests run on. On a Mac, Home and End
 * scroll and leave the caret where it is.
 */
const mac = process.platform === 'darwin'
export const LINE_START = mac ? 'Meta+ArrowLeft' : 'Home'
export const LINE_END = mac ? 'Meta+ArrowRight' : 'End'
export const TEXT_START = mac ? 'Meta+ArrowUp' : 'Control+Home'
export const TEXT_END = mac ? 'Meta+ArrowDown' : 'Control+End'
