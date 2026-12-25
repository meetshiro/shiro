import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

/** A file of core, ai, editor or sdk (not of their dependencies), wherever the repository is. */
const SHARED_PACKAGE = /[\\/]packages[\\/](?:ai|core|editor|sdk)[\\/](?!.*node_modules)/

// One Vite build serves both the Tauri desktop shell and the plain web build.
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    target: 'es2022',
    sourcemap: true,
    rolldownOptions: {
      treeshake: {
        // The shared packages are imported through their index files, which name everything. In
        // this build they are taken as free of side effects, so the first page carries only what
        // it uses of them and the rest stays in the chunks that do (the MCP server, an agent's
        // tools). It is said here and not in their package.json: the CLI's bundler reads that
        // flag too and then starts a module before the one it reads a constant from.
        moduleSideEffects: (id) => (SHARED_PACKAGE.test(id) ? false : undefined),
      },
    },
  },
})
