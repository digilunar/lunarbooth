// Copies browser builds of third-party libs into renderer/vendor (no bundler needed).
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'renderer', 'vendor');
fs.mkdirSync(out, { recursive: true });

const files = [
  ['node_modules/qrcode-generator/dist/qrcode.mjs', 'qrcode.mjs'],
  ['node_modules/gifenc/dist/gifenc.esm.js', 'gifenc.esm.js'],
];

for (const [src, dest] of files) {
  const from = path.join(root, src);
  if (!fs.existsSync(from)) {
    console.warn('[copy-vendor] missing', src);
    continue;
  }
  fs.copyFileSync(from, path.join(out, dest));
  console.log('[copy-vendor]', src, '->', 'renderer/vendor/' + dest);
}
