// Dependency-free design-contract guard, shared by local verification and CI.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
function checkUIContract(readFile = read) {
  const errors = [];
  const css = readFile('popup.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const tokens = readFile('ui-tokens.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const html = readFile('popup.html');
  const declared = new Set([...`${tokens}\n${css}`.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  for (const match of `${tokens}\n${css}`.matchAll(/var\((--[\w-]+)/g)) if (!declared.has(match[1])) errors.push(`Undefined design variable: ${match[1]}`);
  if (/#(?:[\da-f]{3,8})\b|\b(?:rgba?|hsla?)\(/i.test(css)) errors.push('Component CSS contains a raw color');
  const componentValues = css.replace(/@media[^{}]+/g, '');
  if (/-?\d*\.?\d+px\b/.test(componentValues)) errors.push('Component CSS contains a raw pixel dimension');
  if (/--(?:wb-|ink\b|muted\b|canvas\b|accent\b)/.test(css)) errors.push('Legacy visual aliases remain');
  if (/style\s*=/.test(html)) errors.push('HTML contains inline visual styles');
  const important = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /!important/.test(m[2]));
  if (important.some((m) => m[1].trim() !== '[hidden]')) errors.push('Only the global hidden rule may use !important');
  const tokenAt = html.indexOf('href="ui-tokens.css"');
  if (tokenAt < 0 || tokenAt > html.indexOf('href="popup.css"')) errors.push('Design tokens must load before component CSS');
  if (!readFile('scripts/package-extension.sh').includes('  ui-tokens.css\n')) errors.push('Packaging omits the design tokens');
  for (const file of ['popup.js', 'popup-workbench.js', 'workbench.js']) {
    const js = readFile(file);
    if (/\.style\.(?:color|background\w*|font\w*|padding\w*|margin\w*|border\w*|cssText)\s*=/.test(js)) errors.push(`${file} contains inline visual styling`);
    if (/window\.(?:confirm|prompt)\(/.test(js)) errors.push(`${file} bypasses the shared dialog`);
    for (const match of js.matchAll(/\.style\.setProperty\(['"](--[\w-]+)/g)) if (!declared.has(match[1])) errors.push(`${file} writes an undefined variable: ${match[1]}`);
  }
  return [...new Set(errors)];
}
if (require.main === module) {
  const errors = checkUIContract();
  if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
  else console.log('PASS: UI tokens, component values, shared dialogs, style boundaries and packaged stylesheet');
}
module.exports = { checkUIContract };
