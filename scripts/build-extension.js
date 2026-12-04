// The extension can only load files from inside its own folder, so copy the engine files in.
// The copies are ignored by Git; run `npm run build` after changing anything in src/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
for (const file of ['locator-engine.js', 'formatters.js']) {
  fs.copyFileSync(path.join(root, 'src', file), path.join(root, 'extension', file));
}
console.log('Copied engine files into extension/');