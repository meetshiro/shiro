import type { CoursePack } from '@shiro/core'

/** A course's own light as CSS variables (docs/courses.md), the same in both themes. */
export function courseVars(c: CoursePack): Record<string, string> {
  return {
    '--course-night': c.colours.night,
    '--course-deep': c.colours.deep,
    '--course-glow': c.colours.glow,
  }
}
