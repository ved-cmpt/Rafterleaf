// Fails when tracked files or the production build contain secrets, private paths, stray URLs or test-only data.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'apps/web/dist';
const BINARY = /\.(woff2?|png|jpe?g|ico)$/;

const SECRETS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/\b(ghp|gho|ghs|github_pat|sk|xox[bap])[-_][A-Za-z0-9_-]{16,}/, 'access token'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'cloud access key'],
  [/\b[a-z]+:\/\/[^\s/:@'"]+:[^\s/:@'"]+@/i, 'credentials in a URL'],
  [/[A-Z]:\\+Users\\+|\/(home|Users)\/[a-z]/, 'personal file path'],
  [/[\w.+-]+@(gmail|outlook|hotmail|yahoo|icloud)\.com/i, 'personal email address'],
];
const LOCAL = [[/\b(127\.0\.0\.1|0\.0\.0\.0|localhost:\d+|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)\b/, 'local address']];

// Marks every record in the test-only data, and the cases in the evaluation results. Neither may reach the site.
const TEST_ONLY = [
  [/PY-ONLY/, 'test-only data'],
  [/\b(dev|hold)-[a-z]+-[a-z]+["'`]|claimProblems/, 'full evaluation results'],
];

// URLs that libraries carry as identifiers or in error text. The site never requests them.
const KNOWN_URLS = [
  'https://github.com/ved-cmpt/Rafterleaf',
  'https://rafterleaf-api.onrender.com',
  'http://www.w3.org/',
  'https://react.dev/',
  'https://reactrouter.com/',
  'http://localhost',
];

const problems = [];
function check(file, text, rules) {
  for (const [pattern, label] of rules) {
    const hit = text.match(pattern);
    if (hit) problems.push(`${file}: ${label} (${hit[0].slice(0, 40)})`);
  }
}

const tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter((file) => existsSync(file));
for (const file of tracked) {
  if (!BINARY.test(file)) check(file, readFileSync(file, 'utf8'), SECRETS);
}

const built = readdirSync(DIST, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
for (const entry of built) {
  const file = join(entry.parentPath, entry.name);
  if (entry.name.endsWith('.map')) problems.push(`${file}: source map in the build`);
  if (BINARY.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  check(file, text, [...SECRETS, ...LOCAL, ...TEST_ONLY]);
  for (const [url] of text.matchAll(/https?:\/\/[^\s"'`<>)\\]+/g)) {
    if (!KNOWN_URLS.some((known) => url.startsWith(known))) problems.push(`${file}: unexpected URL ${url}`);
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Scan passed: ${tracked.length} source files, ${built.length} built files.`);
