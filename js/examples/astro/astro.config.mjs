import node from "@astrojs/node";
import { defineConfig } from "astro/config";

// Pages render on each request, so a publish shows at once.
export default defineConfig({ output: "server", adapter: node({ mode: "standalone" }) });
