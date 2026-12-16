import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const game = resolve(root, 'game');
const findPublic = async (directory) => (await readdir(directory, { withFileTypes: true }))
  .filter((entry) => entry.isFile() && /\.(html|css|js|svg)$/u.test(entry.name))
  .map(({ name }) => resolve(directory, name));

const files = [...await findPublic(root), ...await findPublic(game), ...await findPublic(resolve(root, 'img')),
  ...await findPublic(resolve(root, 'img/JS Game_files'))];
const problems = [];
const documents = new Map();
const refs = [];

function label(path) {
  return relative(root, path);
}

function addRefs(source, path, regex) {
  for (const match of source.matchAll(regex)) refs.push([path, match[1]]);
}

for (const path of files) {
  const source = await readFile(path, 'utf8');
  if (path.endsWith('.js')) {
    const result = spawnSync(process.execPath, ['--check', path], { encoding: 'utf8' });
    if (result.status !== 0) problems.push(label(path) + ': ' + result.stderr.trim());
    addRefs(source, path, /\b(?:from\s+|import\s*\()\s*['"](\.[^'"]+)['"]/gu);
  }
  if (path.endsWith('.css')) addRefs(source, path, /url\(\s*['"]?([^'")]+)['"]?\s*\)/gu);
  if (!path.endsWith('.html')) continue;
  addRefs(source, path, /(?:\shref|\ssrc)\s*=\s*["']([^"']+)["']/giu);
  const ids = new Set();
  for (const [, id] of source.matchAll(/\sid\s*=\s*["']([^"']+)["']/giu)) {
    if (ids.has(id)) problems.push(label(path) + ': duplicate ID ' + id);
    ids.add(id);
  }
  documents.set(path, ids);
}

for (const [from, ref] of refs) {
  if (ref.startsWith('data:')) continue;
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/iu.test(ref)) {
    problems.push(label(from) + ': non-local reference ' + ref);
    continue;
  }
  const [target, fragment] = ref.split('#', 2);
  try {
    const pathname = decodeURIComponent(target.split('?')[0]);
    let file = pathname ? resolve(dirname(from), pathname) : from;
    const pieces = relative(root, file).split(sep);
    if (pieces[0] === '..' || pieces.includes('node_modules')) {
      problems.push(label(from) + ': reference outside the site ' + ref);
      continue;
    }
    if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
    await stat(file);
    if (fragment && documents.has(file) && !documents.get(file).has(decodeURIComponent(fragment))) {
      problems.push(label(from) + ': missing fragment ' + ref);
    }
  } catch {
    problems.push(label(from) + ': missing or invalid reference ' + ref);
  }
}

if (problems.length) {
  for (const problem of problems) console.error(problem);
  process.exitCode = 1;
} else {
  console.log('Checked ' + files.length + ' site files and ' + refs.length + ' local references.');
}
