// Checks every relative link in README.md and docs/**/*.md:
// the target file must exist, a #heading anchor must match a heading in the
// target Markdown file (GitHub slug rules), and a #Lx or #Lx-Ly anchor must be
// within the target file's line count. External links are not fetched.
// Usage: node scripts/check-links.mjs   (exit code 1 when a link is broken)
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (extname(p) === '.md') out.push(p);
  }
  return out;
}

function slugify(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[^\p{L}\p{N}\- ]/gu, '')
    .replace(/ /g, '-');
}

const anchorCache = new Map();
function anchorsOf(file) {
  if (anchorCache.has(file)) return anchorCache.get(file);
  const seen = new Map();
  const anchors = new Set();
  let inFence = false;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    if (inFence) continue;
    const m = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const base = slugify(m[1]);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    anchors.add(n === 0 ? base : `${base}-${n}`);
  }
  anchorCache.set(file, anchors);
  return anchors;
}

function lineCount(file) {
  const text = readFileSync(file, 'utf8');
  return text.split(/\r?\n/).length - (text.endsWith('\n') ? 1 : 0);
}

const files = [join(repo, 'README.md'), ...walk(join(repo, 'docs'))].filter(existsSync);
const linkRe = /\]\(([^)\s]+)\)/g;
const problems = [];
let checked = 0;

for (const file of files) {
  let inFence = false;
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/^\s*```/.test(line)) inFence = !inFence;
    if (inFence) return;
    for (const m of line.matchAll(linkRe)) {
      const target = m[1];
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue; // http:, https:, mailto:
      checked++;
      const [path, anchor] = target.split('#');
      const full = path ? resolve(dirname(file), decodeURI(path)) : file;
      const where = `${relative(repo, file)}:${i + 1}`;
      if (!existsSync(full)) { problems.push(`${where}  missing file  ${target}`); continue; }
      if (!anchor || statSync(full).isDirectory()) continue;
      const lm = /^L(\d+)(?:-L(\d+))?$/.exec(anchor);
      if (lm) {
        const last = Number(lm[2] ?? lm[1]);
        const count = lineCount(full);
        if (last > count) problems.push(`${where}  line ${last} > ${count} lines  ${target}`);
      } else if (extname(full) === '.md') {
        if (!anchorsOf(full).has(anchor)) problems.push(`${where}  no heading  ${target}`);
      }
    }
  });
}

console.log(`Checked ${checked} relative links in ${files.length} Markdown files.`);
if (problems.length) {
  console.log(`${problems.length} broken:`);
  for (const p of problems) console.log('  ' + p);
  process.exit(1);
}
console.log('All links resolve.');
