// Dependency-free guard for the project's CSS/DOM styling boundaries.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '');

// Read leaf declaration blocks while respecting quoted strings and nested at-rules.
function declarationBlocks(css) {
  const blocks = []; const stack = [];
  let boundary = 0; let quote = ''; let escaped = false;
  for (let i = 0; i < css.length; i++) {
    const char = css[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '{') {
      if (stack.length) stack.at(-1).nested = true;
      stack.push({ selector: css.slice(boundary, i).trim(), start: i + 1, nested: false }); boundary = i + 1;
    } else if (char === '}') {
      const block = stack.pop();
      if (!block) throw new Error('Unmatched CSS closing brace');
      if (!block.nested) blocks.push({ selector: block.selector, body: css.slice(block.start, i) });
      boundary = i + 1;
    }
  }
  if (stack.length || quote) throw new Error('Unclosed CSS block or string');
  return blocks;
}
function declarations(body) {
  // Semicolons inside URLs and strings are not declaration delimiters.
  const result = []; let start = 0; let quote = ''; let depth = 0; let escaped = false;
  for (let i = 0; i <= body.length; i++) {
    const char = body[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(') depth++;
    else if (char === ')') depth--;
    else if ((char === ';' && !depth) || i === body.length) {
      const item = body.slice(start, i).trim(); const colon = item.indexOf(':'); start = i + 1;
      if (colon >= 0) result.push({ property: item.slice(0, colon).trim(), value: item.slice(colon + 1).trim() });
    }
  }
  return result;
}
function checkUIContract(readFile = read) {
  const errors = []; const html = readFile('popup.html');
  const linked = [...html.matchAll(/<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/g)].map((match) => match[1]);
  const styles = new Map();
  for (const name of new Set(['ui-tokens.css', 'popup.css', ...linked])) {
    try { styles.set(name, stripComments(readFile(name))); } catch { errors.push(`Cannot inspect stylesheet: ${name}`); }
  }
  const declared = new Set();
  for (const css of styles.values()) for (const match of css.matchAll(/(--[\w-]+)\s*:/g)) declared.add(match[1]);
  for (const [name, css] of styles) {
    for (const match of css.matchAll(/var\((--[\w-]+)/g)) if (!declared.has(match[1])) errors.push(`Undefined design variable: ${match[1]}`);
    if (/@import\b/.test(css)) errors.push(`${name}: use explicit linked stylesheets so the guard can inspect them`);
    let blocks;
    try { blocks = declarationBlocks(css); } catch (error) { errors.push(`${name}: ${error.message}`); continue; }
    for (const block of blocks) {
      const entries = declarations(block.body);
      if (name === 'ui-tokens.css') {
        if (!/^:root(?:\[[^\]]+\])*$/.test(block.selector) || entries.some(({ property }) => !property.startsWith('--') && property !== 'color-scheme')) {
          errors.push('Token stylesheet may only declare root variables and color-scheme');
        }
        continue;
      }
      for (const { property, value } of entries) {
        const visual = value.replace(/url\([\s\S]*?\)/g, '').replace(/(["'])(?:\\.|(?!\1)[^\\])*?\1/g, '');
        if (/#(?:[\da-f]{3,8})\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i.test(visual)) errors.push(`${name}: Component CSS contains a raw color`);
        if (/\b(?:color|background|fill|stroke|border(?:-\w+)?|outline(?:-\w+)?)$/.test(property) && /\b(?:red|blue|green|black|white|orange|yellow|gray|grey|purple|pink|navy|teal|lime|silver|maroon|aqua|fuchsia|olive)\b/i.test(visual)) errors.push(`${name}: Component CSS contains a raw color`);
        if (/-?\d*\.?\d+(?:px|r?em|ex|ch|cap|ic|lh|rlh|cm|mm|in|pt|pc|q)\b/i.test(visual)) errors.push(`${name}: Component CSS contains a raw pixel/relative dimension`);
        if (/!important/.test(value) && block.selector !== '[hidden]') errors.push('Only the global hidden rule may use !important');
      }
    }
    if (/--(?:wb-|ink\b|muted\b|canvas\b|accent\b)/.test(css)) errors.push('Legacy visual aliases remain');
  }
  if (/\bstyle\s*=/i.test(html)) errors.push('HTML contains inline visual styles');
  if (!linked.includes('ui-tokens.css') || !linked.includes('popup.css') || linked.indexOf('ui-tokens.css') > linked.indexOf('popup.css')) errors.push('Design tokens must load before component CSS');
  if (!readFile('scripts/package-extension.sh').includes('  ui-tokens.css\n')) errors.push('Packaging omits the design tokens');
  const dynamicVariables = new Set(['--media-ratio', '--media-rows', '--browser-text-scale', '--start', '--end', '--toast-bottom', '--menu-height', '--menu-left', '--menu-top']);
  for (const file of ['popup.js', 'popup-workbench.js', 'workbench.js', 'popup-library-safety.js', 'popup-collection-workflow.js']) {
    const js = readFile(file);
    // Width, height and media transforms are the existing dynamic-data exceptions.
    for (const match of js.matchAll(/\.style\s*(?:\.\s*(\w+)|\[\s*['"]([^'"]+)['"]\s*\])\s*(=|\()/g)) {
      const property = match[1] || match[2];
      if (property === 'setProperty') {
        const argument = js.slice(match.index + match[0].length).match(/^\s*['"]([^'"]+)['"]/);
        if (!argument || !argument[1].startsWith('--')) errors.push(`${file} contains inline visual styling through setProperty`);
        else if (!declared.has(argument[1])) errors.push(`${file} writes an undefined variable: ${argument[1]}`);
        else if (!dynamicVariables.has(argument[1])) errors.push(`${file} overrides a visual design token: ${argument[1]}`);
      } else if (!['width', 'height', 'transform', 'removeProperty'].includes(property)) errors.push(`${file} contains inline visual styling: ${property}`);
      if (match[3] === '=' && ['width', 'height', 'transform'].includes(property)) {
        const literal = js.slice(match.index + match[0].length).match(/^\s*['"]([^'"]*)['"]/);
        if (literal && /\d(?:px|r?em|cm|mm|in|pt|pc|ch|ex)\b/i.test(literal[1])) errors.push(`${file} contains a raw visual dimension`);
      }
    }
    if (/\.style\s*\[\s*[^'"\s]/.test(js)) errors.push(`${file} uses uninspectable dynamic style access`);
    if (/\.setAttribute\(\s*['"]style['"]|Object\.assign\([^,]*\.style\s*,|\.style\s*=/.test(js)) errors.push(`${file} contains inline visual styling`);
    if (/window\.(?:confirm|prompt)\(/.test(js)) errors.push(`${file} bypasses the shared dialog`);
  }
  return [...new Set(errors)];
}
if (require.main === module) {
  const errors = checkUIContract();
  if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
  else console.log('PASS: UI stylesheet boundaries, dimensions, colors, variables, shared dialogs and packaged tokens');
}
module.exports = { checkUIContract };
