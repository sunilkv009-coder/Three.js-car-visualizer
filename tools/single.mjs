// Everything in one HTML file that opens with a double-click: no install, no server, no network. Output: car-studio.html
import { execSync } from 'child_process'; import fs from 'fs';
fs.rmSync('single', { recursive: true, force: true }); execSync('npx vite build --outDir single --assetsInlineLimit 9000000', { stdio: 'inherit', env: { ...process.env, VITE_SINGLE: '1' } });
let html = fs.readFileSync('single/index.html', 'utf8'); const css = [], js = [];
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, f) => { css.push(fs.readFileSync('single/' + f, 'utf8')); return ''; }).replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, f) => { js.push(fs.readFileSync('single/' + f, 'utf8')); return ''; }).replace(/<link rel="modulepreload"[^>]*>/g, '');
const pack = ['denoise/weights.txt', ...fs.readdirSync('public/scenes').map(f => 'scenes/' + f)].map(f => { const b = fs.readFileSync('public/' + f); return `<script type="text/plain" id="file:${f}">${f.endsWith('.txt') ? b.toString() : b.toString('base64')}</script>`; });
const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data:; form-action 'none'">`; // the page cannot reach the network at all
html = html.replace('<meta charset="utf-8">', () => '<meta charset="utf-8">' + csp).replace('</head>', () => `<style>${css.join('\n')}</style></head>`).replace('</body>', () => pack.join('\n') + js.map(j => `<script type="module">${j.replace(/<\/script/g, '<\\/script')}</script>`).join('') + '</body>');
fs.writeFileSync('car-studio.html', html); fs.rmSync('single', { recursive: true }); console.log('car-studio.html', (html.length / 1e6).toFixed(1) + ' MB');
