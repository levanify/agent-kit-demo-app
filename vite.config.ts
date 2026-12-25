import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "web",
  plugins: [react()],
  resolve: { dedupe: ["react", "react-dom"] },
  build: { outDir: "../dist", emptyOutDir: true },
});
