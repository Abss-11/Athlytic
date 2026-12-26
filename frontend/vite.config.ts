import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    // Split stable vendor code so app deploys don't invalidate the React
    // runtime cache, and chart libraries load in parallel with (not inside)
    // the page chunk that needs them.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return "react-vendor";
          if (/node_modules\/(chart\.js|react-chartjs-2)\//.test(id)) return "chartjs-vendor";
          if (/node_modules\/recharts\//.test(id)) return "recharts-vendor";
          if (/node_modules\/axios\//.test(id)) return "axios-vendor";
          return undefined;
        },
      },
    },
  },
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
        changeOrigin: true,
      },
    },
  },
});
