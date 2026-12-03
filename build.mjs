// Data layer: your GitHub repos (API) + LinkedIn export CSVs in /linkedin + site.config.json
// -> src/data/site.json, which the Astro pages render.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { marked } from 'marked';

const config = JSON.parse(await readFile('site.config.json', 'utf8'));
const OUT = 'src/data/site.json';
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

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- data ----------
async function loadProjects() {
  const projects = [];
  for (const r of await listRepos()) {
    const pm = await gh(`/repos/${r.full_name}/contents/portfolio.md`, true);
    if (r.private && !pm) continue; // private repos are opt-in via portfolio.md
    const { data, body } = pm ? frontmatter(pm) : { data: {}, body: '' };
    if (data.hidden) continue;
    const summary = pm ? '' : firstParagraph(await gh(`/repos/${r.full_name}/readme`, true) ?? '');
    const title = data.title ?? r.name;
    const tagline = data.tagline ?? r.description ?? '';
    projects.push({
      slug: r.private ? slugify(title) || `project-${r.id}` : r.name, // a URL must not reveal a private repo's name
      title,
      tagline,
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
      summaryHtml: summary && summary !== tagline ? marked.parseInline(summary) : '',
    });
  }
  return projects.sort((a, b) => b.featured - a.featured || a.order - b.order || b.updated.localeCompare(a.updated));
}

// ---------- write ----------
const [projects, positions, education, skills] = await Promise.all([
  loadProjects(), linkedin('Positions.csv'), linkedin('Education.csv'), linkedin('Skills.csv'),
]);
const { name, headline, summary, location, email, domain, links } = config;

await mkdir('src/data', { recursive: true });
await writeFile(OUT, JSON.stringify({ name, headline, summary, location, email, domain, links, projects, positions, education, skills }, null, 2));

console.log(`Loaded ${projects.length} projects (${projects.filter((p) => p.bodyHtml).length} with pages), ${positions.length} roles → ${OUT}`);
