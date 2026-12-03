import { defineConfig, loadEnv } from "vite";
import path from "node:path";

export default defineConfig(({ mode }) => ({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    env: loadEnv(mode, process.cwd(), ""),
    // Integration tests share one database, so run files sequentially.
    fileParallelism: false,
  },
}));
