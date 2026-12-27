import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [vue()],
  base: './',
  build: {
    outDir: 'dist/pages',
    emptyOutDir: true,
    rollupOptions: {
      input: fileURLToPath(new URL('./src/pages/index.html', import.meta.url)),
      external: ['vue'],
      output: {
        format: 'iife',
        globals: { vue: 'Vue' }
      }
    }
  }
});
