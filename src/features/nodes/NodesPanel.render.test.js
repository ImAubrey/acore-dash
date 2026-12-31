import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false,
  esbuild: { jsx: 'automatic' }, logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom'
});
after(() => server.close());
const { NodesPanel } = await server.ssrLoadModule('/src/features/nodes/NodesPanel.jsx');

const section = (value) => ({ value, baseline: value, path: '', ready: true, error: '', hasDraft: false });

const render = (ntp, uiLanguage = 'en') => renderToStaticMarkup(createElement(NodesPanel, {
  uiLanguage,
  sections: {
    routing: section({ rules: [], balancers: [] }),
    outbounds: section({ outbounds: [{ tag: 'clock', protocol: 'ntp', settings: {} }] })
  },
  connections: { connections: [] },
  outbounds: [{ tag: 'clock', type: 'ntp', ntp }],
  groups: [],
  statusByTag: { clock: { alive: false, delay: 0 } },
  groupHelpers: {},
  groupSelections: {},
  delayTest: { cooldown: 0, busy: false }
})).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const clock = {
  address: '162.159.200.1', port: 4460, egress: 'wan', synchronized: true, rttUs: 23400, offsetUs: -1530,
  systemSync: true, systemSyncActive: true, generated: 12
};

test('an NTP outbound shows its clock instead of a delay test', () => {
  assert.match(render(clock), /23 ?ms clock .*NTS · 162\.159\.200\.1 · wan system sync on · -1\.53 ms · 12 answers/);
  assert.match(render(clock, 'zh'), /系统同步中 · -1\.53 ms · 12 次应答/);
  assert.match(render({ ...clock, synchronized: false, systemSyncActive: false }), /down clock .*waiting for system sync · source not in sync/);
  assert.match(render({ ...clock, systemSyncWarning: 'no permission' }), /system sync not in effect/);
  assert.match(render({ ...clock, systemSync: false, systemSyncActive: false, egress: '' }), /· — system sync off/);
});

test('an older core that reports no clock shows the outbound like any other', () => {
  for (const ntp of [undefined, { legacy: true }]) {
    const text = render(ntp);
    assert.match(text, /down clock .*ntp/);
    assert.doesNotMatch(text, /NTS|system sync/);
  }
});
