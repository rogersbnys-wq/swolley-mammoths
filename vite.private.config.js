import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/* builds the private copy as one HTML file: npm run build:private */
const oneFile = {
  name: "one-file", enforce: "post",
  generateBundle(_, bundle) {
    const js = Object.values(bundle).find((f) => f.type === "chunk").code.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
    const css = Object.values(bundle).filter((f) => f.fileName.endsWith(".css")).map((f) => f.source).join("\n");
    Object.keys(bundle).forEach((k) => delete bundle[k]);
    this.emitFile({ type: "asset", fileName: "index.html", source: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Swolley Mammoths</title>
<meta name="claude:search" content="A private lifting log with an AI coach. Log sets, build plans, set goals, and ask the coach questions about your own training. Dark, gym-style phone app with Today, Plans, Coach, Lifts and History tabs. Also called a workout tracker or gym log.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#1A1D22">
<style>:root{color-scheme:dark}
${css}</style>
</head>
<body>
<div id="root"></div>
<script type="module">${js}</script>
</body>
</html>` });
  },
};
export default defineConfig({
  plugins: [react(), oneFile], publicDir: false,
  build: { outDir: "dist-private", rollupOptions: { input: "src/private/main.jsx" }, cssCodeSplit: false },
});
