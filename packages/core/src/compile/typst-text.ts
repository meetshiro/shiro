// The pieces every Typst source is written with.

/** Escapes text for Typst markup. */
export function typstText(s: string): string {
  return s.replace(/[\\#*_`$<>@[\]~/=+'"-]/g, (c) => `\\${c}`)
}

/** Text as a Typst string. */
export const typstString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

/** Where an image sits in the Typst project: give these files to the engine with the source. */
export const typstImagePath = (name: string) => `/images/${name}`
