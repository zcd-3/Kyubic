import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { createDeepSeekProxyPlugin } from "./server/deepseekProxy";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "DEEPSEEK_");
  return {
    server: {
      port: 5173,
      strictPort: true,
    },
    plugins: [
      react(),
      createDeepSeekProxyPlugin({
        apiKey: env.DEEPSEEK_API_KEY ?? "",
        baseUrl:
          env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com",
        model: env.DEEPSEEK_MODEL ?? "deepseek-v4-flash",
      }),
    ],
    worker: {
      format: "es",
    },
  };
});
