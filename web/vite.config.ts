import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true, assetsInlineLimit: 0 },
  // `npm run dev:web` serves the pages and passes data requests to the server on port 3000.
  server: { proxy: { "/api": "http://localhost:3000" } },
});
