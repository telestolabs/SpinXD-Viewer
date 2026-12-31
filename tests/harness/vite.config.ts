import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname,
  server: {
    allowedHosts: ["clank", "localhost", "127.0.0.1"],
  },
  preview: {
    allowedHosts: ["clank", "localhost", "127.0.0.1"],
  },
});
