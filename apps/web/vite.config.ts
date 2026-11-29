import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

const apiTarget = process.env.WEB_API_TARGET ?? "http://127.0.0.1:3000";

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: apiTarget, ws: true, rewrite: (path) => path.replace(/^\/api/, "") },
    },
  },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
