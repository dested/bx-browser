import { createElement } from "react";
import { defineConfig } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Renders the page into index.html at build time, so the HTML that ships
 * carries the real copy (crawlers, no-JS readers) instead of an empty div.
 * The client hydrates it (main.tsx), so nothing the page renders may depend
 * on the browser: motion preferences are handled in CSS only.
 */
function prerender(): Plugin {
  return {
    name: "bx-prerender",
    apply: "build",
    async transformIndexHtml(html) {
      const [{ renderToString }, { StrictMode }, { App }] = await Promise.all([
        import("react-dom/server"),
        import("react"),
        import("./src/App"),
      ]);
      const markup = renderToString(createElement(StrictMode, null, createElement(App)));
      return html.replace('<div id="root"></div>', `<div id="root">${markup}</div>`);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), prerender()],
});
