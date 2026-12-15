import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import autoprefixer from 'autoprefixer';
import tailwindcss from 'tailwindcss';
import { clientEnvDefines, previewFirebaseEnvPrefix, publicClientKeys, resolveBrowserEnv } from './scripts/client-scripts.mts';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(({ mode }) => {
  // Vite's default VITE_ exposure is disabled. Only the exact approved legacy
  // names below travel into the browser. Existing .env settings still work.
  const publicEnv = loadEnv(mode, root, [...publicClientKeys, previewFirebaseEnvPrefix]);
  return {
    root,
    plugins: [react()],
    envDir: false,
    envPrefix: [],
    define: clientEnvDefines(resolveBrowserEnv(publicEnv, process.env)),
    css: { postcss: { plugins: [tailwindcss(), autoprefixer()] } },
    server: {
      host: '127.0.0.1',
      port: 3000,
      strictPort: true,
      proxy: { '/api': { target: 'http://127.0.0.1:8787' } },
    },
    build: {
      outDir: 'build',
      // Keep the existing static prefixes used by production smoke checks.
      rolldownOptions: {
        output: {
          entryFileNames: 'static/js/main.[hash].js',
          hashCharacters: 'hex',
          chunkFileNames: 'static/js/[name].[hash].chunk.js',
          assetFileNames: 'static/[ext]/[name].[hash].[ext]',
        },
      },
    },
  };
});
