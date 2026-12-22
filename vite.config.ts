import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  base: './',
  build: { outDir: mode === 'apk' ? 'dist-apk' : 'dist' },
  plugins: [
    preact(),
    // No aplicativo Android a tela vai até as bordas; no site isso cortava o menu.
    mode === 'apk' && { name: 'tela-cheia', transformIndexHtml: (h: string) => h.replace('initial-scale=1,', 'initial-scale=1, viewport-fit=cover,') },
    VitePWA({
      disable: mode === 'apk',
      registerType: 'prompt',
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'Vendas Allterra',
        short_name: 'Vendas',
        description: 'Lançamento e acompanhamento de vendas',
        lang: 'pt-BR',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#163C35',
        theme_color: '#163C35',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg,webmanifest,woff2}'], navigateFallback: 'index.html' },
    }),
  ],
}))
