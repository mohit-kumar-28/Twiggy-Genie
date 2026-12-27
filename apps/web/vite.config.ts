import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": ["react", "react-dom", "react-router-dom"],
          "vendor-icons": ["lucide-react"],
          "vendor-markdown": ["react-markdown"]
        }
      }
    }
  },
  server: {
    port: 5173,
    proxy: {
      "/health": "http://localhost:4000",
      "/api": "http://localhost:4000",
      "/mcp": "http://localhost:4000"
    }
  },
  test: {
    environment: "jsdom"
  }
});
