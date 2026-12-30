/**
 * Runs after `astro build`. Every /dist and /ai address shown by a built page or
 * by the AI index must exist in the build. Cloudflare Pages answers a missing
 * path with the home page and status 200, so nothing else reports it.
 *
 * It also fails when a page mentions the retired `brandatom` CLI.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '..', 'dist');

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );

const files = walk(root);
const served = files.map((f) => `/${relative(root, f).split('\\').join('/')}`);
const index = JSON.parse(readFileSync(join(root, 'dist', 'index.json'), 'utf8'));

// Not preceded by another URL's host or path, so third-party /dist/ links are skipped.
const ADDRESS =
  /(?:https:\/\/brand-atoms\.com|(?<![A-Za-z0-9._%@-]))\/(?:dist|ai)\/(?:&lt;|&gt;|[^\s"'`<>\\)&])*/g;
const PLACEHOLDER = /\$?\{[^}]*\}|<[^>]*>/g;

/** The concrete paths, or patterns, that one shown address stands for. */
const expand = (address) => {
  const catalog = address.match(
    /^\/dist\/(brands|palettes|fonts)\/\$?\{[^}]*slug\}\/\$?\{[^}]*version\}\/(.*)$/i,
  );
  if (!catalog) return [address];
  const [, kind, rest] = catalog;
  return index[kind].map((a) => `/dist/${kind}/${a.slug}/${a.version}/${rest}`);
};

const exists = (path) => {
  if (path.search(PLACEHOLDER) === -1) {
    const target = join(root, path);
    if (!existsSync(target)) return false;
    return path.endsWith('/') ? statSync(target).isDirectory() : statSync(target).isFile();
  }
  const pattern = path
    .split(PLACEHOLDER)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]+');
  const re = new RegExp(`^${pattern}${path.endsWith('/') ? '' : '$'}`);
  return served.some((f) => re.test(f));
};

const missing = new Map();
let checked = 0;
for (const file of files.filter((f) => f.endsWith('.html') || f.endsWith('ai/index.json'))) {
  for (const [match] of readFileSync(file, 'utf8').matchAll(ADDRESS)) {
    const address = match
      .replace('https://brand-atoms.com', '')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replace(/[.,:;]+$/, '');
    for (const path of expand(address)) {
      checked++;
      if (!exists(path) && !missing.has(path)) missing.set(path, relative(root, file));
    }
  }
}

const cli = files.filter(
  (f) => /\.(html|json|txt|js)$/.test(f) && /\bbrandatom\b/i.test(readFileSync(f, 'utf8')),
);
if (cli.length > 0) {
  console.error(`check-addresses: ${cli.length} file(s) mention the retired brandatom CLI:`);
  for (const f of cli.slice(0, 30)) console.error(`  ${relative(root, f)}`);
  process.exit(1);
}

if (checked === 0) {
  console.error('check-addresses: found no /dist or /ai address; the check is broken');
  process.exit(1);
}
if (missing.size > 0) {
  console.error(`check-addresses: ${missing.size} address(es) shown but not built:`);
  for (const [path, page] of [...missing].slice(0, 30)) console.error(`  ${path}  (${page})`);
  process.exit(1);
}
console.log(`check-addresses: ${checked} address reference(s) exist`);
