/**
 * Whether this machine can draw the 3D table (docs/decks.md, "The table"): a graphics card, not a
 * software renderer. Without one the spine is laid out flat, as a row. Apart from the scene so
 * that asking does not load three.js.
 */
export function canDrawTable(): boolean {
  try {
    if (localStorage.getItem('shiro.decks.table3d') === 'on') return true
  } catch {
    // No storage: ask the GPU.
  }
  try {
    const gl = document
      .createElement('canvas')
      .getContext('webgl2', { failIfMajorPerformanceCaveat: true })
    if (!gl) return false
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)
  } catch {
    return false
  }
}
