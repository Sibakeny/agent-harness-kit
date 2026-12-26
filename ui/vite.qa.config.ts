// The QA preview's host modules: React, and a stand-in for `@kirocrew/app-sdk`, built from qa/preview/host/ into
// qa/preview/dist/ (git-ignored). `npm run qa:build` in ui/. The page itself is not built here: the preview serves
// the committed ui/dist/index.mjs as it is, and an import map in qa/preview/index.html leads its imports to these files.
//
// The config lives in ui/ because that is where vite is installed; a config elsewhere cannot import it.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const preview = fileURLToPath(new URL('../qa/preview', import.meta.url))
// React is installed under ui/node_modules; a file under qa/ cannot find it by its bare name.
const dep = (file: string) => fileURLToPath(new URL(`./node_modules/${file}`, import.meta.url))

export default defineConfig({
  root: preview,
  publicDir: false,
  logLevel: 'warn',
  // React's package picks its build by this; a library build leaves it in place, and a browser has no `process`.
  define: { 'process.env.NODE_ENV': '"production"' },
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: [
      { find: /^react$/, replacement: dep('react/index.js') },
      { find: /^react\/jsx-runtime$/, replacement: dep('react/jsx-runtime.js') },
      { find: /^react-dom$/, replacement: dep('react-dom/index.js') },
      { find: /^react-dom\/client$/, replacement: dep('react-dom/client.js') },
    ],
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    lib: {
      entry: {
        react: 'host/react.ts',
        'jsx-runtime': 'host/jsx-runtime.ts',
        sdk: 'host/sdk.tsx',
        'sdk-ui': 'host/sdk-ui.tsx',
        main: 'host/main.tsx',
      },
      formats: ['es'],
      fileName: (_format, name) => `${name}.mjs`,
    },
  },
})
