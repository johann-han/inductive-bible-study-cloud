import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// Dedicated production build for the separate new-IBS Render service.
// The existing legacy root service and the /next-preview PR build are untouched.
export default defineConfig({
  root: path.resolve(__dirname),
  base: '/',
  plugins: [react()],
  build: {
    outDir: path.resolve(__dirname, '../next-app-dist'),
    emptyOutDir: true,
    sourcemap: false
  }
});
