// Builds the static site into dist/: index, one page per project with a portfolio.md, and the CV page.
// Data: your GitHub repos (API) + LinkedIn export CSVs in /linkedin + site.config.json.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { marked } from 'marked';

const config = JSON.parse(await readFile('site.config.json', 'utf8'));
const OUT = 'dist';
const personalToken = process.env.PORTFOLIO_TOKEN; // fine-grained PAT: needed to see private repos
const token = personalToken || process.env.GITHUB_TOKEN;

// ---------- GitHub ----------
async function gh(path, raw = false) {
  const res = await fetch('https://api.github.com' + path, {
    headers: {
      Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub ${res.status} on ${path}: ${await res.text()}`);
  return raw ? res.text() : res.json();
}

async function listRepos() {
  const base = personalToken ? '/user/repos?affiliation=owner' : `/users/${config.github}/repos?type=owner`;
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await gh(`${base}&per_page=100&page=${page}`);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  for (const full of config.extraRepos ?? []) {
    const r = await gh(`/repos/${full}`);
    if (r) repos.push(r);
  }
  const exclude = new Set(config.exclude ?? []);
  return repos.filter((r) => !r.fork && !exclude.has(r.name) && !exclude.has(r.full_name));
}

// ---------- tiny parsers ----------
function frontmatter(src) {
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: src };
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2].replace(/\s+#.*$/, '').trim();
    if (/^\[.*\]$/.test(v)) v = v.slice(1, -1).split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    else if (v === 'true' || v === 'false') v = v === 'true';
    else if (v !== '' && !isNaN(v)) v = Number(v);
    else v = v.replace(/^["']|["']$/g, '');
    data[kv[1]] = v;
  }
  return { data, body: m[2] };
}

function parseCSV(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head = [], ...rest] = rows;
  return rest.filter((r) => r.some(Boolean)).map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

const linkedin = async (file) => (existsSync(`linkedin/${file}`) ? parseCSV(await readFile(`linkedin/${file}`, 'utf8')) : []);

function firstParagraph(md = '') {
  return md.split(/\r?\n\s*\r?\n/).map((p) => p.trim())
    .find((p) => p && !/^(#|!\[|\[!\[|<|```|---|===)/.test(p)) ?? '';
}

const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const monthYear = (iso) => new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
const span = (from, to) => [from, to || 'Present'].filter(Boolean).join(' – ');

// ---------- data ----------
async function loadProjects() {
  const projects = [];
  for (const r of await listRepos()) {
    const pm = await gh(`/repos/${r.full_name}/contents/portfolio.md`, true);
    if (r.private && !pm) continue; // private repos are opt-in via portfolio.md
    const { data, body } = pm ? frontmatter(pm) : { data: {}, body: '' };
    if (data.hidden) continue;
    const summary = pm ? '' : firstParagraph(await gh(`/repos/${r.full_name}/readme`, true) ?? '');
    projects.push({
      slug: r.name,
      title: data.title ?? r.name,
      tagline: data.tagline ?? r.description ?? '',
      status: data.status ?? (r.archived ? 'archived' : ''),
      tags: data.tags ?? r.topics ?? [],
      language: r.language,
      repo: r.private ? null : r.html_url,
      live: data.live || r.homepage || null,
      updated: r.pushed_at,
      featured: !!data.featured,
      order: data.order ?? 999,
      archived: r.archived || data.status === 'archived',
      bodyHtml: pm ? marked.parse(body) : null,
      summaryHtml: summary ? marked.parseInline(summary) : '',
    });
  }
  return projects.sort((a, b) => b.featured - a.featured || a.order - b.order || b.updated.localeCompare(a.updated));
}

// ---------- templates ----------
const page = (title, body, root = '.', cls = '') => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(config.headline)}">
<link rel="stylesheet" href="${root}/style.css"></head>
<body class="${cls}"><main>${body}</main>
<footer>Built from GitHub + LinkedIn · updated ${monthYear(new Date().toISOString())}</footer></body></html>`;

const links = (root) => [
  ...Object.entries(config.links ?? {}).map(([k, v]) => `<a href="${esc(v)}">${esc(k)}</a>`),
  config.email && `<a href="mailto:${esc(config.email)}">Email</a>`,
  `<a href="${root}/cv.pdf">CV (PDF)</a>`,
].filter(Boolean).join('');

const meta = (p) => [p.language, p.status, p.updated && `updated ${monthYear(p.updated)}`].filter(Boolean).map(esc).join(' · ');
const tags = (p) => (p.tags.length ? `<p class="tags">${p.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</p>` : '');
const href = (p) => (p.bodyHtml ? `projects/${p.slug}.html` : p.live || p.repo || '#');

const card = (p) => `<article class="card">
<h3><a href="${esc(href(p))}">${esc(p.title)}</a></h3>
<p>${esc(p.tagline)}</p>${p.summaryHtml && p.summaryHtml !== esc(p.tagline) ? `<p class="muted">${p.summaryHtml}</p>` : ''}
<p class="meta">${meta(p)}</p>${tags(p)}</article>`;

const experience = (positions) => positions.map((x) => `<div class="role">
<h3>${esc(x['Title'])} <span class="muted">· ${esc(x['Company Name'])}</span></h3>
<p class="meta">${esc(span(x['Started On'], x['Finished On']))}${x['Location'] ? ' · ' + esc(x['Location']) : ''}</p>
${x['Description'] ? `<p>${esc(x['Description']).replace(/\n/g, '<br>')}</p>` : ''}</div>`).join('');

const education = (rows) => rows.map((e) => `<div class="role">
<h3>${esc(e['School Name'])}</h3><p class="meta">${esc([e['Degree Name'], span(e['Start Date'], e['End Date'])].filter(Boolean).join(' · '))}</p></div>`).join('');

// ---------- build ----------
const [projects, positions, edu, skills] = await Promise.all([
  loadProjects(), linkedin('Positions.csv'), linkedin('Education.csv'), linkedin('Skills.csv'),
]);
const current = projects.filter((p) => !p.archived);
const past = projects.filter((p) => p.archived);

await mkdir(`${OUT}/projects`, { recursive: true });
await copyFile('style.css', `${OUT}/style.css`);
await writeFile(`${OUT}/.nojekyll`, '');
if (config.domain) await writeFile(`${OUT}/CNAME`, config.domain);

await writeFile(`${OUT}/index.html`, page(config.name, `
<header><h1>${esc(config.name)}</h1><p class="lead">${esc(config.headline)}</p>
${config.summary ? `<p>${esc(config.summary)}</p>` : ''}<nav>${links('.')}</nav></header>
<section><h2>Builds</h2><div class="grid">${current.map(card).join('')}</div></section>
${past.length ? `<section><h2>Past builds</h2><div class="grid">${past.map(card).join('')}</div></section>` : ''}
${positions.length ? `<section><h2>Experience</h2>${experience(positions)}</section>` : ''}`));

for (const p of projects.filter((p) => p.bodyHtml)) {
  await writeFile(`${OUT}/projects/${p.slug}.html`, page(`${p.title} · ${config.name}`, `
<p><a href="../index.html">← ${esc(config.name)}</a></p>
<header><h1>${esc(p.title)}</h1><p class="lead">${esc(p.tagline)}</p><p class="meta">${meta(p)}</p>${tags(p)}
<nav>${p.live ? `<a href="${esc(p.live)}">Live</a>` : ''}${p.repo ? `<a href="${esc(p.repo)}">Source</a>` : ''}</nav></header>
<article class="prose">${p.bodyHtml}</article>`, '..'));
}

const cvProjects = projects.filter((p) => !p.archived && (p.featured || p.bodyHtml));
await writeFile(`${OUT}/cv.html`, page(`${config.name} · CV`, `
<header><h1>${esc(config.name)}</h1><p class="lead">${esc(config.headline)}</p>
<p class="meta">${esc([config.location, config.email, config.domain].filter(Boolean).join(' · '))}</p>
<p class="meta">${Object.values(config.links ?? {}).map(esc).join(' · ')}</p></header>
${config.summary ? `<section><h2>Summary</h2><p>${esc(config.summary)}</p></section>` : ''}
${positions.length ? `<section><h2>Experience</h2>${experience(positions)}</section>` : ''}
${cvProjects.length ? `<section><h2>Selected projects</h2>${cvProjects.map((p) => `<div class="role">
<h3>${esc(p.title)}${p.live ? ` <span class="muted">· ${esc(p.live)}</span>` : ''}</h3><p>${esc(p.tagline)}</p>
<p class="meta">${esc([p.language, ...p.tags].filter(Boolean).join(' · '))}</p></div>`).join('')}</section>` : ''}
${edu.length ? `<section><h2>Education</h2>${education(edu)}</section>` : ''}
${skills.length ? `<section><h2>Skills</h2><p>${skills.map((s) => esc(s['Name'])).join(' · ')}</p></section>` : ''}`, '.', 'cv'));

console.log(`Built ${projects.length} projects (${projects.filter((p) => p.bodyHtml).length} with pages), ${positions.length} roles → ${OUT}/`);
