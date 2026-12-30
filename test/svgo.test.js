import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { svgoOptimizer } from 'astro/config';
import { optimize, querySelector, querySelectorAll } from 'svgo';

// SVGO 4.1.0 still requests older selector libraries. Exercise its actual adapter
// and both Node entry points while the version-scoped overrides are needed.
test('Astro and the CommonJS optimizer agree on the dashboard icons', async () => {
  const source = readFileSync(new URL('../src/features/connections/actionIcons.jsx', import.meta.url), 'utf8');
  const icons = Array.from(source.matchAll(/<svg\b[\s\S]*?<\/svg>/g), ([svg]) => svg.replaceAll('className=', 'class='));
  assert.ok(icons.length > 0);
  const astro = svgoOptimizer({ multipass: true });
  const cjs = createRequire(import.meta.url)('svgo');
  for (const icon of icons) {
    const output = await astro.optimize(icon, 'icon.svg');
    assert.match(output, /viewBox="0 0 24 24"/);
    assert.match(output, /<(?:path|circle|rect)\b/);
    assert.equal(output, cjs.optimize(icon, { multipass: true }).data);
  }
});

test('SVGO applies SVG styles and resolves sibling and compound selectors', () => {
  const svg = `<svg class="icon" viewBox="0 0 24 24">
    <style>.icon > g[stroke="none"] circle:first-child { fill: #ff0000 } g rect:not([hidden]) { fill: #0000ff }</style>
    <g stroke="none"><circle cx="12" cy="8" r="2"/><rect x="11" y="12" width="2" height="7" rx="1"/></g>
  </svg>`;
  const output = optimize(svg).data;
  assert.match(output, /<circle\b[^>]*fill:red/);
  assert.match(output, /<rect\b[^>]*fill:#00f/);
  let matches;
  optimize(svg, { plugins: [{
    name: 'check-selectors',
    fn(root) {
      matches = querySelectorAll(root, 'svg.icon > g[stroke="none"] > :is(circle, rect)');
      assert.equal(querySelector(root, 'g > circle:first-child + rect')?.name, 'rect');
    }
  }] });
  assert.equal(matches.length, 2);
});
