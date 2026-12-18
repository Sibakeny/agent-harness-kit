import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The dashboard gives the app `@kirocrew/app-sdk` at run time. Tests get a small stand-in.
const sdkStub = fileURLToPath(new URL('./test/sdk-stub.tsx', import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@kirocrew\/app-sdk\/ui$/, replacement: sdkStub },
      { find: /^@kirocrew\/app-sdk$/, replacement: sdkStub },
    ],
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
    restoreMocks: true,
  },
})
