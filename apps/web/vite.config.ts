import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // GitHub Pages serves the app from /repo-name/, so the workflow sets this.
  base: process.env.BASE_PATH ?? "/",
  plugins: [
    react(),
    VitePWA({
      // "prompt" means a new version never reloads the page under you mid-thought.
      registerType: "prompt",
      workbox: { globPatterns: ["**/*.{js,css,html,svg,png,woff2}"] },
      includeAssets: ["favicon.ico", "icon.svg", "apple-touch-icon-180x180.png"],
      manifest: {
        name: "LifeOS",
        short_name: "LifeOS",
        description: "An external memory: capture first, organize later.",
        theme_color: "#0d1117",
        background_color: "#0d1117",
        display: "standalone",
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
});