import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Each business's app manifest (/manifests/<slug>) comes from the API.
// In production the same is done by vercel.json; here, for npm run dev / preview.
const manifestProxy = {
  '/manifests': {
    target: process.env.VITE_API_URL ?? 'http://localhost:3333',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/manifests\/([^/?]+)/, '/public/establishments/$1/manifest'),
  },
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Installable app (PWA): manifest with name and icons + service worker
    // that keeps the app's files on the phone, so it opens even offline.
    // Only active in the build (npm run build / preview), not in "npm run dev".
    VitePWA({
      // A new version waits until the person taps "Atualizar" (components/UpdateBanner.tsx),
      // so a page that is open is never swapped in the middle of a booking
      registerType: 'prompt',
      manifest: {
        id: '/',
        name: 'Kortakí',
        short_name: 'Kortakí',
        description: 'Agende seu horário em barbearias, salões e manicures.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        // Opens like an app, without the browser bar
        display: 'standalone',
        orientation: 'portrait',
        // Splash screen while opening (Android). One color only (the manifest can't follow the
        // light/dark choice): the dark background, the same as the app's own opening screen
        // (SplashScreen.tsx), so one leads into the other without a jump.
        background_color: '#141416',
        theme_color: '#141416', // phone's top bar until the page sets its own
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          // Full square: Android cuts its own shape (circle, rounded square...)
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // The map (MapLibre, ~300 KB) only downloads when a map appears, never on install
        globIgnores: ['**/MapLibreMap-*'],
        // Any screen of the app (/painel, /barbearia-do-ze...) opens from the saved index.html.
        // API data is not saved: it always comes fresh from the internet.
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//, /^\/manifests\//],
        // Shows the booking reminders and opens the app when one is tapped
        importScripts: ['push-handler.js'],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: manifestProxy,
  },
  preview: {
    proxy: manifestProxy,
  },
})
