import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false,
  esbuild: { jsx: 'automatic' }, logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom'
});
after(() => server.close());
const load = (path) => server.ssrLoadModule(`/src/features/config/${path}`);
const { CONFIG_SECTIONS, patchConfigSection } = await load('configSections.js');
const { CONFIG_TARGETS, getTargetItemLabel, getTargetItems, placeItem } = await load('configTargets.js');

test('saving the subscription block keeps fields the console does not know', () => {
  const { read, body } = CONFIG_SECTIONS.subscription;
  const stored = {
    outbound: { name: 'a', url: 'https://example.org' }, full: [{ url: 'https://example.net' }],
    subscriptionInbound: ' sub-in ', retry: { times: 3 }
  };
  const section = read({ subscription: stored });
  assert.equal(section.inbound, 'sub-in');
  assert.deepEqual(section.outbounds, [stored.outbound]);
  assert.deepEqual(body(section), {
    subscription: { retry: { times: 3 }, 'subscription-inbound': 'sub-in', outbound: [stored.outbound], full: stored.full }
  });
  assert.deepEqual(body(CONFIG_SECTIONS.subscription.empty), { subscription: null });
  assert.deepEqual(read(null), CONFIG_SECTIONS.subscription.empty);
});

test('a section that reads the same again keeps its identity', () => {
  const rules = [{ ruleTag: 'a' }];
  const section = { value: { rules }, baseline: { rules }, path: '/x', ready: true, error: '' };
  assert.equal(patchConfigSection(section, { value: { rules: [{ ruleTag: 'a' }] }, path: '/x' }), section);
  const changed = patchConfigSection(section, { value: { rules: [] } });
  assert.deepEqual(changed.value, { rules: [] });
  assert.equal(changed.baseline, section.baseline);
});

test('a routing draft brings back its edits and what they were made from', () => {
  const { pack, unpack } = CONFIG_SECTIONS.routing.draft;
  const baseline = { rules: [{ ruleTag: 'old' }], balancers: [] };
  const draft = pack({ rules: [{ ruleTag: 'new' }], balancers: [] }, baseline);
  const restored = unpack(draft, { rules: [], balancers: [{ tag: 'b' }] });
  assert.deepEqual(restored.value.rules, [{ ruleTag: 'new' }]);
  assert.deepEqual(restored.baseline, { rules: [{ ruleTag: 'old' }], balancers: [{ tag: 'b' }] });
});

test('a dynamic rule draft comes back like a routing draft, from either form of the section', () => {
  const { read, body, draft } = CONFIG_SECTIONS.dynamicRules;
  const [old, added] = [{ ruleTag: 'old' }, { ruleTag: 'new' }];
  const baseline = read({ dynamicRules: [old] });
  assert.deepEqual(baseline, { rules: [old] });
  assert.deepEqual(body({ rules: [old, added] }), { dynamicRules: { rules: [old, added] } });
  const stored = draft.pack({ rules: [old, added] }, baseline);
  assert.deepEqual(draft.unpack(stored, { rules: [] }), { value: { rules: [old, added] }, baseline });
  assert.deepEqual(read(null), CONFIG_SECTIONS.dynamicRules.empty);
});

test('an entry is checked against the others of its list', () => {
  const { template, validate } = CONFIG_TARGETS.dynamicRule;
  assert.equal(validate(template, [{ ruleTag: 'other' }]), template);
  assert.throws(() => validate(template, [template]), /already used by another dynamic rule/);
  assert.throws(() => validate({ ...template, keepTime: 'soon' }, []), /keepTime must be/);

  const clock = (tag) => ({ tag, protocol: 'ntp', settings: { address: '162.159.200.1', systemSync: true } });
  assert.deepEqual(CONFIG_TARGETS.outbound.validate(clock('a'), [{ tag: 'b', protocol: 'freedom' }]), clock('a'));
  assert.throws(() => CONFIG_TARGETS.outbound.validate(clock('a'), [clock('b')]), /Only one NTP outbound/);
  assert.throws(() => CONFIG_TARGETS.rule.validate({ ip: ['10.0.0.9-10.0.0.1'], outboundTag: 'direct' }, []), /IP range start/);
});

test('an entry is placed after the chosen one, also when it moves down itself', () => {
  const items = ['a', 'b', 'c'];
  assert.deepEqual(placeItem(items, 'x'), ['x', 'a', 'b', 'c']);
  assert.deepEqual(placeItem(items, 'x', { after: 1 }), ['a', 'b', 'x', 'c']);
  assert.deepEqual(placeItem(items, 'x', { after: 9 }), ['a', 'b', 'c', 'x']);
  assert.deepEqual(placeItem(items, 'A', { index: 0, after: 2 }), ['b', 'c', 'A']);
  assert.deepEqual(placeItem(items, 'C', { index: 2, after: -1 }), ['C', 'a', 'b']);
  assert.deepEqual(placeItem(items, 'B', { index: 1, after: 1 }), ['a', 'B', 'c']);
  assert.deepEqual(items, ['a', 'b', 'c']);
});

test('every kind of entry points at a list of its section', () => {
  const sections = Object.fromEntries(Object.entries(CONFIG_SECTIONS).map(([name, { empty }]) => [name, { value: empty }]));
  for (const target of Object.keys(CONFIG_TARGETS)) assert.deepEqual(getTargetItems(sections, target), [], target);
  assert.equal(getTargetItemLabel('rule', { outboundTag: 'direct' }, 0), '1. direct');
  assert.equal(getTargetItemLabel('balancer', {}, 2), '3. balancer');
});
