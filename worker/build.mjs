import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const files = [
  ['/', 'index.html', 'text/html; charset=utf-8'],
  ['/business-client.js', 'business-client.js', 'text/javascript; charset=utf-8'],
  ['/manifest.webmanifest', 'manifest.webmanifest', 'application/manifest+json'],
  ...[180, 192, 512].map(size => ['/icon-' + size + '.png', 'icon-' + size + '.png', 'image/png'])
];
const input = existsSync(new URL('../dist/index.html', import.meta.url)) ? '../dist/' : '../';
const assets = Object.fromEntries(files.map(([route, file, type]) =>
  [route, { type, body: readFileSync(new URL(input + file, import.meta.url)).toString('base64') }]
));
mkdirSync(new URL('../dist/server/', import.meta.url), { recursive: true });
const worker = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
writeFileSync(new URL('../dist/server/index.js', import.meta.url),
  'const assets = ' + JSON.stringify(assets) + ';\n' + worker + '\n' + readFileSync(new URL('./business.js', import.meta.url), 'utf8')
);
