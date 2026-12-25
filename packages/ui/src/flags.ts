/**
 * Build-time switches, read from the app's env (`VITE_SHIRO_*`, a `.env*` file or the build's
 * environment).
 */

/**
 * `VITE_SHIRO_CARNET=off` hides the Carnet for now: no Carnet door on the new project page, no
 * "as a Carnet" in the import dialog, and Open folder opens a folder as a book without asking.
 * Carnets already made still open as they are. Unset: the Carnet is on. Production builds set it
 * off (the apps' `.env.production`); dev servers and the e2e build keep it on.
 */
export const carnetOn = import.meta.env.VITE_SHIRO_CARNET !== 'off'
