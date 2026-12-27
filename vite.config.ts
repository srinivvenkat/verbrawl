import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  // Phones can run the Android app on an older built-in browser than Vite's default expects.
  build: { target: 'chrome100', cssTarget: 'chrome100' },
  test: { environment: 'node' },
})
