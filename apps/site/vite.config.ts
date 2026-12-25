import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: {
    allowedHosts: ["clank", "localhost", "127.0.0.1"],
  },
  preview: {
    allowedHosts: ["clank", "localhost", "127.0.0.1"],
  },
});
