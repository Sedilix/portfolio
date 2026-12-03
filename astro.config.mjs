import { defineConfig } from 'astro/config';
import config from './site.config.json' with { type: 'json' };

// No custom domain yet: GitHub Pages serves the site under /<repo>.
const repo = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'portfolio';

export default defineConfig({
  site: config.domain ? `https://${config.domain}` : `https://${config.github.toLowerCase()}.github.io`,
  base: config.domain ? '/' : `/${repo}`,
  // Flat .html files keep the URLs (cv.html). Inlined CSS lets pdf.mjs render cv.html straight from disk.
  build: { format: 'file', inlineStylesheets: 'always' },
});
