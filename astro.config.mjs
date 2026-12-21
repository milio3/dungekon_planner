import vercel from "@astrojs/vercel";
import { defineConfig } from "astro/config";

export default defineConfig({
  output: "static",
  adapter: vercel(),
  server: { port: 8140 },
  vite: {
    ssr: { external: ["@electric-sql/pglite"] },
  },
});
