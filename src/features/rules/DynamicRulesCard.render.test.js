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
const { DynamicRulesCard } = await server.ssrLoadModule('/src/features/rules/DynamicRulesCard.jsx');
const { RulesPanel } = await server.ssrLoadModule('/src/features/rules/RulesPanel.jsx');

const RECEIVED_AT = Date.parse('2026-12-12T03:00:01Z');

// What /rules/runtime answers, and when it arrived.
const rulesData = () => ({
  receivedAt: RECEIVED_AT,
  updatedAt: '2026-12-12T03:00:01Z',
  dynamicRules: [
    {
      ruleTag: 'icmp-blackhole-echo', targetTag: 'icmp-echo', outboundTag: 'icmp-echo', sourceRuleTag: 'icmp-burst-trigger',
      activatedAt: '2026-12-12T03:00:00Z', expiresAt: '2026-12-12T03:01:00Z', remainingMs: 59000
    },
    {
      ruleTag: 'bt-source-quarantine', targetTag: 'slow-exit', outboundTag: 'slow-exit',
      activatedAt: '2026-12-12T03:00:00Z', expiresAt: '2026-12-12T03:10:00Z', remainingMs: 599000,
      id: 'dynamicRules:bt-source-quarantine:source=192.0.2.7', source: 'dynamicRules', target: 'routing',
      bindings: { source: '192.0.2.7' }, keepTime: '10m', flows: 0, activations: 3, hits: 14
    },
    {
      ruleTag: 'game-pin', activatedAt: '2026-12-12T03:00:00Z', remainingMs: 0,
      id: 'dynamicRules:game-pin:ip=198.51.100.0/24:source=192.0.2.7', source: 'dynamicRules', target: 'firewall', action: 'speed',
      bindings: { ip: '198.51.100.0/24', source: '192.0.2.7' }, keepTime: 'follow-flow+30s', flows: 2, activations: 2, hits: 5
    },
    {
      ruleTag: 'game-pin', activatedAt: '2026-12-12T02:59:00Z', expiresAt: '2026-12-12T03:00:26Z', remainingMs: 25000,
      id: 'dynamicRules:game-pin:ip=203.0.113.0/24:source=192.0.2.8', source: 'dynamicRules', target: 'firewall', action: 'speed',
      bindings: { ip: '203.0.113.0/24', source: '192.0.2.8' }, keepTime: 'follow-flow+30s', flows: 0, activations: 1, hits: 1
    }
  ],
  dynamicRuleFamilies: [
    {
      ruleTag: 'bt-source-quarantine', target: 'routing', keepTime: '10m', position: 'before default', detached: false,
      instances: 1024, maxInstances: 1024, degraded: true,
      degradedReason: 'maxInstances (1024) reached; new activations are dropped', dropped: 7, outboundTag: 'slow-exit'
    },
    {
      ruleTag: 'game-pin', target: 'firewall', keepTime: 'follow-flow+30s', position: 'after lan', detached: true,
      detachedReason: 'anchor firewall rule lan not found', instances: 2, maxInstances: 1024, degraded: false, action: 'speed'
    }
  ],
  dynamicRulesTruncated: 100
});

const NO_RUNTIME = { dynamicRules: [], dynamicRuleFamilies: [], dynamicRulesTruncated: 0 };

const section = (rules, changes) => ({
  value: { rules }, baseline: { rules }, path: '', ready: true, missing: false, edited: false, error: '', hasDraft: false, ...changes
});

const entries = () => [
  {
    ruleTag: 'bt-source-quarantine', trigger: { protocol: ['bittorrent'] }, target: 'routing',
    rule: { source: ['current-source-ip'], outboundTag: 'slow-exit' }, keepTime: '10m', position: 'before:default'
  },
  {
    ruleTag: 'game-pin', trigger: { domain: ['domain:example-game.com'] },
    rule: { source: ['current-source-ip'], ip: ['current-ip/24'], action: 'speed', speed: { downloadBps: 1048576 } },
    keepTime: 'follow-flow+30s', position: 'after:lan'
  },
  { ruleTag: 'parked', enable: false, trigger: { inboundTag: ['lab-in'] }, rule: { source: ['current'], action: 'block' }, keepTime: '1h' }
];

const render = (component, props) => renderToStaticMarkup(createElement(component, props));
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&gt;/g, '>').replace(/\s+/g, ' ');

test('shows each configured dynamic rule with what the core makes of it, and every active one', (t) => {
  t.mock.method(Date, 'now', () => RECEIVED_AT);
  const html = render(DynamicRulesCard, {
    section: section(entries(), { path: '/etc/acore/config.json', hasDraft: true }),
    rulesData: rulesData()
  });
  const text = textOf(html);

  assert.match(text, /Dynamic rules 3 /);
  assert.match(text, /Config: \/etc\/acore\/config\.json/);
  assert.match(text, /Add trigger Add dynamic rule/);
  assert.match(html, /Discard unsaved dynamic rule draft edits/);

  // The configured rules: count, warnings, place and target.
  assert.match(text, /bt-source-quarantine routing 1024 \/ 1024 degraded → slow-exit · 10m · before default/);
  assert.match(text, /maxInstances \(1024\) reached; new activations are dropped · 7 dropped/);
  assert.match(text, /game-pin firewall 2 \/ 1024 detached speed · follow-flow\+30s · after lan/);
  assert.match(text, /anchor firewall rule lan not found/);
  assert.match(text, /parked firewall block · 1h · first/);
  assert.match(html, /firewall-action-pill speed">firewall/);
  for (const action of ['Edit', 'Delete']) assert.match(html, new RegExp(`aria-label="${action} dynamic rule 3"`));
  assert.equal(html.match(/aria-label="Drag dynamic rule \d"/g).length, 3);

  // The active rules: those not listed, one of a trigger, and the instances.
  assert.match(text, /Active now 104 100 not listed/);
  assert.match(text, /icmp-blackhole-echo 59s remaining Target icmp-echo Trigger icmp-burst-trigger/);
  assert.match(text, /bt-source-quarantine 9m 59s remaining source 192\.0\.2\.7 Target routing → slow-exit Keep time 10m Hits 14/);
  assert.match(text, /game-pin Held · 2 flows ip 198\.51\.100\.0\/24 source 192\.0\.2\.7 Target firewall · speed Keep time follow-flow\+30s Hits 5/);
  assert.match(text, /game-pin Linger · 25s remaining ip 203\.0\.113\.0\/24/);
  assert.match(html, /dynamic-ttl-pill is-held/);
  assert.match(html, /dynamic-ttl-pill is-linger/);
  assert.doesNotMatch(text, /Expired/);
});

test('a rule that is gone from the config stays listed while the core runs it', () => {
  const html = render(DynamicRulesCard, { section: section(entries().slice(0, 1)), rulesData: { ...rulesData(), dynamicRules: [] } });
  assert.match(textOf(html), /game-pin firewall 2 \/ 1024 detached not in config/);
  assert.equal(html.match(/aria-label="Edit dynamic rule \d"/g).length, 1);
});

test('says so when there is nothing, and offers no editing on a core without dynamic rules', () => {
  const empty = textOf(render(DynamicRulesCard, { section: section([]), rulesData: NO_RUNTIME }));
  assert.match(empty, /Dynamic rules 0 /);
  assert.match(empty, /No dynamic rules configured\./);
  assert.match(empty, /Active now 0 No dynamic rules are active\./);
  assert.doesNotMatch(empty, /not listed/);

  const missing = textOf(render(DynamicRulesCard, { section: section([], { ready: false, missing: true }), rulesData: NO_RUNTIME }));
  assert.match(missing, /Add trigger/);
  assert.doesNotMatch(missing, /Add dynamic rule|No dynamic rules configured|Loading/);
});

test('dynamic rules stand at their place among the routing and firewall rules', () => {
  const data = rulesData();
  data.dynamicRuleFamilies[1].detached = false;
  const routing = [
    { ruleTag: 'lan', inboundTag: ['lan'], outboundTag: 'direct' },
    { ruleTag: 'default', network: 'tcp,udp', outboundTag: 'direct' }
  ];
  const panel = (runtime) => render(RulesPanel, {
    page: 'rules',
    combinedFirewall: true,
    rulesData: runtime,
    routing: section(routing),
    firewall: section([{ ruleTag: 'lan', sourceIP: ['10.0.0.0/8'], action: 'allow' }]),
    dynamicRules: section(entries())
  });
  const html = panel(data);
  const places = [
    'aria-label="Drag routing rule 1"',
    'data-family="bt-source-quarantine"',
    'aria-label="Drag routing rule 2"',
    'aria-label="Drag firewall rule 1"',
    'data-family="game-pin"'
  ].map((needle) => {
    assert.equal(html.split(needle).length, 2, `${needle} is there once`);
    return html.indexOf(needle);
  });
  assert.deepEqual(places, [...places].sort((left, right) => left - right));
  // Without its neighbour the core does not check it anywhere.
  assert.equal(panel(rulesData()).includes('data-family="game-pin"'), false);
});
