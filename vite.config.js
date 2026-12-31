import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // GitHub Pages serves this app from a subpath
  // (rogersbnys-wq.github.io/swolley-mammoths/) and needs that prefix
  // on every asset path; Netlify and Vercel serve it from their own
  // domain root and need no prefix at all. Hardcoding the subpath here
  // once broke Netlify silently: if its auto-deploy ever resumes (the
  // same repo, same branch), it rebuilds whatever's in this file too,
  // and a GitHub-Pages-only base path means every JS/CSS request on
  // Netlify's domain 404s — a blank page with no error, not something
  // a reload or an offline cache can fix, since the deployed app never
  // had a working build to fall back to in the first place.
  // GITHUB_ACTIONS is set automatically by GitHub's own runners and by
  // nothing else, so this picks the right one without anyone having to
  // remember to toggle it by hand.
  base: process.env.GITHUB_ACTIONS ? "/swolley-mammoths/" : "/",
});
