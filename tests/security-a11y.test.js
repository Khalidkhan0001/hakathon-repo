'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'khalidwebsite.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'styles', 'main.css'), 'utf8');
const appJs = fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8');

test('HTML includes strict Content-Security-Policy and no inline scripts/handlers/styles', () => {
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /script-src 'self'/);
  assert.match(html, /style-src 'self'/);
  assert.match(html, /object-src 'none'/);
  assert.match(html, /name="referrer" content="no-referrer"/);

  // No inline <script> body or inline event handlers or inline style attributes
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S/i);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /\sstyle\s*=/i);
});

test('HTML adheres to accessibility landmarks, labels, skip link, and modal attributes', () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /class="skip-link" href="#main-content"/);
  assert.match(html, /<nav aria-label="Primary navigation">/);
  assert.match(html, /<main class="wrap" id="main-content"/);
  assert.match(html, /id="theme"[^>]*aria-pressed="false"/);
  assert.match(html, /id="drawer"[^>]*role="dialog"[^>]*aria-modal="true"/);
  assert.match(html, /id="demo"[^>]*role="dialog"[^>]*aria-modal="true"/);

  // Verify key form controls have explicit <label for="...">
  for (const id of ['win', 'wardFilter', 'deptFilter', 'repeatWin', 'nt', 'nw', 'pt', 'csv']) {
    assert.match(html, new RegExp(`for="${id}"`), `Missing label for #${id}`);
  }
});

test('UI controller avoids innerHTML XSS sinks and global namespace pollution', () => {
  assert.doesNotMatch(appJs, /\.innerHTML\s*=/);
  assert.doesNotMatch(appJs, /\.insertAdjacentHTML\s*\(/);
  assert.doesNotMatch(appJs, /\beval\s*\(/);
  assert.doesNotMatch(appJs, /new Function\s*\(/);
  assert.match(appJs, /^\s*\/\*\*[\s\S]*?\*\/\s*\(function \(\) \{/);
});

test('Stylesheet enforces focus-visible, reduced-motion, and accessible theme contrast tokens', () => {
  assert.match(css, /:focus-visible\s*\{/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.skip-link:focus\s*\{/);
  // Ensure dark theme primary green button has high contrast (#11613b instead of low-contrast #1f8a58)
  assert.match(css, /--nv:\s*#11613b/);
});
