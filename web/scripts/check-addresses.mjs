/**
 * Runs after `astro build`. Every /dist and /ai address shown by a built page or
 * by the AI index must exist in the build. Cloudflare Pages answers a missing
 * path with the home page and status 200, so nothing else reports it.
 *
 * It also fails when a page mentions the retired `brandatom` CLI, or when
 * /how-to-use names a variable or class that some brand version lacks.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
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

// The recipes on /how-to-use say "substitute any brand", so every name they use
// has to be defined by every brand version.
const load = createRequire(import.meta.url);
const text = readFileSync(join(root, 'how-to-use', 'index.html'), 'utf8')
  .replace(/<(style|script)\b.*?<\/\1>/gs, '')
  .replace(/<[^>]*>/g, ' ');

const defined = (file, pattern) => [...readFileSync(file, 'utf8').matchAll(pattern)].map((m) => m[1]);

const kinds = [
  {
    // `--brand-color-*` stands for a family: each brand needs at least one.
    used: /(?<![\w-])--[a-z][\w-]*\*?/g,
    names: (dir) => defined(join(dir, 'css/tokens.css'), /^\s*(--[\w-]+):/gm),
  },
  {
    used: /\$[a-z][\w-]*/g,
    names: (dir) => defined(join(dir, 'scss/_tokens.scss'), /^(\$[\w-]+):/gm),
  },
  {
    // Tailwind classes. The lookahead skips CSS properties such as `font-family:`.
    used: /(?<![\w$@./-])(?:bg|text|border|ring|fill|stroke|font)-[a-z][\w-]*(?![\w-]|\s*:)/g,
    names: (dir) => {
      const { colors, fontFamily } = load(join(dir, 'tailwind/tailwind.config.cjs')).theme.extend;
      const utilities = ['bg', 'text', 'border', 'ring', 'fill', 'stroke'];
      return [
        ...Object.entries(colors).flatMap(([group, shades]) =>
          Object.keys(shades).flatMap((s) => utilities.map((u) => `${u}-${group}-${s}`)),
        ),
        ...Object.keys(fontFamily).map((f) => `font-${f}`),
      ];
    },
  },
];

const brandDirs = index.brands.length
  ? readdirSync(join(root, 'dist', 'brands')).flatMap((slug) =>
      readdirSync(join(root, 'dist', 'brands', slug)).map((v) => join(root, 'dist', 'brands', slug, v)),
    )
  : [];

const lacking = [];
let names = 0;
for (const kind of kinds) {
  const used = [...new Set(text.match(kind.used))];
  if (used.length === 0 || brandDirs.length === 0) {
    console.error(`check-addresses: nothing to compare for ${kind.used}; the check is broken`);
    process.exit(1);
  }
  names += used.length;
  const perBrand = brandDirs.map((dir) => ({ dir, have: kind.names(dir) }));
  for (const name of used) {
    const has = (have) =>
      name.endsWith('*') ? have.some((n) => n.startsWith(name.slice(0, -1))) : have.includes(name);
    const without = perBrand.filter(({ have }) => !has(have));
    if (without.length > 0) {
      lacking.push(`${name}: ${without.length} of ${brandDirs.length}, e.g. ${relative(root, without[0].dir)}`);
    }
  }
}
if (lacking.length > 0) {
  console.error('check-addresses: /how-to-use names what some brand versions do not define:');
  for (const line of lacking) console.error(`  ${line}`);
  process.exit(1);
}
console.log(`check-addresses: ${names} recipe name(s) exist in all ${brandDirs.length} brand versions`);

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
