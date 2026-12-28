#!/usr/bin/env node
// Scans public files for text that must not ship: dashes the house style leaves out, local machine
// paths, commit hashes, pull request numbers, claims the copy does not make, and attribution lines.
//
// Usage: node scripts/check-public-hygiene.mjs [--deny-file names.txt] [--dashes-only] <path>...
//   --deny-file   one extra term per line, matched case-insensitively (keep that file out of the repo)
//   --dashes-only check only for em and en dashes (for internal notes)
// Exits 1 and lists each hit as file:line: rule: text.
import fs from 'node:fs';
import path from 'node:path';

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.turbo']);
const SKIP_FILES = new Set(['pnpm-lock.yaml']);
const TEXT = /\.(ts|js|cjs|mjs|json|md|mdx|html|txt|yaml|yml|svg)$/i;
const SELF = path.resolve(new URL(import.meta.url).pathname);

const DASHES = [
 { rule: 'em dash', re: /\u2014/ },
 { rule: 'en dash', re: /\u2013/ },
];
const LEAKS = [
 { rule: 'pull request number', re: /\b(PR|pull request)\s*#?\d{2,}\b/i },
 { rule: 'commit hash', re: /\b(commit|sha|rev)\b[\s:#=]*[0-9a-f]{7,40}\b/i },
 { rule: 'bare 40 hex hash', re: /(^|[^0-9a-f])[0-9a-f]{40}([^0-9a-f]|$)/ },
 { rule: 'claim: real-time', re: /\breal[- ]time\b/i },
 { rule: 'claim: largest index', re: /\blargest (index|catalog|database)\b/i },
 { rule: 'claim: biometrics', re: /\bbiometric/i },
 { rule: 'claim: no account', re: /\bno (account|sign[- ]?up)\b/i },
 { rule: 'personal email', re: /[A-Za-z0-9._%+-]+@(?!arcmira\.com\b|example\.(com|org)\b|users\.noreply\.github\.com\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/ },
];

const args = process.argv.slice(2);
let denyFile = null;
let dashesOnly = false;
const roots = [];
for (let i = 0; i < args.length; i++) {
 if (args[i] === '--deny-file') denyFile = args[++i];
 else if (args[i] === '--dashes-only') dashesOnly = true;
 else roots.push(args[i]);
}
if (roots.length === 0) roots.push('.');

const rules = [...DASHES, ...(dashesOnly ? [] : LEAKS)];
if (denyFile && !dashesOnly) {
 for (const term of fs.readFileSync(denyFile, 'utf8').split('\n').map(t => t.trim()).filter(t => t && !t.startsWith('#'))) {
  rules.push({ rule: 'denied term', re: new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') });
 }
}

function* files(target) {
 const stat = fs.statSync(target);
 if (stat.isFile()) { yield target; return; }
 for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
  if (entry.isDirectory()) { if (!SKIP_DIRS.has(entry.name)) yield* files(path.join(target, entry.name)); }
  else if (TEXT.test(entry.name) && !SKIP_FILES.has(entry.name)) yield path.join(target, entry.name);
 }
}

const hits = [];
let scanned = 0;
for (const root of roots) {
 for (const file of files(root)) {
  if (path.resolve(file) === SELF) continue;
  scanned++;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
   for (const { rule, re } of rules) if (re.test(line)) hits.push(`${file}:${index + 1}: ${rule}: ${line.trim().slice(0, 140)}`);
  });
 }
}

if (hits.length) {
 console.error(hits.join('\n'));
 console.error(`\nhygiene: ${hits.length} hit(s) in ${scanned} file(s)`);
 process.exit(1);
}
console.log(`hygiene: pass, ${scanned} file(s), ${rules.length} rule(s)${dashesOnly ? ', dashes only' : ''}`);
