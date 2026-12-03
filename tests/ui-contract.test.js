const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const { checkUIContract } = require('../scripts/check-ui-contract.cjs');
const read = (file) => fs.readFileSync(file, 'utf8');
const checkWith = (file, transform) => checkUIContract((name) => name === file ? transform(read(name)) : read(name));

test('UI contract has no undefined tokens, inline visual styles or unshared dialogs', () => {
  assert.deepEqual(checkUIContract(), []);
});

test('UI guard rejects raw component colors, dimensions and undefined variables', () => {
  for (const [declaration, error] of [['color:#fff', 'raw color'], ['gap:7px', 'raw pixel'], ['color:var(--missing)', 'Undefined design variable']]) {
    assert.ok(checkWith('popup.css', (css) => `${css}\n.bad { ${declaration}; }`).some((message) => message.includes(error)), declaration);
  }
});

test('UI guard rejects packaging omissions, incorrect cascade and bypassed shared dialogs', () => {
  assert.ok(checkWith('scripts/package-extension.sh', (s) => s.replace('  ui-tokens.css\n', '')).some((m) => m.includes('Packaging')));
  assert.ok(checkWith('popup.html', (s) => s.replace('href="ui-tokens.css"', 'href="missing.css"')).some((m) => m.includes('load before')));
  assert.ok(checkWith('popup.js', (s) => `${s}\nwindow.prompt('name')`).some((m) => m.includes('shared dialog')));
  assert.ok(checkWith('popup.css', (s) => `${s}\n.bad { display:none !important; }`).some((m) => m.includes('!important')));
});
