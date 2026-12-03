# Portfolio

Personal portfolio + CV, generated from my GitHub repos and LinkedIn export. Static site on GitHub Pages, rebuilt on push and nightly.

## How it works

- **Projects:** every non-fork repo I own. Public repos appear automatically; private repos only if they contain a `portfolio.md`.
  - Repo with `portfolio.md` (see `portfolio.example.md`) → full project page with the why and key decisions.
  - Repo without one → card from its description + first README paragraph.
  - Archived → "Past builds". `hidden: true` in `portfolio.md` or `exclude` in config → left out.
- **Companies and hand-written builds:** one file each in `content/`, in the `portfolio.md` format. `kind: company` lists it under Companies; logos go in `public/logos/`.
- **Experience / education / skills:** CSVs from the LinkedIn export in `/linkedin`.
- **CV:** `cv.html`, rendered to `cv.pdf` by headless Chromium on every build.
- **Hero art:** the torn paper is SVG in `src/components/Hero.astro`; the street inside it and the Merlion are `public/art/scene.webp` and `public/art/merlion.webp`, painted by `art/singapore.py` with [claude-drawing-skill](https://github.com/cloveric/claude-drawing-skill) (needs numpy + Pillow; run it once, commit the image).
- **Build:** `build.mjs` writes the data to `src/data/site.json`; Astro renders the pages in `src/pages` into `dist/`.

## Setup

1. Edit `site.config.json` (GitHub username, headline, summary, links, domain).
2. Push to a **public** repo, then Settings → Pages → Source: **GitHub Actions**.
3. Optional, for private repos: create a fine-grained token (all repositories, read-only *Contents* + *Metadata*) and save it as the repo secret `PORTFOLIO_TOKEN`.
4. Optional, for org repos: add `"org/repo"` entries to `extraRepos` (the token needs access to that org).
5. Custom domain: set `domain` in config, enter it under Settings → Pages, and point DNS at GitHub Pages.

## Local

Needs Node 24.

```sh
npm install && npx playwright install chromium
GITHUB_TOKEN=$(gh auth token) npm run build && npm run pdf
npm run preview   # serves dist/ at http://localhost:4321/portfolio/
```
