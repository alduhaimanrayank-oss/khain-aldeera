/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Expose on the local network so phones on the same Wi‑Fi can open it.
  server: { host: true },
  preview: { host: true },
  test: {
    globals: true,
    environment: "node",
  },
});
