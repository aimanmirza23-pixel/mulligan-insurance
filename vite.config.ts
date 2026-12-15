import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Relative base so the built app works on GitHub Pages project subpaths.
export default defineConfig({
  plugins: [react()],
  base: './',
})
