import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  root: __dirname,
  base: "./",
  plugins: [react()],
  build: { outDir: resolve(__dirname, "../ui-dist"), emptyOutDir: true },
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:4317", "/events": "http://127.0.0.1:4317" } },
});
