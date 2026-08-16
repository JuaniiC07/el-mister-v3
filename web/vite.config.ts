import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174,
    proxy: {
      "/api": "http://localhost:4311",
      "/faces": "http://localhost:4311",
      "/teams": "http://localhost:4311",
      "/flags": "http://localhost:4311",
      "/ws": { target: "ws://localhost:4311", ws: true },
    },
  },
});
