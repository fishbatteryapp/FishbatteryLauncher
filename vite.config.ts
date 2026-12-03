import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const pkg = JSON.parse(readFileSync(resolve(__dirname, "package.json"), "utf8"));

export default defineConfig({
  root: resolve(__dirname, "src"),
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version)
  },
  server: {
    port: 15000,
    strictPort: true
  },
  resolve: {
    alias: {
      "@": resolve(__dirname),
      "@/compat": resolve(__dirname, "compat"),
      "@/shared": resolve(__dirname, "shared")
    }
  },
  build: {
    outDir: resolve(__dirname, "dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, "src/index.html"),
        splash: resolve(__dirname, "src/splash.html")
      }
    }
  }
});
