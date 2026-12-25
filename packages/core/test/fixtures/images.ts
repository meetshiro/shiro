/** A 4 × 3 PNG. */
export const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEElEQVR4nGPY4GAARww4OQANdg2BKuj5GAAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
)
