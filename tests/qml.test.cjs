const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// The shell loads plugins through qs:// URLs, where a directory with a qmldir
// exposes only the types it declares. file:// loads, qmllint and
// `omarchy plugin validate` resolve undeclared siblings anyway, so a missing
// entry otherwise surfaces only in the running shell.
const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const entryPoints = new Set(Object.values(manifest.entryPoints));
const qmlFiles = fs.readdirSync(root).filter(name => name.endsWith('.qml')).sort();
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function declarations() {
  const entries = new Map();
  for (const line of read('qmldir').split('\n')) {
    const words = line.trim().split(/\s+/);
    const singleton = words[0] === 'singleton';
    const [type, version, file] = singleton ? words.slice(1) : words;
    if (file && file.endsWith('.qml')) entries.set(file, {type, version, singleton});
  }
  return entries;
}

test('qmldir declares every component under its file name', () => {
  const entries = declarations();
  for (const file of qmlFiles) {
    if (entryPoints.has(file)) continue;
    const entry = entries.get(file);
    assert.ok(entry, `${file} is missing from qmldir; the shell cannot resolve undeclared types`);
    assert.equal(entry.type, path.basename(file, '.qml'), `${file} is declared under another name`);
    assert.equal(entry.singleton, /^\s*pragma Singleton\b/m.test(read(file)), `${file} singleton declaration`);
  }
  for (const file of entries.keys()) assert.ok(qmlFiles.includes(file), `qmldir lists a missing file: ${file}`);
});

// From Qt 6.12, QtQuick exports its own Color singleton, which shadows the
// shell's palette for an unqualified name: Color.accent becomes undefined.
test('palette references are qualified as Commons.Color', () => {
  for (const file of qmlFiles) {
    const source = read(file);
    source.split('\n').forEach((line, index) => {
      const code = line.replace(/(^|\s)\/\/.*$/, '');
      assert.doesNotMatch(code, /(?<![.\w])Color\b/, `${file}:${index + 1} uses an unqualified Color`);
    });
    if (/(?<![.\w])Commons\./.test(source))
      assert.match(source, /^import qs\.Commons as Commons$/m, `${file} uses Commons without importing it`);
  }
});
