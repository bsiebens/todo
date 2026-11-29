/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// Set by the Tauri CLI when it builds the desktop app. The desktop app loads its files
// from the app bundle, so it needs no service worker or install manifest.
const desktop = !!process.env.TAURI_ENV_PLATFORM;

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  clearScreen: false,
  plugins: [
    react(),
    VitePWA({
      disable: desktop,
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'ToDo',
        short_name: 'ToDo',
        description: 'Personal tasks for home and office',
        theme_color: '#2563eb',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
        // Lets the installed app take things from the Windows and Android share sheets
        // (src/ui/share-target.ts). iPhone and iPad don't support this; they use a Shortcut.
        share_target: { action: '/', method: 'GET', params: { title: 'share_title', text: 'share_text', url: 'share_url' } },
      },
      workbox: {
        importScripts: ['push-sw.js'],
        navigateFallbackDenylist: [/^\/api\//, /^\/outlook\//],
        globPatterns: ['**/*.{js,css,html,svg,wasm}'],
        globIgnores: ['outlook/**'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  // `npm run dev` and `npm run preview` talk to a sync server started with `npm run dev:server`.
  server: { strictPort: true, proxy: { '/api': { target: 'http://localhost:8080', ws: true } } },
  preview: { proxy: { '/api': { target: 'http://localhost:8080', ws: true } } },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es' },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'server/**/*.test.ts'] },
});
