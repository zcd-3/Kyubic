import { defineConfig } from "vite";

export default defineConfig({
  server: {
    proxy: {
      "/cubeast-api": {
        target: "https://api.cubeast.com",
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/cubeast-api/, "/api"),
      },
    },
  },
});
