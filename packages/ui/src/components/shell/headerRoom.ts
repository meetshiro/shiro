import type { InjectionKey, Ref } from 'vue'

/**
 * How wide the sheet header's row is once the drawer beside it has settled. A control that goes
 * compact on a narrow sheet reads this rather than its own width, so it changes once, as the drawer
 * starts to move, not halfway through the slide. 0 while the sheet is not measured yet.
 */
export const HEADER_ROOM: InjectionKey<Readonly<Ref<number>>> = Symbol('headerRoom')

/**
 * How many pages show who is here in their own first row (a World entry's star and menu). While
 * one does, the sheet header leaves its faces out: in World the header floats over the page, and
 * its faces landed on the page's star.
 */
export const PAGE_FACES: InjectionKey<Ref<number>> = Symbol('pageFaces')
