export const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
export const monthYear = (date) => new Date(date).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
export const span = (from, to) => [from, to || 'Present'].filter(Boolean).join(' – ');

// Hanko seals by status (活 active, 完 shipped, 休 paused, 蔵 archived).
const sealFiles = import.meta.glob('../design/icons/seal-*.svg', { query: '?url', import: 'default', eager: true });
export const seals = Object.fromEntries(Object.entries(sealFiles).map(([path, url]) => [path.match(/seal-(\w+)/)[1], url]));

// Kamon icons, inlined so they take the text colour (currentColor). Their C2PA metadata is dropped.
const iconFiles = import.meta.glob('../design/icons/*.svg', { query: '?raw', import: 'default', eager: true });
export const icon = (name) => iconFiles[`../design/icons/${name}.svg`]
  .replace(/<metadata>[\s\S]*?<\/metadata>/, '').replace(/ xmlns:c2pa="[^"]*"/, '')
  .replace('<svg ', '<svg aria-hidden="true" focusable="false" ');

// A torn top edge for a sheet of paper, as a clip-path. Same seed, same tear.
export function tornTop(seed, depth = 9) {
  let s = seed * 7919 + 13;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pts = Array.from({ length: 41 }, (_, i) => `${i * 2.5}% ${(rnd() * depth).toFixed(1)}px`);
  return `polygon(${pts.join(',')},100% 100%,0 100%)`;
}
