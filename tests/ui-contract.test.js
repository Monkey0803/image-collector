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


test('UI guard rejects relative lengths, token-file components and inline style bypasses', () => {
  for (const unit of ['rem', 'em', 'pt', 'cm', 'ch']) {
    assert.ok(checkWith('popup.css', (s) => `${s}\n.bad { gap:.4375${unit}; }`).some((m) => m.includes('dimension')), unit);
  }
  assert.ok(checkWith('ui-tokens.css', (s) => `${s}\nbutton { border-radius:7px; }`).some((m) => m.includes('Token stylesheet')));
  for (const source of [
    "node.style.setProperty('color', '#ff0000');",
    "node.style['setProperty']('--color-danger', '#fff');",
    "node.style.setProperty('--space-2', '7rem');",
    "node.style.width = '13rem';",
    "node.style['fontSize'] = '7px';",
    "node.style[property] = value;",
    "node.setAttribute('style', 'color:red');",
    "Object.assign(node.style, { color: 'red' });"
  ]) assert.ok(checkWith('popup.js', (s) => `${s}\n${source}`).length, source);
});

test('UI guard inspects every linked stylesheet and allows dynamic data geometry', () => {
  const css = 'button { color:#fff; }';
  const errors = checkUIContract((name) => name === 'extra.css' ? css : name === 'popup.html' ? read(name).replace('</head>', '<link rel="stylesheet" href="extra.css" /></head>') : read(name));
  assert.ok(errors.some((m) => m.includes('extra.css') && m.includes('raw color')));
  assert.deepEqual(checkWith('popup.js', (s) => `${s}\nnode.style.width = percentage + '%'; node.style.setProperty('--menu-left', position + 'px');`), []);
});
