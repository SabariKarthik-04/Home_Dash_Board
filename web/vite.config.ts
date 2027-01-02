import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true, assetsInlineLimit: 0 },
  // `npm run dev:web` serves the pages and passes data requests to the server on port 3000.
  server: { host: "127.0.0.1", proxy: { "/api": "http://127.0.0.1:3000", "/download": "http://127.0.0.1:3000" } },
});
