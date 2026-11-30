import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    // Automatically builds directly into backend/public/ (no manual copying needed!)
    outDir: "../backend/public",
    emptyOutDir: true
  },
  server: { proxy: { "/api": "http://localhost:4000" } }
});
