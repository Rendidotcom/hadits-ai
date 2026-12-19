const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const STATIC_FILES = ['index.html', 'style.css', 'app.js', 'config.js'];

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

for (const file of STATIC_FILES) {
  const src = path.join(ROOT, file);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required static file: ${file}`);
  }
  fs.copyFileSync(src, path.join(DIST, file));
}

console.log(`Built static output in dist/ (${STATIC_FILES.join(', ')})`);
