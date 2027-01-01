import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  build: { target: ['chrome100', 'firefox102', 'safari15'] },
  test: { include: ['tests/**/*.test.ts'] },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // never swap the app in the middle of a bill
      manifest: {
        id: './', name: 'Corner shop POS', short_name: 'POS', description: 'Point of sale for small shops in Sri Lanka. Works offline.',
        start_url: './', scope: './', display: 'standalone', background_color: '#f5efe3', theme_color: '#f5efe3',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}', '**/{gemunu-libre,hanken-grotesk}-latin-wght-normal-*.woff2', '**/gemunu-libre-sinhala-*.woff2'],
        // Sinhala and Tamil fonts and the camera reader are kept after their first use.
        runtimeCaching: [{ urlPattern: /\.(?:woff2|wasm)$/, handler: 'CacheFirst', options: { cacheName: 'on-demand', expiration: { maxEntries: 30 } } }],
      },
    }),
  ],
})
